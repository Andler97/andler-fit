import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import type { EntryPatch } from '@/lib/diary';
import type { FoodLogEntry, FoodRow, FoodSource, MealType, Portion } from '@/types/db';

export type Per100g = {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  sugars: number | null;
  fiber: number | null;
  satFat: number | null;
  salt: number | null;
};

/** A food as the `food-search` edge function returns it (see CLAUDE.md "Food search"). */
export interface FoodItem {
  source: FoodSource;
  externalId: string;
  /** Stable `foods` row id; null only if the function couldn't cache the item. */
  foodId: string | null;
  name: string;
  brand: string | null;
  verified: boolean;
  /** The plain version of a food ("Egg" with Small/Medium/Large), shown before other matches. */
  generic: boolean;
  per100g: Per100g;
  servingSizeG: number | null;
  portions: Portion[];
  imageUrl: string | null;
}

// ---------- lookup ----------

// Items seen this session, keyed like the /food/[id] route param, so the detail screen opens instantly
// (and still works for an item the function couldn't cache).
const seen = new Map<string, FoodItem>();

export function foodKey(item: FoodItem): string {
  return item.foodId ?? `tmp-${item.source}-${item.externalId}`;
}

function remember(item: FoodItem): FoodItem {
  seen.set(foodKey(item), item);
  return item;
}

async function invokeFoodSearch(body: Record<string, string>): Promise<FoodItem[]> {
  const { data, error } = await supabase.functions.invoke<{ items?: FoodItem[]; error?: string }>(
    'food-search',
    { body },
  );
  if (error) {
    // FunctionsHttpError carries the Response; the function puts its reason in `{ error }`.
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      const j = await ctx.json().catch(() => null);
      if (j?.error || j?.message) throw new Error(String(j.error ?? j.message));
    }
    throw new Error(errorMessage(error, 'Food search failed.'));
  }
  if (!data || !Array.isArray(data.items)) throw new Error(data?.error ?? 'Food search returned no data.');
  return data.items.map(remember);
}

/** Text search: USDA (generic foods) by default, Open Food Facts when `packaged`. */
export function searchFoods(q: string, packaged: boolean): Promise<FoodItem[]> {
  return invokeFoodSearch(packaged ? { q, source: 'off' } : { q });
}

/**
 * As-you-type search over foods already in our database (generic foods first), via the search_foods RPC.
 * No outside API is called, so it's safe per keystroke; USDA / OFF run only on submit (searchFoods).
 */
export async function searchLocalFoods(q: string, packaged: boolean, limit = 20): Promise<FoodItem[]> {
  const { data, error } = await supabase.rpc('search_foods', { q, packaged, lim: limit });
  if (error) throw error;
  return ((data ?? []) as FoodRow[]).map((r) => remember(foodFromRow(r)));
}

/** Open Food Facts product for a barcode, or null when OFF doesn't know it. */
export async function lookupBarcode(barcode: string): Promise<FoodItem | null> {
  const items = await invokeFoodSearch({ barcode });
  return items[0] ?? null;
}

const n = (v: unknown): number | null => (v == null ? null : Number(v));

export function foodFromRow(r: FoodRow): FoodItem {
  return {
    source: r.source,
    externalId: r.external_id ?? r.barcode ?? r.id,
    foodId: r.id,
    name: r.name,
    brand: r.brand,
    verified: r.source === 'usda',
    generic: !!r.is_generic,
    per100g: {
      kcal: n(r.energy_kcal_100g),
      protein: n(r.protein_100g),
      carbs: n(r.carbs_100g),
      fat: n(r.fat_100g),
      sugars: n(r.sugars_100g),
      fiber: n(r.fiber_100g),
      satFat: n(r.saturated_fat_100g),
      salt: n(r.salt_100g),
    },
    servingSizeG: n(r.serving_size_g),
    portions: Array.isArray(r.portions) ? r.portions : [],
    imageUrl: r.image_url,
  };
}

/** Resolve a /food/[id] param: this session's items first, then the `foods` row. */
export async function getFood(key: string): Promise<FoodItem | null> {
  const hit = seen.get(key);
  if (hit) return hit;
  if (key.startsWith('tmp-')) return null;
  const { data, error } = await supabase.from('foods').select('*').eq('id', key).maybeSingle();
  if (error) throw error;
  return data ? remember(foodFromRow(data as FoodRow)) : null;
}

// ---------- portions & macros ----------

/** A choice in the "How much?" picker. `grams: null` is the Grams option (quantity is grams). */
export type PortionOption = { key: string; label: string; grams: number | null };
export const GRAMS: PortionOption = { key: 'grams', label: 'Grams', grams: null };

export function fmtNum(v: number): string {
  return String(Math.round(v * 10) / 10);
}

function portionLabel(p: Portion): string {
  // USDA labels read "1 large" / "1 cup, chopped"; the quantity field supplies the count.
  let label = p.label.trim().replace(/^1\s+/, '');
  label = label.charAt(0).toUpperCase() + label.slice(1);
  return /\(\s*[\d.,]+\s*g\s*\)$/i.test(label) ? label : `${label} (${fmtNum(p.grams)} g)`;
}

export function portionOptions(item: FoodItem): PortionOption[] {
  const named = item.portions
    .filter((p) => p.grams > 0)
    .map((p, i): PortionOption => ({ key: `p${i}`, label: portionLabel(p), grams: p.grams }));
  return [...named, GRAMS];
}

/**
 * One Medium if the food has sizes, else its first named portion × 1. A food with no named portions starts at
 * Grams with quantity 0 (owner, 2026-11-21): the field is left empty so the user types their amount without
 * deleting a prefilled one.
 */
export function defaultPortion(item: FoodItem): { option: PortionOption; quantity: number } {
  const options = portionOptions(item);
  const first = options.find((o) => o.grams != null && /^medium\b/i.test(o.label)) ?? options[0];
  return first.grams != null ? { option: first, quantity: 1 } : { option: GRAMS, quantity: 0 };
}

export function gramsFor(option: PortionOption, quantity: number): number {
  return option.grams == null ? quantity : quantity * option.grams;
}

/** "1 Large (50 g)" or "150 g". */
export function amountText(option: PortionOption, quantity: number): string {
  return option.grams == null ? `${fmtNum(quantity)} g` : `${fmtNum(quantity)} ${option.label}`;
}

export type Macros = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Macros for `grams` of a food: per100g × grams / 100. Missing values count as 0. */
export function macrosFor(item: FoodItem, grams: number): Macros {
  const f = (per100: number | null) => (per100 == null ? 0 : (per100 * grams) / 100);
  return {
    kcal: Math.round(f(item.per100g.kcal)),
    protein_g: round1(f(item.per100g.protein)),
    carbs_g: round1(f(item.per100g.carbs)),
    fat_g: round1(f(item.per100g.fat)),
  };
}

/** Share of energy from each macro (4/4/9 kcal per g), in whole percent. */
export function energySplit(m: Macros): { carbs: number; protein: number; fat: number } {
  const c = m.carbs_g * 4;
  const p = m.protein_g * 4;
  const f = m.fat_g * 9;
  const total = c + p + f;
  if (total <= 0) return { carbs: 0, protein: 0, fat: 0 };
  return { carbs: Math.round((c / total) * 100), protein: Math.round((p / total) * 100), fat: Math.round((f / total) * 100) };
}

// ---------- diary ----------

/** The `food_log_entries` row for one logged food (macros snapshotted from per-100 g values). */
export function logEntryRow(
  uid: string,
  item: FoodItem,
  meal: MealType,
  option: PortionOption,
  quantity: number,
  loggedOn: string,
) {
  const grams = gramsFor(option, quantity);
  const m = macrosFor(item, grams);
  return {
    user_id: uid,
    logged_on: loggedOn,
    meal_type: meal,
    food_id: item.foodId,
    food_name: entryName(item),
    quantity_g: Math.round(grams * 100) / 100,
    servings: option.grams == null ? null : Math.round(quantity * 100) / 100,
    serving_label: option.label,
    kcal: m.kcal,
    protein_g: m.protein_g,
    carbs_g: m.carbs_g,
    fat_g: m.fat_g,
  };
}

export async function trackFood(
  uid: string,
  item: FoodItem,
  meal: MealType,
  option: PortionOption,
  quantity: number,
  /** The diary day being viewed ('YYYY-MM-DD', local), which may be another day than today. */
  loggedOn: string,
): Promise<void> {
  const { error } = await supabase.from('food_log_entries').insert(logEntryRow(uid, item, meal, option, quantity, loggedOn));
  if (error) throw error;
}

// ---------- editing a logged entry ----------

/** The name a diary entry gets for a food: "Nutella (Ferrero)". */
function entryName(item: Pick<FoodItem, 'name' | 'brand'>): string {
  return item.brand ? `${item.name} (${item.brand})` : item.name;
}

/**
 * The food to edit a diary entry with. When the entry's food still loads, its per-100 g values and portions;
 * otherwise (no `food_id`, or the row is gone) the entry's own snapshot: its macros per 100 g and its portion.
 * The name is always the entry's (meal-plan entries carry the plan's name, not the food row's). A portion the
 * entry was logged with that the food no longer lists is added, so the amount reads as it was logged.
 */
export function itemFromEntry(entry: FoodLogEntry, food: FoodItem | null): FoodItem {
  const grams = Number(entry.quantity_g);
  const servings = entry.servings == null ? null : Number(entry.servings);
  const per100 = (v: number) => (grams > 0 ? (Number(v) * 100) / grams : null);
  const base: FoodItem = food
    ? { ...food, ...(entryName(food) === entry.food_name ? {} : { name: entry.food_name, brand: null }) }
    : {
        source: 'custom',
        externalId: entry.id,
        foodId: null,
        name: entry.food_name,
        brand: null,
        verified: false,
        generic: false,
        per100g: {
          kcal: per100(entry.kcal),
          protein: per100(entry.protein_g),
          carbs: per100(entry.carbs_g),
          fat: per100(entry.fat_g),
          sugars: null,
          fiber: null,
          satFat: null,
          salt: null,
        },
        servingSizeG: null,
        portions: [],
        imageUrl: null,
      };
  const label = entry.serving_label;
  if (servings && servings > 0 && label && !portionOptions(base).some((o) => o.grams != null && o.label === label)) {
    return { ...base, portions: [{ label, grams: grams / servings }, ...base.portions] };
  }
  return base;
}

/** The portion and quantity an entry was logged with, as the amount picker shows them. */
export function entryAmount(entry: FoodLogEntry, item: FoodItem): { option: PortionOption; quantity: number } {
  const servings = entry.servings == null ? null : Number(entry.servings);
  const named = servings != null ? portionOptions(item).find((o) => o.grams != null && o.label === entry.serving_label) : null;
  return named ? { option: named, quantity: servings! } : { option: GRAMS, quantity: Number(entry.quantity_g) };
}

/**
 * What saving the edit form changes, or null for nothing. A new meal alone moves the entry and keeps its
 * macros; a new amount re-snapshots the macros from the food's per-100 g values.
 */
export function entryPatch(
  entry: FoodLogEntry,
  item: FoodItem,
  meal: MealType,
  option: PortionOption,
  quantity: number,
): EntryPatch | null {
  const row = logEntryRow(entry.user_id, item, meal, option, quantity, entry.logged_on);
  const sameAmount =
    row.quantity_g === Number(entry.quantity_g) &&
    row.servings === (entry.servings == null ? null : Number(entry.servings)) &&
    (row.serving_label === entry.serving_label || (entry.serving_label == null && option.grams == null));
  if (sameAmount) return meal === entry.meal_type ? null : { meal_type: meal };
  return {
    meal_type: meal,
    quantity_g: row.quantity_g,
    servings: row.servings,
    serving_label: row.serving_label,
    kcal: row.kcal,
    protein_g: row.protein_g,
    carbs_g: row.carbs_g,
    fat_g: row.fat_g,
  };
}

// ---------- favorites & recents ----------

export type MyFood = FoodItem & { favorite: boolean };

/** The FOOD section: favorites (newest first), then recently logged foods that aren't favorites. */
export async function loadMyFoods(uid: string, recentLimit = 15): Promise<MyFood[]> {
  const [favs, recents] = await Promise.all([
    supabase
      .from('food_favorites')
      .select('food_id, created_at, foods(*)')
      .eq('user_id', uid)
      .order('created_at', { ascending: false }),
    supabase
      .from('food_log_entries')
      .select('food_id, logged_at, foods(*)')
      .eq('user_id', uid)
      .not('food_id', 'is', null)
      .order('logged_at', { ascending: false })
      .limit(100),
  ]);
  if (favs.error) throw favs.error;
  if (recents.error) throw recents.error;

  const out: MyFood[] = [];
  const ids = new Set<string>();
  const add = (row: unknown, favorite: boolean) => {
    const food = row as FoodRow | null;
    if (!food || ids.has(food.id)) return;
    ids.add(food.id);
    out.push({ ...remember(foodFromRow(food)), favorite });
  };
  for (const r of favs.data ?? []) add(r.foods, true);
  const favCount = out.length;
  for (const r of recents.data ?? []) {
    if (out.length - favCount >= recentLimit) break;
    add(r.foods, false);
  }
  return out;
}

export async function isFavorite(uid: string, foodId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('food_favorites')
    .select('food_id')
    .eq('user_id', uid)
    .eq('food_id', foodId)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

export async function setFavorite(uid: string, foodId: string, favorite: boolean): Promise<void> {
  const { error } = favorite
    ? await supabase
        .from('food_favorites')
        .upsert({ user_id: uid, food_id: foodId }, { onConflict: 'user_id,food_id', ignoreDuplicates: true })
    : await supabase.from('food_favorites').delete().eq('user_id', uid).eq('food_id', foodId);
  if (error) throw error;
}
