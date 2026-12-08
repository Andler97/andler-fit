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
}
export interface PlanMeal {
  meal: MealKey;
  ref?: string;
  name: Localized;
  display?: { bg?: string[] } | null;
  items: PlanItem[];
}
export interface PlanDay {
  day: number;
  tip?: Localized | null;
  meals: PlanMeal[];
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

/** Fat share of kcal a scaled day aims for; validation allows 20–35 %. */
function fatBand(category: PlanCategory): { lo: number; hi: number } {
  return { lo: 0.22, hi: category === 'dirty_bulk' ? 0.33 : 0.3 };
}

/** How far over the protein target scaling may leave a day (a plan may go over it; method.md §1). */
const PROTEIN_CAP = 1.2;
/** Treats stay under this share of a dirty-bulk day (validation allows 20 %). */
const TREAT_SHARE = 0.18;

type Group = 'protein' | 'carb' | 'fat' | 'treat';
const groupOf = (role: FoodRole): Group | null =>
  role === 'protein' ? 'protein' : role === 'carb' || role === 'fruit' ? 'carb' : role === 'fat' ? 'fat' : role === 'treat' ? 'treat' : null;

/**
 * Scales one day to the targets: vegetables fixed; protein items until protein meets the target (up to 120 % of
 * it); fat items to keep fat near its share; carb and fruit items absorb the remaining kcal. Then rounds to
 * kitchen units inside each food's bounds and nudges items a step at a time to land close to the kcal target.
 * A day still over target with every item at its minimum drops its snack (categories.md, step 7).
 */
export function scaleDay(book: FoodBook, day: PlanDay, targets: PlanTargets, category: PlanCategory): PlanDay {
  const T = Math.max(targets.kcal, targets.floor_kcal);
  const scaled = scaleItems(book, day, targets, category);
  const kcal = dayTotals(book, scaled).kcal;
  if (kcal > T * 1.05 && day.meals.some((m) => m.meal === 'snack')) {
    const lighter = scaleItems(book, { ...day, meals: day.meals.filter((m) => m.meal !== 'snack') }, targets, category);
    const t = dayTotals(book, lighter);
    if (Math.abs(t.kcal - T) < Math.abs(kcal - T) && t.protein >= targets.protein_g * 0.95 && t.kcal >= targets.floor_kcal) {
      return lighter;
    }
  }
  return scaled;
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
 * with protein between the target and 120 % of it, fat in its band and treats under their share.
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
      0.5 * Math.max(0, (t.protein - P * PROTEIN_CAP) / P) +
      2 * Math.max(0, band.lo - 0.02 - fatShare, fatShare - (band.hi + 0.02))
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
      fatShare >= band.lo - 0.02 &&
      fatShare <= band.hi + 0.02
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
  const T = Math.max(targets.kcal, targets.floor_kcal);
  const dirty = category === 'dirty_bulk';

  if (days.length !== 7) errors.push(`The plan has ${days.length} days, not 7.`);
  days.forEach((d, i) => {
    if (d.day !== i + 1) errors.push(`Day ${i + 1} is numbered ${d.day}.`);
  });

  for (const d of days) {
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
    checks.push({
      day: d.day,
      kcal: Math.round(t.kcal),
      protein: Math.round(t.protein),
      carbs: Math.round(t.carbs),
      fat: Math.round(t.fat),
      fatPct: Math.round(fatPct * 100),
    });
    if (Math.abs(t.kcal - T) > T * 0.05) errors.push(`${at}: ${Math.round(t.kcal)} kcal is more than 5 % from ${T}.`);
    if (t.kcal < targets.floor_kcal) errors.push(`${at}: ${Math.round(t.kcal)} kcal is under the ${targets.floor_kcal} kcal floor.`);
    if (t.protein < targets.protein_g * 0.95) {
      errors.push(`${at}: protein ${Math.round(t.protein)} g is under 95 % of ${targets.protein_g} g.`);
    }
    if (fatPct < 0.2 || fatPct > 0.35) errors.push(`${at}: fat is ${Math.round(fatPct * 100)} % of kcal (allowed 20–35 %).`);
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
  }
  return { ok: errors.length === 0, errors, warnings, days: checks };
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
  const from = book.get(item.food_id);
  const to = book.get(foodId);
  let grams = item.grams;
  if (from && to && item.role !== 'veg') {
    if (item.role === 'protein' && from.protein > 3 && to.protein > 3) grams = (item.grams * from.protein) / to.protein;
    else if (from.kcal > 0 && to.kcal > 0) grams = (item.grams * from.kcal) / to.kcal;
  }
  const next: PlanItem = { food_id: foodId, grams, role: item.role, label: null, reason: reason ?? null };
  return { ...next, grams: roundGrams(grams, boundsFor(book, next)) };
}

/** A food's name for dish names: the approved English name without its "(…)" qualifier. */
const dishWord = (f: FoodFacts): string => (f.approved?.nameEn ?? f.name).replace(/\s*\([^)]*\)/g, '').trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The dish name after a swap: the old food's name in it becomes the new food's ("Oven salmon with beet salad" →
 * "Oven mackerel with beet salad", "Chicken chili…" → "Trout chili…"). Unchanged when the name doesn't mention
 * the old food.
 */
export function renameDish(name: string, from: FoodFacts, to: FoodFacts): string {
  const old = dishWord(from);
  const next = dishWord(to);
  if (!old || !next) return name;
  // "Chicken breast" is "chicken" in most dish names.
  const words = /\s(breast|fillet|mince)$/i.test(old) ? [old, old.split(/\s+/)[0]] : [old];
  for (const w of words) {
    const m = new RegExp(`\\b${escapeRe(w)}(e?s)?\\b`, 'i').exec(name);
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

/**
 * The fallback when the agent can't produce a valid plan (no AI): every disliked food is replaced by the closest
 * approved food of the same role, preferring the user's go-to foods and foods sharing a tag (fish for fish).
 */
export function swapDislikesByRules(input: {
  book: FoodBook;
  days: PlanDay[];
  disliked: ReadonlySet<string>;
  goTo: ReadonlySet<string>;
  diet: Diet;
  category: PlanCategory;
}): { days: PlanDay[]; notes: string[] } {
  const { book, disliked, goTo, diet, category } = input;
  const notes = new Set<string>();
  const foods = [...book.values()];
  const days: PlanDay[] = input.days.map((d) => ({
    ...d,
    meals: d.meals.map((m) => ({ ...m, name: { ...m.name }, items: [...m.items] })),
  }));
  for (const d of days) {
    for (const m of d.meals) {
      m.items.forEach((it, index) => {
        const from = book.get(it.food_id);
        const vegOut = diet === 'vegetarian' && from?.approved && !from.approved.vegetarian;
        if (!from || (!disliked.has(it.food_id) && !vegOut)) return;
        const tags = from.approved?.tags ?? [];
        let best: { f: FoodFacts; score: number } | null = null;
        for (const f of foods) {
          if (f.id === it.food_id || disliked.has(f.id) || !canUse(f, it.role, diet, category)) continue;
          const shared = f.approved!.tags.filter((t) => tags.includes(t)).length;
          const kcalGap = Math.abs(f.kcal - from.kcal) / Math.max(from.kcal, 1);
          const protGap = it.role === 'protein' ? Math.abs(f.protein - from.protein) / Math.max(from.protein, 1) : 0;
          // Eggs and dairy stay eggs or dairy, meat and fish stay meat or fish (no trout at breakfast).
          const otherKind = from.approved && f.approved!.vegetarian !== from.approved.vegetarian ? 1 : 0;
          const score = kcalGap + protGap + otherKind - shared * 0.5 - (goTo.has(f.id) ? 0.3 : 0);
          if (!best || score < best.score) best = { f, score };
        }
        if (!best) return;
        notes.add(`${foodName(book, it.food_id)} → ${foodName(book, best.f.id)}`);
        swapInMeal(book, m, index, best.f.id);
      });
    }
  }
  return { days, notes: [...notes] };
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
