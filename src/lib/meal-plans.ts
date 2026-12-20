// Meal plans (owner, 2026-12-07/08): data access for the Meal plans tab and the quiz. Plans are written only by
// the `meal-plan` edge function (service role); the app reads its own rows and calls the function.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { addDays, fromISODate, todayLocalISO } from '@/lib/dates';
import { fmtNum, foodFromRow, GRAMS, logEntryRow } from '@/lib/food';
import {
  buildFoodBook,
  buildRulesPlan,
  canUse,
  DIETS,
  foodName,
  goalCategory,
  pickBaseline,
  type Diet,
  type FoodBook,
  type FoodFacts,
  type FoodRole,
  type PlanCategory,
  type PlanDay,
  type PlanItem,
  type PlanMeal,
  type PlanTargets,
  type QuizAnswers,
  type ShoppingGroup,
} from '@/lib/meal-plan-core';
import type { FoodRow, Goal, MealPlanFoodRow, MealPlanQuizRow, Sex, UserMealPlanRow } from '@/types/db';

/** Shown before the first plan and from the plan screen (owner-approved, 2026-12-08). */
export const DISCLAIMER =
  "These meal plans are general guidance for healthy adults, not medical advice. If you're under 18, pregnant or breastfeeding, have or have had an eating disorder, or follow a diet for a medical condition, talk to your doctor before using them.";

// ---------- loading ----------

export interface MealPlanData {
  goal: Goal | null;
  category: PlanCategory | null;
  /** The active goal's targets, rounded the way the function rounds them. */
  targets: PlanTargets | null;
  quiz: MealPlanQuizRow | null;
  plan: UserMealPlanRow | null;
  /** Approved baselines, newest version first (clients only see approved ones). */
  baselines: { category: PlanCategory; diet: Diet }[];
  /**
   * Per diet, the week a plan for the goal's category starts from: its own baseline or its stand-in (pickBaseline:
   * W1 for maintenance and the lean bulk, the omnivore week for vegetarians). Missing: "coming soon".
   */
  baselineDays: Partial<Record<Diet, PlanDay[]>>;
}

export async function loadMealPlanData(uid: string): Promise<MealPlanData> {
  const [goalRes, profileRes, quizRes, planRes, baseRes] = await Promise.all([
    supabase.from('goals').select('*').eq('user_id', uid).eq('is_active', true).maybeSingle(),
    supabase.from('profiles').select('sex').eq('id', uid).maybeSingle(),
    supabase.from('meal_plan_quiz').select('*').eq('user_id', uid).maybeSingle(),
    supabase.from('user_meal_plans').select('*').eq('user_id', uid).eq('is_active', true).maybeSingle(),
    supabase.from('meal_plan_baselines').select('category, diet, days').order('version', { ascending: false }),
  ]);
  for (const r of [goalRes, profileRes, quizRes, planRes, baseRes]) if (r.error) throw r.error;
  const goal = (goalRes.data as Goal | null) ?? null;
  const sex = (profileRes.data as { sex: Sex | null } | null)?.sex ?? null;
  const category = goal ? goalCategory(goal) : null;
  const rows = (baseRes.data ?? []) as { category: PlanCategory; diet: Diet; days: PlanDay[] }[];

  const baselineDays: Partial<Record<Diet, PlanDay[]>> = {};
  if (category) {
    for (const diet of DIETS) {
      const days = pickBaseline(rows, category, diet)?.days;
      if (days) baselineDays[diet] = days;
    }
  }
  const baselines = rows.map(({ category: c, diet }) => ({ category: c, diet }));
  return {
    goal,
    category,
    targets: goal ? targetsFor(goal, sex) : null,
    quiz: (quizRes.data as MealPlanQuizRow | null) ?? null,
    plan: (planRes.data as UserMealPlanRow | null) ?? null,
    baselines,
    baselineDays,
  };
}

/**
 * Whether the baseline week (a vegetarian's with meat and fish swapped) can be fitted to these targets within the
 * owner's rules: the same check the function runs before calling the AI. Out of reach: a protein target too big
 * for the kcal (a heavy user at the kcal floor), or kcal beyond what W1 stretches to.
 */
export function baselineFits(
  book: FoodBook,
  days: PlanDay[],
  targets: PlanTargets,
  category: PlanCategory,
  diet: Diet,
): boolean {
  return buildRulesPlan({ book, days, targets, disliked: new Set(), goTo: new Set(), diet, category }).ok;
}

/**
 * "Coming soon" for targets the plan can't be fitted to. Not always "too high": a heavy user's protein target at
 * the kcal floor can be out of reach too, so the message names both numbers.
 */
export function targetsOutOfReach(categoryLabel: string, kcal: number, proteinG?: number | null): string {
  const what = proteinG ? `${kcal} kcal and ${proteinG} g protein a day` : `${kcal} kcal a day`;
  return `We can't fit the ${categoryLabel.toLowerCase()} plan to your targets (${what}) yet. Plans for more targets are coming soon.`;
}

/** Same numbers the function scales to (meal-plan/index.ts, loadContext). */
export function targetsFor(goal: Goal, sex: Sex | null): PlanTargets | null {
  if (goal.daily_calorie_target == null) return null;
  return {
    kcal: Math.round(Number(goal.daily_calorie_target)),
    protein_g: Math.round(Number(goal.protein_g ?? 0)),
    carbs_g: Math.round(Number(goal.carbs_g ?? 0)),
    fat_g: Math.round(Number(goal.fat_g ?? 0)),
    floor_kcal: sex === 'male' ? 1500 : 1200,
  };
}

export function sameTargets(a: PlanTargets, b: PlanTargets): boolean {
  return (['kcal', 'protein_g', 'carbs_g', 'fat_g', 'floor_kcal'] as const).every((k) => Number(a[k]) === Number(b[k]));
}

export interface PlanFoods {
  book: FoodBook;
  /** Full `foods` rows, for logging a meal to the diary. */
  rows: ReadonlyMap<string, FoodRow>;
  approved: MealPlanFoodRow[];
}

type ApprovedWithFood = MealPlanFoodRow & { food: FoodRow | null };
let approvedCache: Promise<{ approved: MealPlanFoodRow[]; rows: FoodRow[] }> | null = null;

async function loadApproved(): Promise<{ approved: MealPlanFoodRow[]; rows: FoodRow[] }> {
  const { data, error } = await supabase.from('meal_plan_foods').select('*, food:foods(*)');
  if (error) throw error;
  const list = (data ?? []) as ApprovedWithFood[];
  return {
    approved: list.map(({ food: _food, ...a }) => a),
    rows: list.flatMap((a) => (a.food ? [a.food] : [])),
  };
}

/**
 * The approved list (cached for the session) plus any other foods a plan uses (the agent's picks outside the
 * list, which carry a reason).
 */
export async function loadPlanFoods(ids: string[] = []): Promise<PlanFoods> {
  approvedCache ??= loadApproved().catch((e) => {
    approvedCache = null;
    throw e;
  });
  const { approved, rows } = await approvedCache;
  const have = new Set(rows.map((r) => r.id));
  const missing = [...new Set(ids)].filter((id) => !have.has(id));
  let extra: FoodRow[] = [];
  if (missing.length) {
    const { data, error } = await supabase.from('foods').select('*').in('id', missing);
    if (error) throw error;
    extra = (data ?? []) as FoodRow[];
  }
  const all = [...rows, ...extra];
  return { book: buildFoodBook(all, approved), rows: new Map(all.map((r) => [r.id, r])), approved };
}

// ---------- the meal-plan function ----------

export type MealPlanAnswer =
  | { status: 'ok'; plan: UserMealPlanRow }
  | {
      status: 'unsupported';
      reason: 'baseline' | 'targets';
      category: PlanCategory;
      diet?: Diet;
      kcal?: number;
      protein_g?: number;
    }
  | { status: 'failed'; error: string }
  | { status: 'category_changed'; category: PlanCategory }
  | { status: 'none' };

async function invokeMealPlan(body: Record<string, unknown>): Promise<MealPlanAnswer> {
  const { data, error } = await supabase.functions.invoke<MealPlanAnswer | { error?: string }>('meal-plan', { body });
  if (error) {
    // FunctionsHttpError carries the Response; the function puts its reason in `{ error }` (e.g. the daily limit).
    // The HTTP status rides along so callers can tell the daily limit (429) from a failure worth retrying.
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      const j = await ctx.json().catch(() => null);
      if (j?.error) throw Object.assign(new Error(String(j.error)), { status: ctx.status });
    }
    throw new Error(errorMessage(error, 'Could not reach the meal-plan service.'));
  }
  if (!data || !('status' in data)) {
    throw new Error((data as { error?: string } | null)?.error ?? 'The meal-plan service returned no data.');
  }
  return data;
}

/** Saves the quiz and makes a new plan (the AI step; 3 a day). Can take up to two minutes. */
export function generatePlan(quiz: QuizAnswers): Promise<MealPlanAnswer> {
  return invokeMealPlan({ action: 'generate', quiz });
}

/** Rescales the active plan to the current goal targets (no AI). */
export function rescalePlan(): Promise<MealPlanAnswer> {
  return invokeMealPlan({ action: 'rescale' });
}

// ---------- week ----------

/** Monday … Sunday of the week holding `today`; plan day N falls on the N-th of them. */
export function weekDays(today = todayLocalISO()): string[] {
  const d = fromISODate(today) ?? new Date();
  const monday = addDays(today, -((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

// ---------- display ----------

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };
const NO_PLURAL = new Set(['tsp', 'tbsp']);

/** "2", "½", "1½", or null when the count isn't a whole or quarter number. */
function countText(n: number): string | null {
  const q = Math.round(n * 4) / 4;
  if (q <= 0 || Math.abs(q - n) > 0.06) return null;
  const whole = Math.floor(q);
  const frac = FRACTIONS[String(q - whole)] ?? '';
  return `${whole || ''}${frac}` || null;
}

/** "2 eggs · 110 g", "½ avocado · 60 g", "1 tsp · 5 g", or "150 g". */
export function planAmount(book: FoodBook, item: Pick<PlanItem, 'food_id' | 'grams'>): string {
  const grams = `${fmtNum(item.grams)} g`;
  const a = book.get(item.food_id)?.approved;
  if (!a?.unitG || !a.unitEn) return grams;
  const n = item.grams / a.unitG;
  const count = countText(n);
  if (!count) return grams;
  const unit = n > 1 && !NO_PLURAL.has(a.unitEn) ? `${a.unitEn}s` : a.unitEn;
  return `${count} ${unit} · ${grams}`;
}

/**
 * The coach's note for an item ("boiled, unlimited", "slow-fried with onion…"). Notes with a number ("3 eggs")
 * describe the baseline's amount, which scaling changes, so they're shown only for vegetables (fixed amounts).
 */
export function planNote(item: PlanItem): string | null {
  const note = item.label?.en?.trim();
  if (!note) return null;
  if (item.role !== 'veg' && /[\d¼½¾]/.test(note)) return null;
  return note;
}

// ---------- quiz ----------

const ROLE_TITLES: Record<FoodRole, string> = {
  protein: 'Protein',
  carb: 'Carbs',
  veg: 'Vegetables',
  fruit: 'Fruit',
  fat: 'Fats',
  treat: 'Treats',
};
const ROLE_ORDER: FoodRole[] = ['protein', 'carb', 'veg', 'fruit', 'fat', 'treat'];

/**
 * Approved foods a plan for this diet and category may use, grouped by role (the quiz's food pickers). Foods kept
 * out of the quiz (`in_quiz`, e.g. protein bars) are left out, and each shows its general quiz name ("Eggs").
 */
export function quizFoods(
  book: FoodBook,
  diet: Diet,
  category: PlanCategory,
): { role: FoodRole; title: string; foods: { id: string; name: string }[] }[] {
  const foods = [...book.values()];
  return ROLE_ORDER.map((role) => ({
    role,
    title: ROLE_TITLES[role],
    foods: foods
      .filter(
        (f): f is FoodFacts & { approved: NonNullable<FoodFacts['approved']> } =>
          canUse(f, role, diet, category) && !!f.approved?.inQuiz,
      )
      .map((f) => ({ id: f.id, name: f.approved.quizEn ?? f.approved.nameEn }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.foods.length > 0);
}

// ---------- diary ----------

/** Logs every item of a plan meal to the diary on `loggedOn`, in grams, as one insert (all or nothing). */
export async function logPlanMeal(uid: string, foods: PlanFoods, meal: PlanMeal, loggedOn: string): Promise<void> {
  const rows = meal.items.map((it) => {
    const row = foods.rows.get(it.food_id);
    if (!row) throw new Error('A food in this meal could not be found.');
    const item = { ...foodFromRow(row), name: foodName(foods.book, it.food_id), brand: null };
    return logEntryRow(uid, item, meal.meal, GRAMS, it.grams, loggedOn);
  });
  const { error } = await supabase.from('food_log_entries').insert(rows);
  if (error) throw error;
}

// ---------- shopping list ----------

const GROUP_TITLES: Record<ShoppingGroup | 'other', string> = {
  produce: 'Fruit and vegetables',
  protein: 'Protein',
  dairy: 'Dairy and eggs',
  pantry: 'Pantry',
  snacks: 'Snacks',
  other: 'Other',
};
const GROUP_ORDER: (ShoppingGroup | 'other')[] = ['produce', 'protein', 'dairy', 'pantry', 'snacks', 'other'];

export interface ShoppingLine {
  foodId: string;
  name: string;
  /** "6 eggs", "2 avocados", "1.2 kg", "350 g". */
  amount: string;
  /** The weight behind a count ("330 g"). */
  detail: string | null;
}

function weight(grams: number): string {
  return grams >= 1000 ? `${fmtNum(Math.round(grams / 100) / 10)} kg` : `${Math.round(grams)} g`;
}

/** The week's foods summed and grouped for the shop; eggs, fruit, slices and the like as counts (rounded up). */
export function shoppingList(book: FoodBook, days: PlanDay[]): { key: string; title: string; lines: ShoppingLine[] }[] {
  const totals = new Map<string, number>();
  for (const d of days) for (const m of d.meals) for (const it of m.items) totals.set(it.food_id, (totals.get(it.food_id) ?? 0) + it.grams);
  const groups = new Map<string, ShoppingLine[]>();
  for (const [id, grams] of totals) {
    const a = book.get(id)?.approved;
    let amount = weight(grams);
    let detail: string | null = null;
    if (a?.shopByCount && a.unitG && a.unitEn) {
      const n = Math.max(1, Math.ceil(grams / a.unitG - 0.05));
      amount = `${n} ${n > 1 && !NO_PLURAL.has(a.unitEn) ? `${a.unitEn}s` : a.unitEn}`;
      detail = weight(grams);
    }
    const key = a?.group ?? 'other';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ foodId: id, name: foodName(book, id), amount, detail });
  }
  return GROUP_ORDER.filter((k) => groups.has(k)).map((k) => ({
    key: k,
    title: GROUP_TITLES[k],
    lines: groups.get(k)!.sort((x, y) => x.name.localeCompare(y.name)),
  }));
}

/** Ticked items are kept on this device only, per plan and week. */
const checkedKey = (planId: string, monday: string) => `andlerfit:shopping:${planId}:${monday}`;

export async function loadChecked(planId: string, monday: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(checkedKey(planId, monday));
    const ids = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveChecked(planId: string, monday: string, ids: string[]): Promise<void> {
  await AsyncStorage.setItem(checkedKey(planId, monday), JSON.stringify(ids)).catch(() => undefined);
}
