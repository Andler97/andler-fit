import { supabase } from '@/lib/supabase';
import type { FoodLogEntry, Goal, MealType } from '@/types/db';

/** Diary meals in display order, with each meal's share of the daily calorie target. */
export const MEALS: { key: MealType; label: string; share: number }[] = [
  { key: 'breakfast', label: 'Breakfast', share: 0.25 },
  { key: 'lunch', label: 'Lunch', share: 0.3 },
  { key: 'dinner', label: 'Dinner', share: 0.3 },
  { key: 'snack', label: 'Snack', share: 0.15 },
];

/** Recommended band around a meal's share of the daily target. */
const BAND = 0.15;

export function isMealType(v: unknown): v is MealType {
  return MEALS.some((m) => m.key === v);
}

export function mealLabel(meal: MealType): string {
  return MEALS.find((m) => m.key === meal)?.label ?? meal;
}

export function mealRange(dailyKcal: number, meal: MealType): { low: number; high: number } {
  const share = MEALS.find((m) => m.key === meal)?.share ?? 0;
  const target = dailyKcal * share;
  return { low: Math.round(target * (1 - BAND)), high: Math.round(target * (1 + BAND)) };
}

export type Totals = { kcal: number; protein: number; carbs: number; fat: number };

export function sumEntries(entries: FoodLogEntry[]): Totals {
  return entries.reduce<Totals>(
    (a, x) => ({
      kcal: a.kcal + Number(x.kcal),
      protein: a.protein + Number(x.protein_g),
      carbs: a.carbs + Number(x.carbs_g),
      fat: a.fat + Number(x.fat_g),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

/** One day's diary entries (local date) plus the active goal. Throws on any Supabase error. */
export async function loadDay(uid: string, day: string): Promise<{ entries: FoodLogEntry[]; goal: Goal | null }> {
  const [e, g] = await Promise.all([
    supabase
      .from('food_log_entries')
      .select('*')
      .eq('user_id', uid)
      .eq('logged_on', day)
      .order('logged_at', { ascending: true }),
    supabase.from('goals').select('*').eq('user_id', uid).eq('is_active', true).maybeSingle(),
  ]);
  if (e.error) throw e.error;
  if (g.error) throw g.error;
  return { entries: (e.data ?? []) as FoodLogEntry[], goal: (g.data as Goal | null) ?? null };
}

export async function deleteEntry(id: string): Promise<void> {
  const { error } = await supabase.from('food_log_entries').delete().eq('id', id);
  if (error) throw error;
}
