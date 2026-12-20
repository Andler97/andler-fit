// Meal-plan rules shared by the app (src/lib) and the meal-plan edge function (Deno).
// Keep this file free of imports and platform APIs so both runtimes can load it as is.

export type GoalTypeKey = 'lose_weight' | 'gain_muscle' | 'recomp';
export type MealKey = 'breakfast' | 'lunch' | 'dinner' | 'snack';

/** The four meal-plan categories (owner, 2026-12-07); each one comes from the active goal. */
export type PlanCategory = 'weight_loss' | 'maintenance' | 'lean_bulk' | 'dirty_bulk';

export const PLAN_CATEGORIES: { key: PlanCategory; label: string }[] = [
  { key: 'weight_loss', label: 'Weight loss' },
  { key: 'maintenance', label: 'Maintenance' },
  { key: 'lean_bulk', label: 'Lean bulk' },
  { key: 'dirty_bulk', label: 'Dirty bulk' },
];

export function categoryLabel(c: PlanCategory): string {
  return PLAN_CATEGORIES.find((x) => x.key === c)?.label ?? c;
}

/** Weekly rate used when a goal has none: weight loss and the dirty bulk (+550 kcal/day). */
export const DEFAULT_RATE_KG_PER_WEEK = 0.5;
/** Lean bulk: +0.25 kg/week, about +275 kcal/day (owner, 2026-12-07). */
export const LEAN_BULK_RATE_KG_PER_WEEK = 0.25;
/** Dirty bulk keeps the old gain rate for now (owner, 2026-12-08). */
export const DIRTY_BULK_RATE_KG_PER_WEEK = 0.5;

/**
 * The category a goal belongs to. Gain goals split on the weekly rate: lean at 0.25 kg/week or less, dirty
 * above. Goals saved before the rate was asked carry the DB default 0.5, so they map to the dirty bulk, which
 * matches the +550 kcal target they were given.
 */
export function goalCategory(goal: { goal_type: GoalTypeKey; rate_kg_per_week?: number | string | null }): PlanCategory {
  if (goal.goal_type === 'lose_weight') return 'weight_loss';
  if (goal.goal_type === 'recomp') return 'maintenance';
  const rate = goal.rate_kg_per_week == null ? DEFAULT_RATE_KG_PER_WEEK : Number(goal.rate_kg_per_week);
  return rate <= LEAN_BULK_RATE_KG_PER_WEEK + 1e-9 ? 'lean_bulk' : 'dirty_bulk';
}

/**
 * Each diary meal's share of the daily kcal target, per category (owner, 2026-12-08). Weight loss and
 * maintenance keep 25/30/30/15. The bulks eat 2–3 snacks, so the snack slot gets more; 25/25/25/25 until the
 * owner confirms other values. Change shares here only.
 */
export const MEAL_SHARES: Record<PlanCategory, Record<MealKey, number>> = {
  weight_loss: { breakfast: 0.25, lunch: 0.3, dinner: 0.3, snack: 0.15 },
  maintenance: { breakfast: 0.25, lunch: 0.3, dinner: 0.3, snack: 0.15 },
  lean_bulk: { breakfast: 0.25, lunch: 0.25, dinner: 0.25, snack: 0.25 },
  dirty_bulk: { breakfast: 0.25, lunch: 0.25, dinner: 0.25, snack: 0.25 },
};

/** Recommended band around a meal's share of the daily target (±15 %). */
export const MEAL_BAND = 0.15;

/** How far a plan day may be from the kcal target (owner, 2026-12-09: ±7.5 %, was ±5 %). */
export const KCAL_TOLERANCE = 0.075;
/** Fat share of a plan day's kcal that validation allows (owner, 2026-12-09: 18–35 %, was 20–35 %). */
export const FAT_SHARE = { min: 0.18, max: 0.35 } as const;

// ---------- plan data ----------

export type Diet = 'omnivore' | 'vegetarian';
export const DIETS: Diet[] = ['omnivore', 'vegetarian'];
export type FoodRole = 'protein' | 'carb' | 'fruit' | 'fat' | 'veg' | 'treat';
export const FOOD_ROLES: FoodRole[] = ['protein', 'carb', 'fruit', 'fat', 'veg', 'treat'];
export type ShoppingGroup = 'produce' | 'protein' | 'dairy' | 'pantry' | 'snacks';
export type Localized = { en: string; bg?: string | null };

export interface PlanItem {
  food_id: string;
  /** Raw meat and fish, cooked rice and potatoes, dry pasta and oats (method.md §5). */
  grams: number;
  role: FoodRole;
  label?: Localized | null;
  /** Agent picks outside the approved list carry the reason no approved food could do. */
  reason?: string | null;
  /** The quiz gap this food was put in for (closeGaps): almonds on an oat bowl for someone who rarely eats nuts. */
  gap?: FoodGroupKey | null;
}
export interface PlanMeal {
  meal: MealKey;
  ref?: string;
  name: Localized;
  display?: { bg?: string[] } | null;
  items: PlanItem[];
  /** A snack copied from another day so this day reaches its kcal target (categories.md, step 7). */
  added?: boolean | null;
}
export interface PlanDay {
  day: number;
  tip?: Localized | null;
  meals: PlanMeal[];
  /** The day whose meals this day repeats, because its own couldn't be fitted to the targets. */
  repeat_of?: number | null;
}

/**
 * Where a category's plan starts until it has a baseline week of its own (owner, 2026-12-09): maintenance and the
 * lean bulk scale the weight-loss week (W1); the dirty bulk waits for its own week. Without a vegetarian week, a
 * vegetarian plan starts from the omnivore week with meat and fish swapped by the rules.
 */
const STAND_INS: Record<PlanCategory, PlanCategory[]> = {
  weight_loss: [],
  maintenance: ['weight_loss'],
  lean_bulk: ['weight_loss'],
  dirty_bulk: [],
};

/** The baseline a plan for this category and diet starts from, or null ("coming soon"). */
export function pickBaseline<T extends { category: PlanCategory; diet: Diet }>(
  available: readonly T[],
  category: PlanCategory,
  diet: Diet,
): T | null {
  const diets: Diet[] = diet === 'vegetarian' ? ['vegetarian', 'omnivore'] : ['omnivore'];
  for (const c of [category, ...STAND_INS[category]]) {
    for (const d of diets) {
      const hit = available.find((b) => b.category === c && b.diet === d);
      if (hit) return hit;
    }
  }
  return null;
}

/** The goal targets a plan is scaled to (a snapshot of the active goal). */
export interface PlanTargets {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  floor_kcal: number;
}

/** Approved-list facts for one food (meal_plan_foods). */
export interface ApprovedFood {
  role: FoodRole;
  /** English only; plans and the shopping list show it ("White rice (cooked)"). */
  nameEn: string;
  nameBg: string | null;
  /** The general name the quiz shows ("White rice", "Eggs"); null: nameEn. */
  quizEn: string | null;
  /** false: plans may use the food but the quiz doesn't list it. */
  inQuiz: boolean;
  vegetarian: boolean;
  isTreat: boolean;
  group: ShoppingGroup;
  minG: number;
  maxG: number;
  stepG: number;
  unitG: number | null;
  unitEn: string | null;
  shopByCount: boolean;
  tags: string[];
}

/** Per-100 g values of one `foods` row, plus its approved-list entry when it has one. */
export interface FoodFacts {
  id: string;
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  approved: ApprovedFood | null;
}
export type FoodBook = ReadonlyMap<string, FoodFacts>;

type Num = number | string | null | undefined;
const num = (v: Num): number => (v == null || v === '' ? 0 : Number(v) || 0);

/** Row shapes as PostgREST returns them (numeric columns may arrive as strings). */
export interface FoodRowLike {
  id: string;
  name: string;
  energy_kcal_100g: Num;
  protein_100g: Num;
  carbs_100g: Num;
  fat_100g: Num;
}
export interface ApprovedRowLike {
  food_id: string;
  name_en: string;
  name_bg: string | null;
  quiz_en?: string | null;
  in_quiz?: boolean;
  role: FoodRole;
  vegetarian: boolean;
  is_treat: boolean;
  shopping_group: ShoppingGroup;
  min_g: Num;
  max_g: Num;
  step_g: Num;
  unit_g: Num;
  unit_en: string | null;
  shop_by_count: boolean;
  tags: string[] | null;
}

export function approvedFromRow(r: ApprovedRowLike): ApprovedFood {
  return {
    role: r.role,
    nameEn: r.name_en,
    nameBg: r.name_bg,
    quizEn: r.quiz_en ?? null,
    inQuiz: r.in_quiz ?? true,
    vegetarian: r.vegetarian,
    isTreat: r.is_treat,
    group: r.shopping_group,
    minG: num(r.min_g),
    maxG: num(r.max_g),
    stepG: num(r.step_g) || 10,
    unitG: r.unit_g == null ? null : num(r.unit_g),
    unitEn: r.unit_en,
    shopByCount: r.shop_by_count,
    tags: r.tags ?? [],
  };
}

export function buildFoodBook(foods: FoodRowLike[], approved: ApprovedRowLike[]): Map<string, FoodFacts> {
  const ap = new Map(approved.map((a) => [a.food_id, approvedFromRow(a)]));
  const book = new Map<string, FoodFacts>();
  for (const f of foods) {
    book.set(f.id, {
      id: f.id,
      name: f.name,
      kcal: num(f.energy_kcal_100g),
      protein: num(f.protein_100g),
      carbs: num(f.carbs_100g),
      fat: num(f.fat_100g),
      approved: ap.get(f.id) ?? null,
    });
  }
  return book;
}

/** Every food_id a plan uses. */
export function planFoodIds(days: PlanDay[]): string[] {
  const ids = new Set<string>();
  for (const d of days) for (const m of d.meals) for (const it of m.items) ids.add(it.food_id);
  return [...ids];
}

/** The name a plan shows for a food: the approved list's English name, else the foods row's. */
export function foodName(book: FoodBook, id: string): string {
  const f = book.get(id);
  return f?.approved?.nameEn ?? f?.name ?? 'Unknown food';
}

// ---------- totals ----------

export type Macros = { kcal: number; protein: number; carbs: number; fat: number };
const zero = (): Macros => ({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
const addInto = (a: Macros, b: Macros) => {
  a.kcal += b.kcal;
  a.protein += b.protein;
  a.carbs += b.carbs;
  a.fat += b.fat;
};

export function itemMacros(book: FoodBook, item: { food_id: string; grams: number }): Macros {
  const f = book.get(item.food_id);
  if (!f) return zero();
  const k = item.grams / 100;
  return { kcal: f.kcal * k, protein: f.protein * k, carbs: f.carbs * k, fat: f.fat * k };
}

export function mealTotals(book: FoodBook, meal: PlanMeal): Macros {
  const t = zero();
  for (const it of meal.items) addInto(t, itemMacros(book, it));
  return t;
}

export function dayTotals(book: FoodBook, day: PlanDay): Macros {
  const t = zero();
  for (const m of day.meals) addInto(t, mealTotals(book, m));
  return t;
}

// ---------- scaling (categories.md, "Scaling a plan to one user") ----------

/** Gram bounds and kitchen step for foods without an approved-list entry. */
const DEFAULT_BOUNDS: Record<FoodRole, { minG: number; maxG: number; stepG: number }> = {
  protein: { minG: 50, maxG: 300, stepG: 10 },
  carb: { minG: 20, maxG: 400, stepG: 10 },
  fruit: { minG: 50, maxG: 250, stepG: 10 },
  fat: { minG: 5, maxG: 40, stepG: 5 },
  veg: { minG: 20, maxG: 500, stepG: 10 },
  treat: { minG: 30, maxG: 200, stepG: 10 },
};

export function boundsFor(book: FoodBook, item: PlanItem): { minG: number; maxG: number; stepG: number } {
  const a = book.get(item.food_id)?.approved;
  return a ? { minG: a.minG, maxG: a.maxG, stepG: a.stepG } : DEFAULT_BOUNDS[item.role];
}

/** Fixed items: vegetables keep their amount; the cooking fat stays at its teaspoon. */
function isFixed(book: FoodBook, item: PlanItem): boolean {
  if (item.role === 'veg') return true;
  const tags = book.get(item.food_id)?.approved?.tags ?? [];
  return tags.includes('cooking_fat');
}

/** Rounds to the food's kitchen step (an egg, half a banana, a teaspoon, 10 g of meat) inside its bounds. */
export function roundGrams(grams: number, b: { minG: number; maxG: number; stepG: number }): number {
  const stepped = Math.round(grams / b.stepG) * b.stepG;
  const r = Math.min(b.maxG, Math.max(b.minG, stepped));
  return Math.round(r * 10) / 10;
}

/** Fat share of kcal a scaled day aims for; validation allows FAT_SHARE (18–35 %). */
function fatBand(category: PlanCategory): { lo: number; hi: number } {
  return { lo: 0.22, hi: category === 'dirty_bulk' ? 0.33 : 0.3 };
}

/** Scaling aims protein at the target to 120 % of it (a plan may go over it; method.md §1). */
const PROTEIN_CAP = 1.2;
/**
 * Protein may rise past the aim up to 150 % of the target when that's what reaching the kcal takes: otherwise
 * protein foods are cut to their minimum portions while carbs hit their maximum and the day falls short
 * (owner, 2026-12-09).
 */
const PROTEIN_CEILING = 1.5;
/** Treats stay under this share of a dirty-bulk day (validation allows 20 %). */
const TREAT_SHARE = 0.18;

type Group = 'protein' | 'carb' | 'fat' | 'treat';
const groupOf = (role: FoodRole): Group | null =>
  role === 'protein' ? 'protein' : role === 'carb' || role === 'fruit' ? 'carb' : role === 'fat' ? 'fat' : role === 'treat' ? 'treat' : null;

/**
 * Scales one day to the targets: vegetables fixed; protein items until protein meets the target (up to 120 % of
 * it); fat items to keep fat near its share; carb and fruit items absorb the remaining kcal. Then rounds to
 * kitchen units inside each food's bounds and nudges items a step at a time to land close to the kcal target.
 * A day still over target with every item at its minimum drops its last snack, then every snack (categories.md,
 * step 7).
 */
export function scaleDay(book: FoodBook, day: PlanDay, targets: PlanTargets, category: PlanCategory): PlanDay {
  const T = Math.max(targets.kcal, targets.floor_kcal);
  let best = scaleItems(book, day, targets, category);
  let kcal = dayTotals(book, best).kcal;
  const snacks = day.meals.filter((m) => m.meal === 'snack');
  if (kcal > T * 1.05 && snacks.length) {
    const last = day.meals.lastIndexOf(snacks[snacks.length - 1]);
    const lighter = [day.meals.filter((_, i) => i !== last)];
    if (snacks.length > 1) lighter.push(day.meals.filter((m) => m.meal !== 'snack'));
    for (const meals of lighter) {
      const scaled = scaleItems(book, { ...day, meals }, targets, category);
      const t = dayTotals(book, scaled);
      if (Math.abs(t.kcal - T) < Math.abs(kcal - T) && t.protein >= targets.protein_g * 0.95 && t.kcal >= targets.floor_kcal) {
        best = scaled;
        kcal = t.kcal;
      }
    }
  }
  return best;
}

function scaleItems(book: FoodBook, day: PlanDay, targets: PlanTargets, category: PlanCategory): PlanDay {
  const items = day.meals.flatMap((m) => m.items);
  const sum: Record<Group | 'fixed', Macros> = {
    fixed: zero(),
    protein: zero(),
    carb: zero(),
    fat: zero(),
    treat: zero(),
  };
  for (const it of items) {
    const g = isFixed(book, it) ? 'fixed' : groupOf(it.role) ?? 'fixed';
    addInto(sum[g], itemMacros(book, it));
  }
  const T = Math.max(targets.kcal, targets.floor_kcal);
  const P = targets.protein_g;
  const total = sum.fixed.kcal + sum.protein.kcal + sum.carb.kcal + sum.fat.kcal + sum.treat.kcal;
  const k = total - sum.fixed.kcal > 0 ? (T - sum.fixed.kcal) / (total - sum.fixed.kcal) : 1;
  const f: Record<Group, number> = { protein: k, carb: k, fat: k, treat: k };
  const band = fatBand(category);

  for (let iter = 0; iter < 6; iter++) {
    const other = (key: keyof Macros, skip: Group) =>
      sum.fixed[key] + (['protein', 'carb', 'fat', 'treat'] as Group[]).reduce((a, g) => (g === skip ? a : a + f[g] * sum[g][key]), 0);
    if (sum.protein.protein > 0) {
      const rest = other('protein', 'protein');
      const need = (P * 1.02 - rest) / sum.protein.protein;
      const cap = (P * PROTEIN_CAP - rest) / sum.protein.protein;
      f.protein = Math.max(need, Math.min(k, Math.max(need, cap)), 0.3);
    }
    if (sum.treat.kcal > 0) f.treat = Math.min(f.treat, (TREAT_SHARE * T) / sum.treat.kcal);
    if (sum.fat.fat > 0) {
      const fatG = other('fat', 'fat') + f.fat * sum.fat.fat;
      const share = (fatG * 9) / T;
      if (share > band.hi) f.fat = Math.max(0.2, f.fat - ((share - band.hi) * T) / 9 / sum.fat.fat);
      else if (share < band.lo) f.fat = f.fat + ((band.lo - share) * T) / 9 / sum.fat.fat;
    }
    if (sum.carb.kcal > 0) f.carb = Math.max(0.2, (T - other('kcal', 'carb')) / sum.carb.kcal);
  }

  const scaled: PlanDay = {
    ...day,
    meals: day.meals.map((m) => ({
      ...m,
      items: m.items.map((it) => {
        if (isFixed(book, it)) return { ...it };
        const g = groupOf(it.role);
        return g ? { ...it, grams: roundGrams(it.grams * f[g], boundsFor(book, it)) } : { ...it };
      }),
    })),
  };
  return fineTune(book, scaled, targets, band);
}

/**
 * Greedy one-step moves (carbs first) until the day is within 1.5 % of the kcal target, at or above the floor,
 * with protein between the target and 120 % of it, fat in its band and treats under their share. Fat aims inside
 * the band (22–30 %, not at validation's edge), and protein may go past 120 % (up to 150 %) when reaching the kcal
 * needs it.
 */
function fineTune(book: FoodBook, day: PlanDay, targets: PlanTargets, band: { lo: number; hi: number }): PlanDay {
  const T = Math.max(targets.kcal, targets.floor_kcal);
  const P = targets.protein_g;
  const floor = targets.floor_kcal;
  const refs: { m: number; i: number }[] = [];
  let treatKcal = 0;
  day.meals.forEach((m, mi) =>
    m.items.forEach((it, ii) => {
      if (!isFixed(book, it) && groupOf(it.role)) refs.push({ m: mi, i: ii });
      if (it.role === 'treat') treatKcal += itemMacros(book, it).kcal;
    }),
  );
  const score = (t: Macros) => {
    const fatShare = t.kcal > 0 ? (t.fat * 9) / t.kcal : 0;
    return (
      Math.abs(t.kcal - T) / T +
      50 * Math.max(0, (floor - t.kcal) / floor) +
      2 * Math.max(0, (P - t.protein) / P) +
      0.05 * Math.max(0, (t.protein - P * PROTEIN_CAP) / P) +
      5 * Math.max(0, (t.protein - P * PROTEIN_CEILING) / P) +
      4 * Math.max(0, band.lo - fatShare, fatShare - band.hi)
    );
  };
  const preference: Record<Group, number> = { carb: 0, protein: 0.0005, fat: 0.001, treat: 0.002 };
  let cur = dayTotals(book, day);
  for (let n = 0; n < 80; n++) {
    const fatShare = (cur.fat * 9) / cur.kcal;
    if (
      Math.abs(cur.kcal - T) <= T * 0.015 &&
      cur.kcal >= floor &&
      cur.protein >= P &&
      cur.protein <= P * PROTEIN_CAP &&
      fatShare >= band.lo &&
      fatShare <= band.hi
    ) {
      break;
    }
    const base = score(cur);
    let best: { ref: { m: number; i: number }; grams: number; s: number } | null = null;
    for (const ref of refs) {
      const it = day.meals[ref.m].items[ref.i];
      const b = boundsFor(book, it);
      for (const dir of [-1, 1]) {
        const grams = Math.round((it.grams + dir * b.stepG) * 10) / 10;
        if (grams < b.minG - 1e-9 || grams > b.maxG + 1e-9 || grams <= 0) continue;
        const delta = itemMacros(book, { food_id: it.food_id, grams: grams - it.grams });
        if (it.role === 'treat' && dir > 0 && treatKcal + delta.kcal > TREAT_SHARE * T) continue;
        const next = { kcal: cur.kcal + delta.kcal, protein: cur.protein + delta.protein, carbs: cur.carbs + delta.carbs, fat: cur.fat + delta.fat };
        const s = score(next) + preference[groupOf(it.role) ?? 'treat'];
        if (s < base - 1e-6 && (!best || s < best.s)) best = { ref, grams, s };
      }
    }
    if (!best) break;
    const it = day.meals[best.ref.m].items[best.ref.i];
    const delta = itemMacros(book, { food_id: it.food_id, grams: best.grams - it.grams });
    day.meals[best.ref.m].items[best.ref.i] = { ...it, grams: best.grams };
    addInto(cur, delta);
    if (it.role === 'treat') treatKcal += delta.kcal;
  }
  return day;
}

export function scalePlan(book: FoodBook, days: PlanDay[], targets: PlanTargets, category: PlanCategory): PlanDay[] {
  return days.map((d) => scaleDay(book, d, targets, category));
}

// ---------- validation ----------

export interface DayCheck {
  day: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fatPct: number;
}
export interface PlanValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  days: DayCheck[];
}

/** Foods the owner's rules keep out (method.md §6), checked by name on foods outside the approved list. */
const AVOID_RE =
  /\b(sugar|sugars|syrup|soda|cola|soft drinks?|sweetened|sunflower|rapeseed|canola|palm|margarine|shortening|hydrogenated|vegetable (oils?|fats?)|white bread|deep[- ]fried|doughnuts?|donuts?)\b/i;
/** Phrases that mention sugar without containing it. */
const NO_SUGAR_RE = /\b((no|without) (added )?sugars?|sugar[- ]free|unsweetened)\b/gi;
/** Treats, allowed only in a dirty bulk. */
const TREAT_RE =
  /\b(ice creams?|cakes?|cookies?|pastr(y|ies)|desserts?|cand(y|ies)|waffles?|puddings?|milk chocolate|croissants?|brownies?|muffins?)\b/i;
/** Meat and fish, kept out of vegetarian plans. */
const MEAT_RE =
  /\b(chicken|turkey|beef|pork|lamb|veal|ham|bacon|sausages?|salami|meat|fish|seafood|salmon|tuna|cod|hake|mackerel|trout|sardines?|anchov\w*|herring|shrimps?|prawns?|mussels?|squid|octopus|crabs?|lobsters?|crustaceans?|mollusks?|gelatine?|duck|liver)\b/i;

const isAvoided = (name: string) => AVOID_RE.test(name.replace(NO_SUGAR_RE, ''));
const isTreatName = (name: string) => TREAT_RE.test(name.replace(/\brice cakes?\b/gi, ''));
const isMeatName = (name: string) => MEAT_RE.test(name);

const MEAL_LABEL: Record<MealKey, string> = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'snack' };

/**
 * Checks a plan against the owner's rules. Errors make a plan unusable; meal shares outside the diary band are
 * warnings. Used for every plan the app stores.
 */
export function validatePlan(input: {
  book: FoodBook;
  days: PlanDay[];
  targets: PlanTargets;
  category: PlanCategory;
  diet: Diet;
}): PlanValidation {
  const { book, days, targets, category, diet } = input;
  const errors: string[] = [];
  const warnings: string[] = [];
  const checks: DayCheck[] = [];

  if (days.length !== 7) errors.push(`The plan has ${days.length} days, not 7.`);
  days.forEach((d, i) => {
    if (d.day !== i + 1) errors.push(`Day ${i + 1} is numbered ${d.day}.`);
  });

  for (const d of days) {
    const c = checkDay({ book, day: d, targets, category, diet });
    errors.push(...c.errors);
    warnings.push(...c.warnings);
    checks.push(c.check);
  }
  return { ok: errors.length === 0, errors, warnings, days: checks };
}

const pctText = (share: number) => `${Math.round(share * 1000) / 10}`;

/** One day's checks (validatePlan without the week-level ones). */
function checkDay(input: {
  book: FoodBook;
  day: PlanDay;
  targets: PlanTargets;
  category: PlanCategory;
  diet: Diet;
}): { errors: string[]; warnings: string[]; check: DayCheck } {
  const { book, day: d, targets, category, diet } = input;
  const errors: string[] = [];
  const warnings: string[] = [];
  const T = Math.max(targets.kcal, targets.floor_kcal);
  const dirty = category === 'dirty_bulk';
  const at = `Day ${d.day}`;
  for (const need of ['breakfast', 'lunch', 'dinner'] as MealKey[]) {
    if (!d.meals.some((m) => m.meal === need && m.items.length)) errors.push(`${at} has no ${need}.`);
  }
  let treatKcal = 0;
  for (const m of d.meals) {
    if (!MEAL_LABEL[m.meal]) errors.push(`${at}: unknown meal "${m.meal}".`);
    let oliveOil = 0;
    let butter = 0;
    for (const it of m.items) {
      const f = book.get(it.food_id);
      if (!f) {
        errors.push(`${at} ${m.meal}: food ${it.food_id} does not exist.`);
        continue;
      }
      if (!(it.grams > 0)) errors.push(`${at} ${m.meal}: ${f.name} needs grams above 0.`);
      if (!FOOD_ROLES.includes(it.role)) errors.push(`${at} ${m.meal}: ${f.name} has an unknown role.`);
      const a = f.approved;
      const name = a?.nameEn ?? f.name;
      if (!a) {
        if (!it.reason?.trim()) errors.push(`${at} ${m.meal}: ${f.name} is not on the approved list and has no reason.`);
        if (isAvoided(f.name)) errors.push(`${at} ${m.meal}: ${f.name} is on the avoid list.`);
        if (diet === 'vegetarian' && isMeatName(f.name)) errors.push(`${at} ${m.meal}: ${f.name} is not vegetarian.`);
      } else {
        if (diet === 'vegetarian' && !a.vegetarian) errors.push(`${at} ${m.meal}: ${name} is not vegetarian.`);
        if (a.role !== it.role) {
          warnings.push(`${at} ${m.meal}: ${name} is listed as ${a.role} but used as ${it.role}.`);
        }
      }
      const isTreat = it.role === 'treat' || a?.isTreat || (!a && isTreatName(f.name));
      if (isTreat) {
        if (!dirty) errors.push(`${at} ${m.meal}: ${name} is a treat; treats are only in a dirty bulk.`);
        treatKcal += itemMacros(book, it).kcal;
      }
      const tags = a?.tags ?? [];
      if (tags.includes('olive_oil') || (!a && /olive oil/i.test(f.name))) oliveOil += it.grams;
      if (tags.includes('cooking_fat')) butter += it.grams;
    }
    if (oliveOil > 0 && category === 'weight_loss') {
      errors.push(`${at} ${m.meal}: no olive oil in weight-loss plans.`);
    } else if (oliveOil > 15.5) {
      errors.push(`${at} ${m.meal}: ${Math.round(oliveOil)} g olive oil is more than a tablespoon.`);
    }
    if (butter > 5.5) warnings.push(`${at} ${m.meal}: ${Math.round(butter)} g butter is more than a teaspoon.`);
  }

  const t = dayTotals(book, d);
  const fatPct = t.kcal > 0 ? (t.fat * 9) / t.kcal : 0;
  const check: DayCheck = {
    day: d.day,
    kcal: Math.round(t.kcal),
    protein: Math.round(t.protein),
    carbs: Math.round(t.carbs),
    fat: Math.round(t.fat),
    fatPct: Math.round(fatPct * 1000) / 10,
  };
  if (Math.abs(t.kcal - T) > T * KCAL_TOLERANCE) {
    errors.push(`${at}: ${Math.round(t.kcal)} kcal is more than ${pctText(KCAL_TOLERANCE)} % from ${T}.`);
  }
  if (t.kcal < targets.floor_kcal) errors.push(`${at}: ${Math.round(t.kcal)} kcal is under the ${targets.floor_kcal} kcal floor.`);
  if (t.protein < targets.protein_g * 0.95) {
    errors.push(`${at}: protein ${Math.round(t.protein)} g is under 95 % of ${targets.protein_g} g.`);
  }
  // One decimal: 19.7 % must not read as "20 %" next to a 20 % limit.
  if (fatPct < FAT_SHARE.min || fatPct > FAT_SHARE.max) {
    errors.push(`${at}: fat is ${pctText(fatPct)} % of kcal (allowed ${pctText(FAT_SHARE.min)}–${pctText(FAT_SHARE.max)} %).`);
  }
  if (treatKcal > t.kcal * 0.2) errors.push(`${at}: treats are ${Math.round((treatKcal / t.kcal) * 100)} % of kcal (max 20 %).`);

  // Diary shares: warnings only.
  const shares = MEAL_SHARES[category];
  for (const key of Object.keys(shares) as MealKey[]) {
    const kcal = d.meals.filter((m) => m.meal === key).reduce((a, m) => a + mealTotals(book, m).kcal, 0);
    const share = t.kcal > 0 ? kcal / t.kcal : 0;
    if (Math.abs(share - shares[key]) > shares[key] * MEAL_BAND) {
      warnings.push(`${at}: ${key} is ${Math.round(share * 100)} % of the day (diary aims ${Math.round(shares[key] * 100)} %).`);
    }
  }
  return { errors, warnings, check };
}

// ---------- quiz (owner, 2026-12-08: diet, likes, dislikes, nutrition gaps; no allergies or health data) ----------

export type Frequency = 'rarely' | 'weekly' | 'often';
export const FREQUENCIES: { key: Frequency; label: string }[] = [
  { key: 'rarely', label: 'Rarely' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'often', label: 'Often' },
];

export type FoodGroupKey = 'oily_fish' | 'vegetables' | 'fruit' | 'legumes' | 'whole_grains' | 'dairy' | 'nuts';
/** Food groups the quiz asks about. "Rarely" marks a gap the plan fills with foods (never supplements). */
export const QUIZ_FOOD_GROUPS: { key: FoodGroupKey; label: string; omnivoreOnly?: boolean }[] = [
  { key: 'oily_fish', label: 'Oily fish (salmon, trout, mackerel)', omnivoreOnly: true },
  { key: 'vegetables', label: 'Vegetables' },
  { key: 'fruit', label: 'Fruit' },
  { key: 'legumes', label: 'Beans, lentils, chickpeas' },
  { key: 'whole_grains', label: 'Whole grains (oats, rye bread, quinoa)' },
  { key: 'dairy', label: 'Dairy (yogurt, skyr, cheese, milk)' },
  { key: 'nuts', label: 'Nuts and seeds' },
];

export interface QuizAnswers {
  diet: Diet;
  go_to_foods: string[];
  disliked_foods: string[];
  food_groups: Partial<Record<FoodGroupKey, Frequency>>;
}

/** Keeps only known answers: approved food ids, known groups and frequencies, at most 40 foods per list. */
export function cleanQuiz(raw: unknown, approvedIds: ReadonlySet<string>): QuizAnswers | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!DIETS.includes(r.diet as Diet)) return null;
  const ids = (v: unknown) =>
    Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && approvedIds.has(x)))].slice(0, 40) : [];
  const disliked = ids(r.disliked_foods);
  const goTo = ids(r.go_to_foods).filter((id) => !disliked.includes(id));
  const groups: Partial<Record<FoodGroupKey, Frequency>> = {};
  const g = r.food_groups && typeof r.food_groups === 'object' ? (r.food_groups as Record<string, unknown>) : {};
  for (const { key } of QUIZ_FOOD_GROUPS) {
    const v = g[key];
    if (FREQUENCIES.some((f) => f.key === v)) groups[key] = v as Frequency;
  }
  return { diet: r.diet as Diet, go_to_foods: goTo, disliked_foods: disliked, food_groups: groups };
}

// ---------- food groups in a week (the quiz's nutrition gaps) ----------

/** The food groups a person eats "rarely" (oily fish only for omnivores), in the quiz's order. */
export function quizGaps(groups: { readonly [key: string]: string | undefined } | null | undefined, diet: Diet): FoodGroupKey[] {
  return QUIZ_FOOD_GROUPS.filter((g) => groups?.[g.key] === 'rarely' && !(g.omnivoreOnly && diet === 'vegetarian')).map(
    (g) => g.key,
  );
}

/** The approved-list tag of each group; vegetables and fruit come from the item's role. */
const GROUP_TAG: Record<Exclude<FoodGroupKey, 'vegetables' | 'fruit'>, string> = {
  oily_fish: 'oily_fish',
  legumes: 'legume',
  whole_grains: 'whole_grain',
  nuts: 'nuts',
  dairy: 'dairy',
};

/** Whether a plan item belongs to a quiz food group. A food outside the approved list counts only as vegetables or fruit. */
export function inFoodGroup(book: FoodBook, item: Pick<PlanItem, 'food_id' | 'role'>, group: FoodGroupKey): boolean {
  if (group === 'vegetables') return item.role === 'veg';
  if (group === 'fruit') return item.role === 'fruit';
  return (book.get(item.food_id)?.approved?.tags ?? []).includes(GROUP_TAG[group]);
}

export interface FoodGroupWeek {
  group: FoodGroupKey;
  /** Meals that hold the group. */
  meals: number;
  /** Days that hold it. */
  days: number;
  /** Its grams on the week's lightest day (0 when a day has none). */
  minDayG: number;
  /** Its foods by their general (quiz) name, the most grams in the week first (broccoli before garlic). */
  foods: string[];
}

/** How a week covers one quiz food group: in how many meals and days, the lightest day's grams, and which foods. */
export function foodGroupWeek(book: FoodBook, days: PlanDay[], group: FoodGroupKey): FoodGroupWeek {
  let meals = 0;
  let daysWith = 0;
  let minDayG = days.length ? Infinity : 0;
  const foods = new Map<string, number>();
  for (const d of days) {
    let dayG = 0;
    for (const m of d.meals) {
      let hit = false;
      for (const it of m.items) {
        if (!inFoodGroup(book, it, group)) continue;
        hit = true;
        dayG += it.grams;
        const f = book.get(it.food_id);
        const name = f ? (f.approved?.quizEn ?? dishWord(f)) : foodName(book, it.food_id);
        foods.set(name, (foods.get(name) ?? 0) + it.grams);
      }
      if (hit) meals++;
    }
    if (dayG > 0) daysWith++;
    minDayG = Math.min(minDayG, dayG);
  }
  // A stable sort keeps the week's order among equals.
  const ranked = [...foods].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  return { group, meals, days: daysWith, minDayG, foods: ranked };
}

// The plan view's "Foods you rarely eat" (the quiz promises "Whatever you eat rarely, your week will have more of.").

/** One food group the person eats rarely, and how often the shown week has it. */
export interface GapRow {
  group: FoodGroupKey;
  /** The quiz's name without its examples: "Oily fish", "Beans, lentils, chickpeas". */
  label: string;
  /** "5 meals", "Every day", "450 g+ a day", "None this week". */
  value: string;
  /** "Salmon, mackerel, sea bass and smoked salmon", or null when the week has none. */
  foods: string | null;
}

/** Groups a week has a few times, counted in meals; the rest count days. */
const MEAL_GROUPS: ReadonlySet<FoodGroupKey> = new Set(['oily_fish', 'legumes', 'nuts']);

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Salmon, mackerel and trout"; past four foods, "Tomatoes, cucumbers, broccoli, spinach and more". */
function foodList(names: string[]): string | null {
  if (!names.length) return null;
  const shown = names.slice(0, 4).map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n));
  if (names.length > shown.length) return `${shown.join(', ')} and more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0];
}

/** For each food group the person eats rarely, how often the shown week has it and with which foods. */
export function gapRows(book: FoodBook, days: PlanDay[], gaps: FoodGroupKey[]): GapRow[] {
  return gaps.map((group) => {
    const w = foodGroupWeek(book, days, group);
    const label = (QUIZ_FOOD_GROUPS.find((g) => g.key === group)?.label ?? group).replace(/\s*\(.*\)$/, '');
    let value: string;
    if (!w.meals) value = 'None this week';
    else if (MEAL_GROUPS.has(group)) value = counted(w.meals, 'meal', 'meals');
    else if (w.days < days.length) value = counted(w.days, 'day', 'days');
    // Vegetables are in every day; what counts is how much.
    else if (group === 'vegetables' && w.minDayG >= 100) value = `${Math.floor(w.minDayG / 50) * 50} g+ a day`;
    else value = 'Every day';
    return { group, label, value, foods: foodList(w.foods) };
  });
}

// ---------- swaps ----------

/** Whether an approved food may stand in for an item of this role in this plan. */
export function canUse(f: FoodFacts, role: FoodRole, diet: Diet, category: PlanCategory): boolean {
  const a = f.approved;
  if (!a || a.role !== role) return false;
  if (diet === 'vegetarian' && !a.vegetarian) return false;
  if (a.isTreat && category !== 'dirty_bulk') return false;
  if (a.tags.includes('olive_oil') && category === 'weight_loss') return false;
  if (a.tags.includes('cooking_fat')) return false;
  return true;
}

/**
 * Replaces an item's food, keeping its job: the same protein for protein foods, the same kcal for carbs, fruit,
 * fats and treats, the same grams for vegetables. Rounded to the new food's kitchen step and bounds.
 */
export function swapItem(book: FoodBook, item: PlanItem, foodId: string, reason?: string | null): PlanItem {
  const grams = swapGrams(book, item, foodId);
  const next: PlanItem = { food_id: foodId, grams, role: item.role, label: null, reason: reason ?? null };
  return { ...next, grams: roundGrams(grams, boundsFor(book, next)) };
}

/** The new food's grams for the same job, before rounding to its kitchen step and bounds. */
function swapGrams(book: FoodBook, item: PlanItem, foodId: string): number {
  const from = book.get(item.food_id);
  const to = book.get(foodId);
  if (!from || !to || item.role === 'veg') return item.grams;
  if (item.role === 'protein' && from.protein > 3 && to.protein > 3) return (item.grams * from.protein) / to.protein;
  if (from.kcal > 0 && to.kcal > 0) return (item.grams * from.kcal) / to.kcal;
  return item.grams;
}

/** A food's name for dish names: the approved English name without its "(…)" qualifier. */
const dishWord = (f: FoodFacts): string => (f.approved?.nameEn ?? f.name).replace(/\s*\([^)]*\)/g, '').trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The dish name after a swap: the old food's name in it becomes the new food's ("Oven salmon with beet salad" →
 * "Oven mackerel with beet salad", "Chicken chili…" → "Trout chili…", "…, salad, rice" → "…, salad, lentils").
 * Unchanged when the name doesn't mention the old food.
 */
export function renameDish(name: string, from: FoodFacts, to: FoodFacts): string {
  const old = dishWord(from);
  const next = dishWord(to);
  if (!old || !next) return name;
  // Dish names often use a food's main word with some of its other words: "chicken" for "Chicken breast", "rice"
  // for "White rice", "red beans" for "Red kidney beans" (which must not become "red lentils").
  const parts = old.split(/\s+/).map(escapeRe);
  const last = parts[parts.length - 1];
  const patterns =
    parts.length < 2
      ? [last]
      : /^(breast|fillet|mince)$/i.test(last)
        ? [parts.join('\\s+'), parts[0]]
        : [`(?:(?:${parts.slice(0, -1).join('|')})\\s+)*${last}`];
  for (const p of patterns) {
    const m = new RegExp(`\\b${p}(e?s)?\\b`, 'i').exec(name);
    if (!m) continue;
    let repl = m.index === 0 ? next.charAt(0).toUpperCase() + next.slice(1) : next.toLowerCase();
    if (m[1] && to.approved?.shopByCount) repl += 's';
    return name.slice(0, m.index) + repl + name.slice(m.index + m[0].length);
  }
  return name;
}

/** Replaces one item's food and keeps the meal's name in step (the Bulgarian name and lines are dropped). */
export function swapInMeal(book: FoodBook, meal: PlanMeal, index: number, foodId: string, reason?: string | null): void {
  const item = meal.items[index];
  const from = book.get(item.food_id);
  const to = book.get(foodId);
  meal.items[index] = swapItem(book, item, foodId, reason);
  meal.display = null;
  if (from && to) {
    const en = renameDish(meal.name.en, from, to);
    if (en !== meal.name.en) meal.name = { en, bg: null };
  }
}

/** Who a rules swap is for: the user's dislikes and diet (go-to foods are preferred as stand-ins). */
export interface SwapRules {
  disliked: ReadonlySet<string>;
  goTo: ReadonlySet<string>;
  diet: Diet;
  category: PlanCategory;
}

/** Why an item has to change: a disliked food, or meat or fish in a vegetarian plan. */
function swapNeed(book: FoodBook, item: PlanItem, rules: SwapRules): 'dislike' | 'diet' | null {
  const from = book.get(item.food_id);
  if (!from) return null;
  if (rules.disliked.has(item.food_id)) return 'dislike';
  if (rules.diet === 'vegetarian' && from.approved && !from.approved.vegetarian) return 'diet';
  return null;
}

/**
 * Approved foods that can stand in for an item, best first: close in kcal (and protein, for protein foods), the
 * same kind (eggs and dairy stay eggs or dairy, meat and fish stay meat or fish: no trout at breakfast), sharing
 * tags (fish for fish), the user's go-to foods, and a portion the new food's gram limits can hold (no 180 g of sea
 * bass turned into smoked salmon, which stops at 100 g).
 */
export function rankSubstitutes(book: FoodBook, item: PlanItem, rules: SwapRules): string[] {
  const from = book.get(item.food_id);
  if (!from) return [];
  const tags = from.approved?.tags ?? [];
  const ranked: { id: string; score: number }[] = [];
  for (const f of book.values()) {
    if (f.id === item.food_id || rules.disliked.has(f.id) || !canUse(f, item.role, rules.diet, rules.category)) continue;
    const shared = f.approved!.tags.filter((t) => tags.includes(t)).length;
    const kcalGap = Math.abs(f.kcal - from.kcal) / Math.max(from.kcal, 1);
    const protGap = item.role === 'protein' ? Math.abs(f.protein - from.protein) / Math.max(from.protein, 1) : 0;
    const otherKind = from.approved && f.approved!.vegetarian !== from.approved.vegetarian ? 2 : 0;
    // Only a real misfit counts (past 25 %), not rounding to a whole rice cake or egg.
    const want = swapGrams(book, item, f.id);
    const fit = want > 0 ? Math.max(0, Math.abs(roundGrams(want, f.approved!) - want) / want - 0.25) : 0;
    const score = kcalGap + protGap + otherKind + fit - shared * 0.5 - (rules.goTo.has(f.id) ? 0.3 : 0);
    ranked.push({ id: f.id, score });
  }
  return ranked.sort((a, b) => a.score - b.score).map((r) => r.id);
}

const cloneDay = (d: PlanDay): PlanDay => ({
  ...d,
  tip: d.tip ? { ...d.tip } : d.tip,
  meals: d.meals.map((m) => ({ ...m, name: { ...m.name }, items: m.items.map((it) => ({ ...it })) })),
});

/**
 * Every disliked food (and, for a vegetarian, every meat and fish) replaced by its best stand-in, the same one all
 * week. No scaling; `buildRulesPlan` tries other stand-ins on days this one can't fit.
 */
export function swapDislikesByRules(input: { book: FoodBook; days: PlanDay[] } & SwapRules): { days: PlanDay[]; notes: string[] } {
  const { book } = input;
  const notes = new Set<string>();
  const days = input.days.map(cloneDay);
  for (const d of days) {
    for (const m of d.meals) {
      m.items.forEach((it, index) => {
        if (!swapNeed(book, it, input)) return;
        const best = rankSubstitutes(book, it, input)[0];
        if (!best) return;
        notes.add(`${foodName(book, it.food_id)} → ${foodName(book, best)}`);
        swapInMeal(book, m, index, best);
      });
    }
  }
  return { days, notes: [...notes] };
}

// ---------- fitting a week to the targets (owner, 2026-12-09) ----------

/** A day can be repeated in place of one that can't be fitted only when at least this many days pass. */
const MIN_PASSING_DAYS = 4;
/** Stand-ins tried per swapped item, per day. */
const STAND_INS_PER_ITEM = 3;
/** Swap combinations tried per day, in order of the stand-ins' rank. */
const MAX_COMBOS = 60;

interface DayFit {
  /** The day before scaling (with an added snack, if one was needed). */
  source: PlanDay;
  /** Scaled to the targets. */
  day: PlanDay;
  errors: string[];
  /** 0 when the day passes; otherwise how far off it is (to keep the least bad one). */
  badness: number;
}

function judgeDay(
  book: FoodBook,
  source: PlanDay,
  targets: PlanTargets,
  category: PlanCategory,
  diet: Diet,
  disliked: ReadonlySet<string>,
): DayFit {
  const day = scaleDay(book, source, targets, category);
  const errors = [...checkDay({ book, day, targets, category, diet }).errors, ...dislikeErrors(book, [day], disliked)];
  if (!errors.length) return { source, day, errors, badness: 0 };
  const t = dayTotals(book, day);
  const T = Math.max(targets.kcal, targets.floor_kcal);
  const fat = t.kcal > 0 ? (t.fat * 9) / t.kcal : 0;
  const badness =
    1 +
    Math.abs(t.kcal - T) / T +
    Math.max(0, FAT_SHARE.min - fat, fat - FAT_SHARE.max) +
    Math.max(0, (targets.protein_g * 0.95 - t.protein) / Math.max(targets.protein_g, 1));
  return { source, day, errors, badness };
}

/** Snacks a short day may borrow: every snack of the week, once each (by dish). */
function snackPool(days: PlanDay[]): { from: number; meal: PlanMeal }[] {
  const seen = new Set<string>();
  const pool: { from: number; meal: PlanMeal }[] = [];
  for (const d of days) {
    for (const m of d.meals) {
      if (m.meal !== 'snack' || m.added || !m.items.length) continue;
      const key = m.ref ?? m.name.en;
      if (seen.has(key)) continue;
      seen.add(key);
      pool.push({ from: d.day, meal: m });
    }
  }
  return pool;
}

/**
 * Scales one day; a day still short of its kcal with one snack or none gets another day's snack as a second one
 * (categories.md, step 7), the next day's first.
 */
function fitDay(
  book: FoodBook,
  source: PlanDay,
  ctx: { targets: PlanTargets; category: PlanCategory; diet: Diet; disliked: ReadonlySet<string> },
  pool: { from: number; meal: PlanMeal }[],
): DayFit {
  const { targets, category, diet, disliked } = ctx;
  let best = judgeDay(book, source, targets, category, diet, disliked);
  const T = Math.max(targets.kcal, targets.floor_kcal);
  const snacks = source.meals.filter((m) => m.meal === 'snack');
  if (!best.errors.length || snacks.length > 1 || dayTotals(book, best.day).kcal >= T) return best;
  const own = new Set(snacks.map((m) => m.ref ?? m.name.en));
  const order = [...pool].sort((a, b) => ((a.from - source.day + 7) % 7) - ((b.from - source.day + 7) % 7));
  for (const p of order) {
    if (p.from === source.day || own.has(p.meal.ref ?? p.meal.name.en)) continue;
    const extra: PlanMeal = { ...p.meal, name: { ...p.meal.name }, items: p.meal.items.map((it) => ({ ...it })), added: true };
    const fit = judgeDay(book, { ...source, meals: [...source.meals, extra] }, targets, category, diet, disliked);
    if (fit.badness < best.badness) best = fit;
    if (!fit.errors.length) break;
  }
  return best;
}

export interface FittedPlan {
  ok: boolean;
  /** The week scaled to the targets; days that couldn't be fitted repeat a passing day (`repeat_of`). */
  days: PlanDay[];
  /**
   * Each day before scaling, its own meals (never a repeat), for later rescales. Without the gap foods: a rescale
   * closes the gaps again for its own targets (closeGaps), so nuts that fit 1,800 kcal don't stay on at 1,500.
   */
  sourceDays: PlanDay[];
  validation: PlanValidation;
}

/** The food groups a repeated day should keep (vegetables are in every day). */
const KEEP_GROUPS: FoodGroupKey[] = ['oily_fish', 'legumes', 'nuts', 'whole_grains', 'fruit', 'dairy'];

/** How many of a day's meals hold each of KEEP_GROUPS. */
function groupMeals(book: FoodBook, day: PlanDay): number[] {
  return KEEP_GROUPS.map((g) => day.meals.filter((m) => m.items.some((it) => inFoodGroup(book, it, g))).length);
}

/**
 * Which passing day each day that can't be fitted repeats (an index into `passing`, per such day in order). No day
 * is repeated twice while another is free; among those picks, the one that keeps the most of the coach's week, each
 * group weighed by the share of its meals that go missing (losing one of two legume meals costs more than one of
 * three nut snacks); then the earliest passing days, in order.
 */
function pickRepeats(book: FoodBook, fits: DayFit[], passing: DayFit[]): number[] {
  const failing = fits.filter((f) => f.errors.length).length;
  const distinct = failing <= passing.length;
  const want = KEEP_GROUPS.map(() => 0);
  for (const f of fits) groupMeals(book, f.source).forEach((n, g) => (want[g] += n));
  const each = passing.map((p) => groupMeals(book, p.day));
  const kept = KEEP_GROUPS.map((_, g) => each.reduce((sum, c) => sum + c[g], 0));
  // Picks are tried earliest days first and only a smaller loss replaces the best, so ties keep the earliest.
  const best = { pick: [] as number[], loss: Infinity };
  const pick: number[] = [];
  const walk = (counts: number[]) => {
    if (pick.length === failing) {
      const loss = counts.reduce((sum, n, g) => sum + (want[g] > 0 ? Math.max(0, want[g] - n) / want[g] : 0), 0);
      if (loss < best.loss - 1e-9) Object.assign(best, { pick: [...pick], loss });
      return;
    }
    for (let j = 0; j < passing.length; j++) {
      if (distinct && pick.includes(j)) continue;
      pick.push(j);
      walk(counts.map((n, g) => n + each[j][g]));
      pick.pop();
    }
  };
  walk(kept);
  return best.pick;
}

/** Repeats passing days in place of the ones that can't be fitted, when at least MIN_PASSING_DAYS pass. */
function finishWeek(
  book: FoodBook,
  fits: DayFit[],
  ctx: { targets: PlanTargets; category: PlanCategory; diet: Diet; disliked: ReadonlySet<string> },
): FittedPlan {
  const days = fits.map((f) => f.day);
  const passing = fits.filter((f) => !f.errors.length);
  if (passing.length >= MIN_PASSING_DAYS && passing.length < fits.length) {
    const picks = pickRepeats(book, fits, passing);
    let next = 0;
    fits.forEach((f, i) => {
      if (!f.errors.length) return;
      const from = passing[picks[next++] ?? 0].day;
      days[i] = { ...cloneDay(from), day: f.source.day, tip: f.source.tip ?? null, repeat_of: from.day };
    });
  }
  const { targets, category, diet, disliked } = ctx;
  const checked = validatePlan({ book, days, targets, category, diet });
  const errors = [...dislikeErrors(book, days, disliked), ...checked.errors];
  const validation = { ...checked, ok: errors.length === 0, errors };
  return { ok: validation.ok, days, sourceDays: fits.map((f) => f.source), validation };
}

/**
 * Fits a week whose foods are already chosen (the agent's swaps, or a stored plan's source week for a rescale):
 * scales every day, adds a second snack where a day falls short, repeats passing days in place of the rest, and
 * closes the quiz's gaps the week still has (closeGaps).
 */
export function fitPlan(input: {
  book: FoodBook;
  days: PlanDay[];
  targets: PlanTargets;
  category: PlanCategory;
  diet: Diet;
  disliked?: ReadonlySet<string>;
  goTo?: ReadonlySet<string>;
  /** The food groups the person eats rarely (quizGaps). */
  gaps?: readonly FoodGroupKey[];
}): FittedPlan {
  const { book, days, targets, category, diet } = input;
  const disliked = input.disliked ?? new Set<string>();
  const ctx = { targets, category, diet, disliked };
  const pool = snackPool(days);
  const fits = days.map((d) => fitDay(book, cloneDay(d), ctx, pool));
  return closeGaps(book, fits, ctx, { disliked, goTo: input.goTo ?? new Set<string>(), diet, category }, input.gaps ?? []);
}

/**
 * The plan without AI (owner, 2026-12-09): the baseline with every disliked food (and, for a vegetarian, every meat
 * and fish) replaced by rules. Each day tries the best stand-ins first and, if the day can't be fitted to the
 * targets, up to the next two per item; then a second snack, a repeated day and the quiz's gaps (see fitPlan).
 */
export function buildRulesPlan(
  input: { book: FoodBook; days: PlanDay[]; targets: PlanTargets; gaps?: readonly FoodGroupKey[] } & SwapRules,
): FittedPlan & {
  notes: string[];
} {
  const { book, targets, category, diet } = input;
  const ctx = { targets, category, diet, disliked: input.disliked };
  const pool = snackPool(swapDislikesByRules(input).days);
  const ranked = new Map<string, string[]>();
  const standIns = (it: PlanItem) => {
    const key = `${it.food_id}:${it.role}`;
    if (!ranked.has(key)) ranked.set(key, rankSubstitutes(book, it, input).slice(0, STAND_INS_PER_ITEM));
    return ranked.get(key)!;
  };

  const fits = input.days.map((d) => {
    const slots: { m: number; i: number; options: string[] }[] = [];
    d.meals.forEach((m, mi) =>
      m.items.forEach((it, ii) => {
        if (swapNeed(book, it, input)) slots.push({ m: mi, i: ii, options: standIns(it) });
      }),
    );
    // Combinations of stand-in ranks, best first (all first choices, then one second choice, …).
    let combos: number[][] = [[]];
    for (const s of slots) {
      const next: number[][] = [];
      for (const c of combos) for (let r = 0; r < Math.max(1, s.options.length); r++) next.push([...c, r]);
      const sum = (c: number[]) => c.reduce((a, b) => a + b, 0);
      combos = next.sort((a, b) => sum(a) - sum(b)).slice(0, MAX_COMBOS);
    }
    let best: DayFit | null = null;
    for (const combo of combos) {
      const source = cloneDay(d);
      slots.forEach((s, si) => {
        const id = s.options[combo[si]];
        if (id) swapInMeal(book, source.meals[s.m], s.i, id);
      });
      const fit = judgeDay(book, source, targets, category, diet, input.disliked);
      if (!best || fit.badness < best.badness) best = fit;
      if (!fit.errors.length) break;
    }
    return best!.errors.length ? fitDay(book, best!.source, ctx, pool) : best!;
  });

  const week = closeGaps(book, fits, ctx, input, input.gaps ?? []);
  return { ...week, notes: swapNotes(book, input.days, week.sourceDays, input) };
}

// ---------- the quiz's gaps (owner, 2026-12-20: rules plans add foods for a gap the week doesn't cover) ----------

/**
 * How much of a group a week needs for someone who eats it rarely: the agent's rule 4 (meal-plan/prompt.ts) in
 * numbers. Oily fish and legumes at least twice, nuts "a few times" (3 meals), whole grains "on most days" (4 days).
 * Vegetables, fruit and dairy get no move: rule 4 keeps them as the baseline has them (W1: vegetables and dairy
 * every day, fruit on 4 days).
 */
export const GAP_GOALS: Partial<Record<FoodGroupKey, { n: number; per: 'meals' | 'days' }>> = {
  oily_fish: { n: 2, per: 'meals' },
  legumes: { n: 2, per: 'meals' },
  whole_grains: { n: 4, per: 'days' },
  nuts: { n: 3, per: 'meals' },
};

/** Grams of nuts put on a meal that had none, before scaling (W1 uses 15–20 g). */
const GAP_NUTS_G = 15;

const foodTags = (book: FoodBook, id: string): string[] => book.get(id)?.approved?.tags ?? [];

/** An oat bowl or skyr with fruit: fruit, no vegetables, and dairy as its only protein. Nuts belong there. */
function isSweetMeal(book: FoodBook, meal: PlanMeal): boolean {
  return (
    meal.items.some((it) => it.role === 'fruit') &&
    meal.items.every((it) => it.role !== 'veg' && (it.role !== 'protein' || foodTags(book, it.food_id).includes('dairy')))
  );
}

/** A salad (by its name: "Big chicken salad", "Oven salmon with beet salad"): nuts go on it, or in place of its cheese. */
const isSalad = (meal: PlanMeal) => /\bsalad\b/i.test(meal.name.en);

/** Items a gap food may replace where the dish still works (rule 4: "in place of another carb", "another fat"). */
function gapReplaceable(book: FoodBook, meal: PlanMeal, item: PlanItem, group: FoodGroupKey): boolean {
  const tags = foodTags(book, item.food_id);
  const main = meal.meal === 'lunch' || meal.meal === 'dinner';
  switch (group) {
    case 'oily_fish': // a lean fillet: hake, cod, sea bream
      return main && item.role === 'protein' && tags.includes('lean_fish');
    case 'legumes':
    case 'whole_grains': // a refined cooked side: rice, potatoes
      return main && item.role === 'carb' && tags.includes('cooked') && !tags.includes('legume') && !tags.includes('whole_grain');
    case 'nuts': // dark chocolate on skyr with fruit, the cheese on a salad; never the cooking fat
      if (item.role !== 'fat' || tags.includes('nuts') || tags.includes('cooking_fat')) return false;
      return isSalad(meal) || (isSweetMeal(book, meal) && !tags.includes('dairy'));
    default:
      return false;
  }
}

/** The nut a gap move uses: a go-to one, else the one the week has most of (one more thing to shop for, not two). */
function nutToAdd(book: FoodBook, rules: SwapRules, week: PlanDay[]): string | null {
  const grams = new Map<string, number>();
  for (const d of week) for (const m of d.meals) for (const it of m.items) grams.set(it.food_id, (grams.get(it.food_id) ?? 0) + it.grams);
  let best: { f: FoodFacts; score: number } | null = null;
  for (const f of book.values()) {
    if (rules.disliked.has(f.id) || !canUse(f, 'fat', rules.diet, rules.category) || !f.approved!.tags.includes('nuts')) continue;
    const score = (rules.goTo.has(f.id) ? 1e6 : 0) + (grams.get(f.id) ?? 0);
    // Ties by name, so the pick doesn't depend on the order the foods were loaded in.
    if (!best || score > best.score || (score === best.score && f.approved!.nameEn < best.f.approved!.nameEn)) best = { f, score };
  }
  return best?.f.id ?? null;
}

/** "Oat bowl with blueberries and kiwi" + almonds → "Oat bowl with blueberries, kiwi and almonds". */
function dishWith(name: string, word: string): string {
  if (new RegExp(`\\b${escapeRe(word)}\\b`, 'i').test(name)) return name;
  const w = name.indexOf(' with ');
  if (w < 0) return `${name} with ${word}`;
  const and = name.lastIndexOf(' and ');
  return and > w ? `${name.slice(0, and)}, ${name.slice(and + 5)} and ${word}` : `${name} and ${word}`;
}

interface GapMove {
  /** Index into the week's fits. */
  day: number;
  meal: number;
  /** The item to replace; null puts the food on the meal as one more item. */
  item: number | null;
  food: string;
}

/** A meal's identity across scaling (scaleDay copies meals and may drop snacks). */
const mealId = (m: PlanMeal) => `${m.meal}|${m.ref ?? m.name.en}|${m.added ? 1 : 0}`;

/**
 * Moves that could put a group into the week, best first: on days without it, then on the rest. Nuts go on a sweet
 * meal (in place of its dark chocolate, else added), then on a salad (added, else in place of its cheese: rule 4
 * keeps dairy where it can); the other groups swap like for like. Only days that pass on their own (a day that can't
 * be fitted shows another day's meals) and meals the scaled day still has (not a dropped snack) are tried.
 */
function gapMoves(book: FoodBook, fits: DayFit[], group: FoodGroupKey, rules: SwapRules, week: PlanDay[]): GapMove[] {
  const ranked: { move: GapMove; rank: number }[] = [];
  const nut = group === 'nuts' ? nutToAdd(book, rules, week) : null;
  fits.forEach((fit, day) => {
    if (fit.errors.length) return;
    const shown = new Set(fit.day.meals.map(mealId));
    const later = fit.day.meals.some((m) => m.items.some((it) => inFoodGroup(book, it, group))) ? 4 : 0;
    fit.source.meals.forEach((m, meal) => {
      if (!shown.has(mealId(m)) || m.items.some((it) => inFoodGroup(book, it, group))) return;
      if (group === 'nuts') {
        const sweet = isSweetMeal(book, m);
        if (!nut || (!sweet && !isSalad(m))) return;
        m.items.forEach((it, item) => {
          if (gapReplaceable(book, m, it, group)) ranked.push({ move: { day, meal, item, food: nut }, rank: later + (sweet ? 0 : 3) });
        });
        ranked.push({ move: { day, meal, item: null, food: nut }, rank: later + (sweet ? 1 : 2) });
        return;
      }
      m.items.forEach((it, item) => {
        if (!gapReplaceable(book, m, it, group)) return;
        const foods = rankSubstitutes(book, it, rules).filter((id) => inFoodGroup(book, { food_id: id, role: it.role }, group));
        for (const food of foods.slice(0, 2)) ranked.push({ move: { day, meal, item, food }, rank: later });
      });
    });
  });
  // A stable sort keeps day, meal and stand-in order within a rank.
  return ranked.sort((a, b) => a.rank - b.rank).map((r) => r.move);
}

/** The day's source with one gap move made, the new food marked with its gap. */
function withGapMove(book: FoodBook, source: PlanDay, move: GapMove, group: FoodGroupKey): PlanDay {
  const day = cloneDay(source);
  const meal = day.meals[move.meal];
  if (move.item == null) {
    const f = book.get(move.food)!;
    const item: PlanItem = { food_id: move.food, grams: GAP_NUTS_G, role: f.approved?.role ?? 'fat', label: null, reason: null, gap: group };
    meal.items.push({ ...item, grams: roundGrams(GAP_NUTS_G, boundsFor(book, item)) });
    meal.name = { en: dishWith(meal.name.en, dishWord(f).toLowerCase()), bg: null };
    meal.display = null;
  } else {
    swapInMeal(book, meal, move.item, move.food);
    meal.items[move.item].gap = group;
  }
  return day;
}

/** A group's count toward its goal: meals, or days for whole grains. */
function gapCount(book: FoodBook, days: PlanDay[], group: FoodGroupKey): number {
  const w = foodGroupWeek(book, days, group);
  return GAP_GOALS[group]?.per === 'days' ? w.days : w.meals;
}

/**
 * Finishes the week (finishWeek), then closes the quiz's gaps it still has (rule 4, by rules): for each group the
 * person eats rarely and the shown week has less of than GAP_GOALS, one move at a time (gapMoves) until the goal is
 * met or no move is left. A move is kept only if its day still passes, the week stays valid, the group's count rises
 * and no quiz group loses a meal (adding nuts mustn't push out the fruit snack). A week that already covers a gap,
 * or can't be fitted at all, is left as it is. The source days it returns are the ones it was given (FittedPlan).
 */
function closeGaps(
  book: FoodBook,
  fits: DayFit[],
  ctx: { targets: PlanTargets; category: PlanCategory; diet: Diet; disliked: ReadonlySet<string> },
  rules: SwapRules,
  gaps: readonly FoodGroupKey[],
): FittedPlan {
  let week = finishWeek(book, fits, ctx);
  const groups = QUIZ_FOOD_GROUPS.map((g) => g.key).filter((g) => GAP_GOALS[g] && gaps.includes(g));
  if (!week.ok || !groups.length) return week;
  const groupMealCounts = (days: PlanDay[]) => QUIZ_FOOD_GROUPS.map((g) => foodGroupWeek(book, days, g.key).meals);
  let current = fits;
  for (const group of groups) {
    while (gapCount(book, week.days, group) < GAP_GOALS[group]!.n) {
      let moved = false;
      for (const move of gapMoves(book, current, group, rules, week.days)) {
        const fit = judgeDay(book, withGapMove(book, current[move.day].source, move, group), ctx.targets, ctx.category, ctx.diet, ctx.disliked);
        if (fit.errors.length) continue;
        const next = current.map((f, i) => (i === move.day ? fit : f));
        const nextWeek = finishWeek(book, next, ctx);
        if (!nextWeek.ok || gapCount(book, nextWeek.days, group) <= gapCount(book, week.days, group)) continue;
        const before = groupMealCounts(week.days);
        if (groupMealCounts(nextWeek.days).some((n, g) => n < before[g])) continue;
        current = next;
        week = nextWeek;
        moved = true;
        break;
      }
      if (!moved) break;
    }
  }
  return { ...week, sourceDays: fits.map((f) => f.source) };
}

/** The words for a group in "since you rarely eat …". */
const GAP_WORDS: Partial<Record<FoodGroupKey, string>> = {
  oily_fish: 'oily fish',
  legumes: 'beans, lentils or chickpeas',
  whole_grains: 'whole grains',
  nuts: 'nuts and seeds',
};

/** "day 2", "days 2 and 7", "days 1, 3 and 5". */
function dayList(days: number[]): string {
  return days.length === 1 ? `day ${days[0]}` : `days ${days.slice(0, -1).join(', ')} and ${days[days.length - 1]}`;
}

/**
 * Lines for "What we changed" about the foods put in for the quiz's gaps (closeGaps), one per group: "Almonds on days
 * 2 and 7, since you rarely eat nuts and seeds." Read from the plan as shown, so a repeated day counts too.
 */
export function gapNotes(book: FoodBook, days: PlanDay[]): string[] {
  const groups = new Map<FoodGroupKey, Map<string, Set<number>>>();
  for (const d of days) {
    for (const m of d.meals) {
      for (const it of m.items) {
        if (!it.gap) continue;
        const f = book.get(it.food_id);
        const name = f ? (f.approved?.quizEn ?? dishWord(f)) : foodName(book, it.food_id);
        if (!groups.has(it.gap)) groups.set(it.gap, new Map());
        const foods = groups.get(it.gap)!;
        if (!foods.has(name)) foods.set(name, new Set());
        foods.get(name)!.add(d.day);
      }
    }
  }
  const notes: string[] = [];
  for (const { key } of QUIZ_FOOD_GROUPS) {
    const foods = groups.get(key);
    if (!foods) continue;
    const parts = [...foods].map(([name, ds], i) => {
      const shown = i ? name.charAt(0).toLowerCase() + name.slice(1) : name;
      return `${shown} on ${dayList([...ds].sort((a, b) => a - b))}`;
    });
    notes.push(`${parts.join(' and ')}, since you rarely eat ${GAP_WORDS[key] ?? key.replace('_', ' ')}.`);
  }
  return notes;
}

/** "Replaced foods you don't eat: Egg → Firm tofu; …" and the vegetarian swaps, from the baseline and the result. */
function swapNotes(book: FoodBook, before: PlanDay[], after: PlanDay[], rules: SwapRules): string[] {
  const swaps: Record<'dislike' | 'diet', Map<string, Set<string>>> = { dislike: new Map(), diet: new Map() };
  before.forEach((d, di) =>
    d.meals.forEach((m, mi) =>
      m.items.forEach((it, ii) => {
        const need = swapNeed(book, it, rules);
        const to = after[di]?.meals[mi]?.items[ii];
        if (!need || !to || to.food_id === it.food_id) return;
        const from = foodName(book, it.food_id);
        if (!swaps[need].has(from)) swaps[need].set(from, new Set());
        swaps[need].get(from)!.add(foodName(book, to.food_id));
      }),
    ),
  );
  const line = (m: Map<string, Set<string>>) => [...m].map(([from, to]) => `${from} → ${[...to].join(' or ')}`).join('; ');
  const notes: string[] = [];
  if (swaps.dislike.size) notes.push(`Replaced foods you don't eat: ${line(swaps.dislike)}.`);
  if (swaps.diet.size) notes.push(`Vegetarian swaps for meat and fish: ${line(swaps.diet)}.`);
  return notes;
}

/** Lines for "What we changed" about how the week was fitted: second snacks and repeated days. */
export function fitNotes(days: PlanDay[]): string[] {
  const notes: string[] = [];
  const added = days.filter((d) => d.meals.some((m) => m.added)).map((d) => d.day);
  if (added.length) {
    notes.push(`A second snack on ${dayList(added)}, so ${added.length > 1 ? 'those days reach' : 'that day reaches'} your calories.`);
  }
  const repeats = days.filter((d) => d.repeat_of);
  if (repeats.length) {
    const what = repeats.map((d) => `day ${d.day} repeats day ${d.repeat_of}`).join(', ');
    notes.push(`${what.charAt(0).toUpperCase()}${what.slice(1)}, since the coach's meals for ${repeats.length > 1 ? 'those days' : 'that day'} couldn't be fitted to your targets.`);
  }
  return notes;
}

/** Errors for disliked foods still in the plan (validatePlan checks the diet). */
export function dislikeErrors(book: FoodBook, days: PlanDay[], disliked: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const d of days) {
    for (const m of d.meals) {
      for (const it of m.items) {
        if (disliked.has(it.food_id)) out.push(`Day ${d.day} ${m.meal}: ${foodName(book, it.food_id)} is a disliked food.`);
      }
    }
  }
  return out;
}
