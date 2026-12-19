import type {
  Diet,
  FoodRole,
  Localized,
  PlanCategory,
  PlanDay,
  PlanTargets,
  PlanValidation,
  ShoppingGroup,
} from '@/lib/meal-plan-core';
import type { Gear, Level, Pattern } from '@/lib/training-core';

export type UnitSystem = 'metric' | 'imperial';
/** Male or female (owner, 2026-12-18: no "Other"); the database enforces it since migration 0013. */
export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type GoalType = 'lose_weight' | 'gain_muscle' | 'recomp';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type FastingProtocol = '16_8' | '18_6' | '20_4' | 'omad' | 'custom';

export interface Profile {
  id: string;
  display_name: string | null;
  sex: Sex | null;
  birth_date: string | null;
  height_cm: number | null;
  unit_system: UnitSystem;
  activity_level: ActivityLevel;
  locale: string;
  onboarded_at: string | null;
  /** Daily healthy tip on this user's phones (0019; off until they switch it on). */
  tips_enabled: boolean;
  /** When the tip arrives, local time ('HH:MM:SS'). */
  tips_time: string;
  created_at: string;
}

export interface WeightLog {
  id: string;
  user_id: string;
  /** Local date of the weigh-in ('YYYY-MM-DD'); always set by the client (the column defaults to the UTC date). */
  logged_on: string;
  weight_kg: number;
  body_fat_pct: number | null;
  note: string | null;
  created_at: string;
}

export interface Goal {
  id: string;
  user_id: string;
  goal_type: GoalType;
  start_weight_kg: number | null;
  target_weight_kg: number | null;
  rate_kg_per_week: number | null;
  daily_calorie_target: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  is_active: boolean;
}

export interface FoodLogEntry {
  id: string;
  user_id: string;
  logged_on: string;
  meal_type: MealType;
  food_id: string | null;
  food_name: string;
  quantity_g: number;
  /** How many of `serving_label` were logged; null when logged in grams. */
  servings: number | null;
  /** Portion the user picked, e.g. "Large (50 g)", or "Grams". */
  serving_label: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  logged_at: string;
}

export type FoodSource = 'off' | 'custom' | 'usda';

export interface Portion {
  label: string;
  grams: number;
}

/** `foods` row: Open Food Facts / USDA cache (written by the food-search edge function) and custom foods. */
export interface FoodRow {
  id: string;
  source: FoodSource;
  barcode: string | null;
  external_id: string | null;
  name: string;
  brand: string | null;
  serving_size_g: number | null;
  energy_kcal_100g: number | null;
  protein_100g: number | null;
  carbs_100g: number | null;
  fat_100g: number | null;
  sugars_100g: number | null;
  fiber_100g: number | null;
  saturated_fat_100g: number | null;
  salt_100g: number | null;
  image_url: string | null;
  portions: Portion[];
  is_public: boolean;
  /** The plain version of a food ("Egg" with sizes), picked by food-search; listed first in search. */
  is_generic: boolean;
}

export interface FoodFavorite {
  user_id: string;
  food_id: string;
  created_at: string;
}

export interface FastingSettings {
  user_id: string;
  enabled: boolean;
  protocol: FastingProtocol;
  eating_window_start: string;
  eating_window_minutes: number;
  timezone: string;
  notify_start: boolean;
  notify_end: boolean;
}

// ---- Meal plans (0007). Plan JSON shapes live in src/lib/meal-plan-core.ts (shared with the edge function).

/** Approved food list: the foods the agent swaps within, with scaling bounds and shopping info. */
export interface MealPlanFoodRow {
  food_id: string;
  /** English only (Bulgarian names live in name_bg); plans and the shopping list show it. */
  name_en: string;
  name_bg: string | null;
  /** The general name the quiz shows (0011); null: name_en. */
  quiz_en: string | null;
  /** false: plans may use the food but the quiz doesn't list it (0011). */
  in_quiz: boolean;
  role: FoodRole;
  vegetarian: boolean;
  is_treat: boolean;
  shopping_group: ShoppingGroup;
  min_g: number;
  max_g: number;
  step_g: number;
  unit_g: number | null;
  unit_en: string | null;
  shop_by_count: boolean;
  tags: string[];
  created_at: string;
}

/** The owner's reference week for a category and diet (W1, …); clients see approved ones only. */
export interface MealPlanBaselineRow {
  id: string;
  category: PlanCategory;
  diet: Diet;
  reference_kcal: number;
  status: 'draft' | 'approved' | 'retired';
  version: number;
  name: Localized;
  audience: string | null;
  rules: string[];
  days: PlanDay[];
  created_at: string;
  updated_at: string;
}

/** Quiz answers (written by the meal-plan function). Not health data: no allergies or conditions. */
export interface MealPlanQuizRow {
  user_id: string;
  diet: Diet;
  go_to_foods: string[];
  disliked_foods: string[];
  food_groups: Record<string, string>;
  created_at: string;
  updated_at: string;
}

/** A user's personalised week (one active per user; written by the meal-plan function). */
export interface UserMealPlanRow {
  id: string;
  user_id: string;
  baseline_id: string;
  category: PlanCategory;
  diet: Diet;
  targets: PlanTargets;
  /** `days` is the scaled week; `source_days` the same week before scaling (rescales start from it). */
  plan: { days: PlanDay[]; source_days?: PlanDay[] };
  source: 'agent' | 'fallback';
  validation: PlanValidation;
  /** What the agent changed and why, in English. */
  notes: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * A curated exercise (training's source of truth): public read, written only by migrations (seed 0015, from
 * docs/training/exercises.json). `instructions` holds the cues, one per line.
 */
export interface ExerciseRow {
  id: string;
  slug: string;
  name: string;
  category: string | null;
  pattern: Pattern;
  mode: 'reps' | 'seconds';
  primary_muscles: string[] | null;
  secondary_muscles: string[];
  gear: Gear[];
  difficulty: Level;
  rank: number;
  unilateral: boolean;
  /** The exercise's own rep range (hard bodyweight moves), in place of the goal's; null on both otherwise. */
  reps_low: number | null;
  reps_high: number | null;
  instructions: string | null;
  equipment: string | null;
  video_url: string | null;
  is_public: boolean;
  created_at: string;
}

/** What the weekly plan is built from (one row per user). The focus comes from the active goal. */
export interface TrainingPlanRow {
  user_id: string;
  days_per_week: number;
  gear: Gear[];
  level: Level;
  /** Exercises move on to their next variant every 4 weeks from this local date. */
  started_on: string;
  created_at: string;
  updated_at: string;
}

/** A finished workout (saved with its sets by the `log_workout` RPC). */
export interface WorkoutSessionRow {
  id: string;
  user_id: string;
  workout_key: string | null;
  title: string;
  /** Local date the workout started on. */
  performed_on: string;
  started_at: string;
  finished_at: string;
  created_at: string;
}

export interface WorkoutSetRow {
  id: string;
  session_id: string;
  user_id: string;
  exercise_id: string;
  /** The exercise's place in the workout. */
  position: number;
  set_number: number;
  reps: number | null;
  seconds: number | null;
  /** Per dumbbell for dumbbell exercises; null without added weight. */
  weight_kg: number | null;
  created_at: string;
}
