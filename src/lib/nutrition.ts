import { DEFAULT_RATE_KG_PER_WEEK } from '@/lib/meal-plan-core';
import type { ActivityLevel, GoalType, Sex } from '@/types/db';

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const KCAL_PER_KG = 7700; // approx energy in 1 kg body mass

export function ageFromBirthDate(birthDate: string, now: Date = new Date()): number {
  const b = new Date(birthDate);
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  return age;
}

// Mifflin-St Jeor
export function bmr(params: { sex: Sex; weightKg: number; heightCm: number; age: number }): number {
  const { sex, weightKg, heightCm, age } = params;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'male' ? base + 5 : base - 161;
}

export function tdee(bmrValue: number, activity: ActivityLevel): number {
  return bmrValue * ACTIVITY_FACTOR[activity];
}

/** Protein per kg of body weight by goal, inside the board's 1.6–2.2 g/kg band; the user can override it. */
export function defaultProteinPerKg(goalType: GoalType): number {
  return goalType === 'gain_muscle' ? 2.2 : goalType === 'recomp' ? 2.0 : 1.8;
}
/** The board's recommended protein band, in g/kg. */
export const PROTEIN_RECOMMENDED_PER_KG = { min: 1.6, max: 2.2 } as const;
/** How far the user can override it (the app's bounds, not the board's). */
export const PROTEIN_OVERRIDE_PER_KG = { min: 1.0, max: 3.0 } as const;

/** The lowest daily target the app sets, whatever the goal. */
export function kcalFloor(sex: Sex): number {
  return sex === 'male' ? 1500 : 1200;
}

export interface MacroTargets {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export function macroTargets(params: {
  goalType: GoalType;
  tdee: number;
  weightKg: number;
  sex: Sex;
  rateKgPerWeek?: number;
  /** The user's override; null or missing uses the goal's default. */
  proteinPerKg?: number | null;
}): MacroTargets {
  const { goalType, tdee, weightKg, sex, rateKgPerWeek = DEFAULT_RATE_KG_PER_WEEK } = params;
  const dailyDelta = (rateKgPerWeek * KCAL_PER_KG) / 7;

  let kcal: number;
  if (goalType === 'lose_weight') kcal = tdee - dailyDelta;
  else if (goalType === 'gain_muscle') kcal = tdee + dailyDelta;
  else kcal = tdee; // recomp: maintenance with high protein

  kcal = Math.max(kcal, kcalFloor(sex));

  const proteinPerKg = params.proteinPerKg ?? defaultProteinPerKg(goalType);
  const protein_g = Math.round(weightKg * proteinPerKg);
  const fat_g = Math.round((kcal * 0.25) / 9);
  const carbsKcal = kcal - protein_g * 4 - fat_g * 9;
  const carbs_g = Math.max(0, Math.round(carbsKcal / 4));

  return { kcal: Math.round(kcal), protein_g, carbs_g, fat_g };
}
