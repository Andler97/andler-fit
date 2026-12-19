import { MEAL_BAND, MEAL_SHARES, type PlanCategory } from '@/lib/meal-plan-core';
import { supabase } from '@/lib/supabase';
import { addDays, todayLocalISO } from '@/lib/dates';
import type { FoodLogEntry, Goal, MealType } from '@/types/db';

/** Diary meals in display order. Each meal's share of the daily target depends on the category (`MEAL_SHARES`). */
export const MEALS: { key: MealType; label: string }[] = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'dinner', label: 'Dinner' },
  { key: 'snack', label: 'Snack' },
];

/** How far the diary reaches: back to sign-up (at most a year), and a week ahead for planning. */
export const DIARY_PAST_DAYS = 365;
export const DIARY_FUTURE_DAYS = 7;

/** The first and last day ('YYYY-MM-DD') the diary shows and accepts entries for. */
export function diaryRange(createdAt: string | null | undefined, today = todayLocalISO()): { min: string; max: string } {
  const signUpDay = createdAt ? todayLocalISO(new Date(createdAt)) : null;
  const earliest = addDays(today, -DIARY_PAST_DAYS);
  return { min: signUpDay && signUpDay > earliest ? signUpDay : earliest, max: addDays(today, DIARY_FUTURE_DAYS) };
}

export function isMealType(v: unknown): v is MealType {
  return MEALS.some((m) => m.key === v);
}

export function mealLabel(meal: MealType): string {
  return MEALS.find((m) => m.key === meal)?.label ?? meal;
}

/** Recommended kcal band for one meal: the category's share of the daily target, ±15 %. */
export function mealRange(
  dailyKcal: number,
  meal: MealType,
  category: PlanCategory,
): { low: number; high: number } {
  const target = dailyKcal * MEAL_SHARES[category][meal];
  return { low: Math.round(target * (1 - MEAL_BAND)), high: Math.round(target * (1 + MEAL_BAND)) };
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

/** One diary entry, or null when it isn't in the user's diary (deleted, or another user's: RLS hides it). */
export async function loadEntry(id: string): Promise<FoodLogEntry | null> {
  const { data, error } = await supabase.from('food_log_entries').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as FoodLogEntry | null) ?? null;
}

/** The columns an edit changes; the food, its name and the day stay as logged. */
export type EntryPatch = Partial<
  Pick<FoodLogEntry, 'meal_type' | 'quantity_g' | 'servings' | 'serving_label' | 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g'>
>;

export async function updateEntry(id: string, patch: EntryPatch): Promise<void> {
  const { data, error } = await supabase.from('food_log_entries').update(patch).eq('id', id).select('id');
  if (error) throw error;
  // RLS turns an update of a row that's gone into "0 rows", not an error.
  if (!data?.length) throw new Error('This entry is not in your diary any more.');
}

export async function deleteEntry(id: string): Promise<void> {
  const { error } = await supabase.from('food_log_entries').delete().eq('id', id);
  if (error) throw error;
}
