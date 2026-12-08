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
