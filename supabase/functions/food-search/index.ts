// food-search edge function
// Hybrid food lookup for andler-fit:
//   - text query (default)      -> USDA FoodData Central (SR Legacy + FNDDS: generic/whole foods and dishes)
//   - text query (source=off)   -> Open Food Facts text search (packaged foods)
//   - barcode                   -> Open Food Facts product
// Results are normalized to per-100g macros + named portions, cached into `foods`
// (service role, so it bypasses RLS), and returned with a stable `foodId`.
//
// USDA text search also returns one "generic" food first: the plain version of the query, named after it,
// with its sizes as portions ("egg" -> "Egg": Small / Medium / Large / Extra large / Jumbo). It's picked
// automatically from USDA's descriptions (owner, 2026-11-21) and cached with is_generic = true, after which
// that row keeps its clean name and portions.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

// Function secret; no DEMO_KEY fallback, so a missing key fails loudly instead of silently rate-limiting.
const USDA_KEY = Deno.env.get('USDA_FDC_API_KEY');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const UA = 'andler-fit/0.1 (nutrition tracker)';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

type Portion = { label: string; grams: number };
type Per100g = {
  kcal: number | null; protein: number | null; carbs: number | null; fat: number | null;
  sugars: number | null; fiber: number | null; satFat: number | null; salt: number | null;
};
type Item = {
  source: 'usda' | 'off';
  externalId: string;
  name: string;
  brand: string | null;
  verified: boolean;
  generic: boolean;
  per100g: Per100g;
  servingSizeG: number | null;
  portions: Portion[];
  imageUrl: string | null;
};
const makeAdmin = () => createClient(SUPABASE_URL, SERVICE_ROLE);
type Admin = ReturnType<typeof makeAdmin>;

function num(v: unknown): number | null {
  const x = typeof v === 'string' ? parseFloat(v) : (v as number);
  return typeof x === 'number' && !Number.isNaN(x) ? x : null;
}
function round1(v: number | null): number | null {
  return v == null ? null : Math.round(v * 10) / 10;
}
function parseServingG(s: unknown): number | null {
  if (typeof s !== 'string') return null;
  const m = s.match(/([\d.]+)\s*g/i);
  return m ? num(m[1]) : null;
}

// ---------- USDA ----------

function usdaUrl(path: string): URL {
  if (!USDA_KEY) throw new Error('USDA_FDC_API_KEY is not set for the food-search function.');
  const url = new URL(`https://api.nal.usda.gov/fdc/v1/${path}`);
  url.searchParams.set('api_key', USDA_KEY);
  return url;
}

async function usdaGet(url: URL, init?: RequestInit): Promise<any> {
  let res = await fetch(url, init);
  // USDA's gateway intermittently answers 400 (nginx) or 5xx to valid requests; one retry clears it.
  if (res.status === 400 || res.status >= 500) {
    await res.body?.cancel();
    await new Promise((r) => setTimeout(r, 300));
    res = await fetch(url, init);
  }
  // A bad key (403) or rate limit (429) must surface, not look like "no results".
  if (!res.ok) {
    const body = (await res.text().catch(() => ''))
      .replace(/<[^>]*>/g, ' ')
      .replaceAll(USDA_KEY ?? '\u0000', '***')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160);
    throw new Error(`USDA ${url.pathname} failed (HTTP ${res.status})${body ? `: ${body}` : ''}`);
  }
  return res.json();
}

/** Drop USDA's distribution-program notes, e.g. "Apples, raw, with skin (Includes foods for USDA's ...)". */
function cleanName(s: string): string {
  return s.replace(/\s*\((?:includes|including)[^)]*\)/gi, '').replace(/\s+/g, ' ').trim();
}

const SIZES = ['extra small', 'small', 'medium', 'large', 'extra large', 'jumbo'];

/** Portion label as "1 large", without parenthetical notes; sizes ordered Small -> Jumbo, then the rest. */
function tidyPortions(raw: Portion[]): Portion[] {
  const seen = new Set<string>();
  const list: Portion[] = [];
  for (const p of raw) {
    const label = p.label
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/\bNLEA serving\b/i, 'serving')
      .replace(/\s+/g, ' ')
      .trim();
    if (!label || /not specified/i.test(label) || !(p.grams > 0) || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    list.push({ label, grams: p.grams });
  }
  const rank = (l: string) => {
    const i = SIZES.indexOf(l.toLowerCase().replace(/^1\s+/, ''));
    return i === -1 ? SIZES.length : i;
  };
  return list
    .map((p, i) => ({ p, i, r: rank(p.label) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.p)
    .slice(0, 10);
}

function usdaItem(f: any): Item {
  const nut = (n: string) => {
    const e = (f.foodNutrients ?? []).find((x: any) => String(x.nutrientNumber) === n);
    return e ? num(e.value) : null;
  };
  let kcal = nut('208');
  if (kcal == null) {
    const kj = nut('268') ?? nut('958');
    if (kj != null) kcal = Math.round(kj / 4.184);
  }
  const sodiumMg = nut('307');
  const portions: Portion[] = [];
  for (const m of (f.foodMeasures ?? [])) {
    const grams = num(m.gramWeight);
    const label = m.disseminationText ?? m.modifier ?? m.measureUnitName;
    if (grams && label) portions.push({ label: String(label), grams });
  }
  return {
    source: 'usda',
    externalId: String(f.fdcId),
    name: cleanName(f.description ?? 'Food'),
    brand: f.brandOwner ?? f.brandName ?? null,
    verified: true,
    generic: false,
    per100g: {
      kcal, protein: round1(nut('203')), carbs: round1(nut('205')), fat: round1(nut('204')),
      sugars: round1(nut('269')), fiber: round1(nut('291')), satFat: round1(nut('606')),
      salt: sodiumMg != null ? round1((sodiumMg * 2.5) / 1000) : null,
    },
    servingSizeG: null,
    portions: tidyPortions(portions).slice(0, 8),
    imageUrl: null,
  };
}

// POST with a JSON body: no query-string encoding of "Survey (FNDDS)" etc. for the gateway to trip over.
async function usdaSearch(q: string, limit: number, dataType: string[]): Promise<Item[]> {
  const j = await usdaGet(usdaUrl('foods/search'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: q, pageSize: limit, dataType }),
  });
  return (Array.isArray(j.foods) ? j.foods : []).map(usdaItem);
}

/** Full portion list of one food (search results don't carry portions for SR Legacy foods). */
async function usdaPortions(fdcId: string): Promise<Portion[]> {
  const d = await usdaGet(usdaUrl(`food/${encodeURIComponent(fdcId)}`));
  const raw: Portion[] = [];
  for (const p of (d.foodPortions ?? [])) {
    const grams = num(p.gramWeight);
    if (!grams) continue;
    let label = typeof p.portionDescription === 'string' ? p.portionDescription : '';
    if (!label || /not specified/i.test(label)) {
      const unit = p.measureUnit?.name && p.measureUnit.name !== 'undetermined' ? p.measureUnit.name : '';
      const what = String(p.modifier || unit || '').trim();
      if (!what) continue;
      label = `${num(p.amount) ?? 1} ${what}`;
    }
    raw.push({ label, grams });
  }
  return tidyPortions(raw);
}

// ---------- generic pick ----------

const words = (s: string): string[] => s.toLowerCase().match(/[a-z]+/g) ?? [];

function singular(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(ches|shes|sses|xes|oes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

// Processed forms that aren't "the plain food" even when the head word matches (unless the query asks for them,
// e.g. "olive oil", "orange juice").
const PROCESSED = new Set([
  'dried', 'dehydrated', 'frozen', 'canned', 'powder', 'powdered', 'juice', 'substitute', 'imitation', 'babyfood',
  'concentrate', 'mix', 'flour', 'oil', 'sauce', 'soup', 'candied', 'syrup', 'pickled',
]);

// Preparation words: not part of a generic's name; a cooked staple gets a " (cooked)" suffix instead.
const COOK_WORDS = new Set(['cooked', 'boiled', 'steamed']);

// Foods logged cooked whose "raw" USDA entries are dry weight (raw white rice ~360 kcal/100 g, cooked ~130).
const DRY_STAPLES = new Set([
  'rice', 'barley', 'millet', 'quinoa', 'oat', 'buckwheat', 'couscous', 'bulgur', 'pasta', 'noodle', 'spaghetti',
  'macaroni', 'lentil', 'chickpea', 'bean',
]);

/** Query words that identify the food: letters only, singular, cooking words dropped. */
const foodWords = (s: string): string[] => words(s).map(singular).filter((w) => !COOK_WORDS.has(w));

/**
 * Display name of an auto-picked generic: the query as typed (letters only, cooking words dropped), first letter
 * capitalized, plus " (cooked)" for a cooked staple ("white rice" -> "White rice (cooked)").
 */
function genericName(q: string, cooked = false): string {
  const s = words(q).filter((w) => !COOK_WORDS.has(w)).join(' ');
  const name = s.charAt(0).toUpperCase() + s.slice(1);
  return cooked && name ? `${name} (cooked)` : name;
}

/**
 * The plain version of `q` among USDA results, e.g. "egg" -> "Egg, whole, raw, fresh":
 * - the description's first segment is made only of query words ("Egg", not "Egg burrito"),
 * - every query word appears somewhere ("chicken breast" -> "Chicken, broilers or fryers, breast, ..."),
 * - it's a plain form: a "raw…" or "whole…" segment, or a one-segment name (so not "Egg, Benedict"),
 * - it isn't processed (dried, canned, juice, ...) unless the query says so, and it has energy data.
 * Prefers "whole", then "raw", then the fewest segments.
 * Dry staples (rice, pasta, oats, lentils, ...) are the exception: raw/dry entries are skipped and the plain
 * cooked one is picked ("Rice, white, cooked, no added fat"), flagged `cooked`.
 */
function pickGeneric(q: string, items: Item[]): { item: Item; cooked: boolean } | null {
  const qWords = foodWords(q);
  if (!qWords.length || qWords.length > 3) return null;
  const asked = new Set([...words(q), ...qWords]);
  let best: { item: Item; cooked: boolean; score: number } | null = null;
  for (const it of items) {
    if (it.source !== 'usda' || it.per100g.kcal == null) continue;
    if (words(it.name).some((w) => PROCESSED.has(w) && !asked.has(w))) continue;
    const segs = it.name.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!segs.length) continue;
    const head = words(segs[0]).map(singular);
    const all = new Set(words(segs.join(' ')).map(singular));
    if (!head.length || !head.every((w) => qWords.includes(w)) || !qWords.every((w) => all.has(w))) continue;
    const staple = head.some((w) => DRY_STAPLES.has(w));
    let score: number;
    if (staple) {
      if (segs.some((s) => /^(raw|uncooked|dry)\b/.test(s))) continue;
      if (!segs.some((s) => /^(cooked|boiled|steamed)\b/.test(s))) continue;
      const plain = segs.includes('no added fat') || segs.some((s) => s.startsWith('without salt'));
      const extras = segs.some((s) => /^(made with|fat added|with )/.test(s));
      score = 2 + (plain ? 1 : 0) - (extras ? 2 : 0) - segs.length;
    } else {
      const whole = segs.some((s) => s.startsWith('whole'));
      const raw = segs.some((s) => s.startsWith('raw'));
      if (!whole && !raw && segs.length > 1) continue;
      score = (whole ? 3 : 0) + (raw ? 2 : 0) - segs.length;
    }
    if (!best || score > best.score) best = { item: it, cooked: staple, score };
  }
  return best ? { item: best.item, cooked: best.cooked } : null;
}

function itemFromRow(r: any): Item {
  const n = (v: unknown) => (v == null ? null : Number(v));
  return {
    source: r.source,
    externalId: r.external_id,
    name: r.name,
    brand: r.brand,
    verified: r.source === 'usda',
    generic: !!r.is_generic,
    per100g: {
      kcal: n(r.energy_kcal_100g), protein: n(r.protein_100g), carbs: n(r.carbs_100g), fat: n(r.fat_100g),
      sugars: n(r.sugars_100g), fiber: n(r.fiber_100g), satFat: n(r.saturated_fat_100g), salt: n(r.salt_100g),
    },
    servingSizeG: n(r.serving_size_g),
    portions: Array.isArray(r.portions) ? r.portions : [],
    imageUrl: r.image_url,
  };
}

/**
 * An existing generic food (any source, auto-picked or curated) whose name holds every query word, so "rice"
 * finds "White rice (cooked)" and "eggs" finds "Egg" without a new pick. Exact name first, then the shortest.
 */
async function findGeneric(q: string, admin: Admin): Promise<Item | null> {
  const qWords = foodWords(q);
  if (!qWords.length) return null;
  // qWords are letters only, so the LIKE pattern has no wildcards of its own.
  const { data, error } = await admin.from('foods').select('*').eq('is_generic', true).ilike('name', `%${qWords[0]}%`).limit(50);
  if (error) {
    console.error('generic lookup error', error.message);
    return null;
  }
  const matches = (data ?? []).filter((r: any) => {
    const nameWords = new Set(foodWords(r.name));
    return qWords.every((w) => nameWords.has(w));
  });
  const exact = (r: any) => (foodWords(r.name).join(' ') === qWords.join(' ') ? 1 : 0);
  matches.sort((a: any, b: any) => exact(b) - exact(a) || a.name.length - b.name.length);
  return matches[0] ? itemFromRow(matches[0]) : null;
}

/** USDA text search with the generic food (if any) first. */
async function searchUsda(q: string, limit: number, admin: Admin): Promise<Item[]> {
  const [main, existing] = await Promise.all([
    usdaSearch(q, limit, ['SR Legacy', 'Survey (FNDDS)']),
    findGeneric(q, admin),
  ]);

  let top: Item | null = existing;
  if (!top) {
    // Plain raw/whole foods live in SR Legacy; the mixed search often ranks dishes above them.
    const sr = await usdaSearch(q, 25, ['SR Legacy']).catch((e) => {
      console.error('generic search error', String(e));
      return [] as Item[];
    });
    const picked = pickGeneric(q, [...sr, ...main]);
    const name = picked ? genericName(q, picked.cooked) : '';
    if (picked && name) {
      // Already generic under another query's name ("eggs" -> the "Egg" row): keep that name, don't flip it.
      const { data } = await admin
        .from('foods')
        .select('*')
        .eq('source', 'usda')
        .eq('is_generic', true)
        .eq('external_id', picked.item.externalId)
        .maybeSingle();
      top = data ? itemFromRow(data) : { ...picked.item, name, generic: true };
      if (!top.portions.length) {
        top.portions = await usdaPortions(top.externalId).catch((e) => {
          console.error('portions error', String(e));
          return [] as Portion[];
        });
      }
    }
  }

  const rest = main.filter((i) => !(i.source === top?.source && i.externalId === top?.externalId));
  return (top ? [top, ...rest] : rest).slice(0, limit);
}

// ---------- Open Food Facts ----------

function offProduct(p: any): Item | null {
  if (!p) return null;
  const nut = p.nutriments ?? {};
  const kcal = num(nut['energy-kcal_100g']) ??
    (num(nut['energy_100g']) != null ? Math.round((num(nut['energy_100g']) as number) / 4.184) : null);
  const ss = num(p.serving_quantity) ?? parseServingG(p.serving_size);
  // The product API returns brands as "A, B"; search.openfoodfacts.org returns ["A", "B"].
  const brand = Array.isArray(p.brands) ? p.brands.join(', ') : p.brands;
  return {
    source: 'off',
    externalId: String(p.code ?? ''),
    name: p.product_name || 'Unknown product',
    brand: brand || null,
    verified: false,
    generic: false,
    per100g: {
      kcal: round1(kcal), protein: round1(num(nut.proteins_100g)), carbs: round1(num(nut.carbohydrates_100g)),
      fat: round1(num(nut.fat_100g)), sugars: round1(num(nut.sugars_100g)), fiber: round1(num(nut.fiber_100g)),
      satFat: round1(num(nut['saturated-fat_100g'])), salt: round1(num(nut.salt_100g)),
    },
    servingSizeG: ss,
    portions: ss ? [{ label: `Serving (${ss} g)`, grams: ss }] : [],
    imageUrl: p.image_front_small_url ?? p.image_url ?? null,
  };
}

async function searchOff(q: string, limit: number): Promise<Item[]> {
  const url = new URL('https://search.openfoodfacts.org/search');
  url.searchParams.set('q', q);
  // Over-fetch: products without an energy value are dropped below.
  url.searchParams.set('page_size', String(Math.min(limit * 2, 50)));
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return [];
  const j = await res.json();
  const hits: any[] = j.hits ?? j.products ?? [];
  // Hide crowd-sourced entries with no energy value (owner, 2026-11-21); a real 0 kcal product still shows.
  // Barcode lookups keep them: the user is holding that exact product.
  return hits
    .map(offProduct)
    .filter((x): x is Item => !!x && !!x.externalId && x.per100g.kcal != null)
    .slice(0, limit);
}

async function lookupBarcode(barcode: string): Promise<Item | null> {
  const fields = 'product_name,brands,nutriments,image_front_small_url,serving_size,serving_quantity';
  const res = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${fields}`,
    { headers: { 'User-Agent': UA } },
  );
  if (!res.ok) return null;
  const j = await res.json();
  if (j.status !== 1 || !j.product) return null;
  return offProduct({ ...j.product, code: barcode });
}

// One upsert statement can't touch the same row twice, so drop repeated items before caching.
function dedupe(items: Item[]): Item[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = `${i.source}:${i.externalId}`;
    if (!i.externalId || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = new URL(req.url);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const q = String(body.q ?? url.searchParams.get('q') ?? '').trim();
    const barcode = String(body.barcode ?? url.searchParams.get('barcode') ?? '').trim();
    const source = String(body.source ?? url.searchParams.get('source') ?? 'usda');
    const limit = Math.min(Number(body.limit ?? url.searchParams.get('limit') ?? 25) || 25, 40);
    const admin = makeAdmin();

    let items: Item[] = [];
    if (barcode) {
      const one = await lookupBarcode(barcode);
      items = one ? [one] : [];
    } else if (q) {
      items = source === 'off' ? await searchOff(q, limit) : await searchUsda(q, limit, admin);
    }
    items = dedupe(items);

    // Generic rows (auto-picked or curated, e.g. "Basmati rice (cooked)") keep their name, portions and flag
    // wherever they appear, so a later search or barcode scan of the same food doesn't overwrite them.
    if (items.length) {
      const { data: gens, error } = await admin
        .from('foods')
        .select('*')
        .eq('is_generic', true)
        .in('external_id', items.map((i) => i.externalId));
      if (error) console.error('generic lookup error', error.message);
      const byKey = new Map<string, Item>((gens ?? []).map((r: any) => [`${r.source}:${r.external_id}`, itemFromRow(r)]));
      items = items.map((i) => byKey.get(`${i.source}:${i.externalId}`) ?? i);
    }

    const rows = items.map((i) => ({
      source: i.source,
      external_id: i.externalId,
      barcode: i.source === 'off' ? i.externalId : null,
      name: i.name,
      brand: i.brand,
      serving_size_g: i.servingSizeG,
      energy_kcal_100g: i.per100g.kcal,
      protein_100g: i.per100g.protein,
      carbs_100g: i.per100g.carbs,
      fat_100g: i.per100g.fat,
      sugars_100g: i.per100g.sugars,
      fiber_100g: i.per100g.fiber,
      saturated_fat_100g: i.per100g.satFat,
      salt_100g: i.per100g.salt,
      image_url: i.imageUrl,
      portions: i.portions,
      is_public: true,
      is_generic: i.generic,
    }));

    const idByExt = new Map<string, string>();
    if (rows.length) {
      const { data, error } = await admin
        .from('foods')
        .upsert(rows, { onConflict: 'source,external_id' })
        .select('id,source,external_id');
      if (error) console.error('upsert error', error.message);
      for (const r of data ?? []) idByExt.set(`${r.source}:${r.external_id}`, r.id);
    }

    const out = items.map((i) => ({ ...i, foodId: idByExt.get(`${i.source}:${i.externalId}`) ?? null }));
    return new Response(JSON.stringify({ items: out }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
