import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { todayLocalISO } from '@/lib/dates';
import { cancelWorkoutAlert } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import {
  bestFor,
  focusForGoal,
  fmtKg,
  harderVariant,
  isLoaded,
  lastSummary,
  suggest,
  weekStart,
  type Bests,
  type Block,
  type Exercise,
  type Gear,
  type Level,
  type LoggedSet,
  type Prescription,
  type TrainingFocus,
  type Workout,
} from '@/lib/training-core';
import { doneSets, finishTime, type DraftItem, type DraftSet, type WorkoutDraft } from '@/lib/workout-core';
import type { ExerciseRow, GoalType, TrainingPlanRow, WorkoutSessionRow, WorkoutSetRow } from '@/types/db';

// Data for the Training tab and the workout logger (pillar 4). The plan itself is computed (training-core) from the
// curated library, the plan's settings and the active goal; only settings, finished workouts and their sets are
// stored. Every exercise shown or saved comes from the `exercises` table, and the database refuses a set whose
// exercise isn't in it (foreign key).

// ---------- library ----------

const LIBRARY_COLUMNS =
  'id, slug, name, pattern, mode, primary_muscles, secondary_muscles, gear, difficulty, rank, unilateral, reps_low, reps_high, instructions';

type LibraryRow = Pick<
  ExerciseRow,
  | 'id'
  | 'slug'
  | 'name'
  | 'pattern'
  | 'mode'
  | 'primary_muscles'
  | 'secondary_muscles'
  | 'gear'
  | 'difficulty'
  | 'rank'
  | 'unilateral'
  | 'reps_low'
  | 'reps_high'
  | 'instructions'
>;

export function toExercise(row: LibraryRow): Exercise {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    pattern: row.pattern,
    mode: row.mode,
    primary: row.primary_muscles ?? [],
    secondary: row.secondary_muscles ?? [],
    gear: row.gear ?? [],
    difficulty: row.difficulty,
    rank: row.rank ?? 0,
    unilateral: !!row.unilateral,
    reps: row.reps_low != null && row.reps_high != null ? [row.reps_low, row.reps_high] : null,
    cues: (row.instructions ?? '').split('\n').filter((c) => c.trim()),
  };
}

let library: Promise<Exercise[]> | null = null;

/** The curated exercise library, loaded once per app session (it only changes with a migration). */
export function loadLibrary(): Promise<Exercise[]> {
  if (!library) {
    library = (async () => {
      const { data, error } = await supabase
        .from('exercises')
        .select(LIBRARY_COLUMNS)
        .eq('is_public', true)
        .not('pattern', 'is', null)
        .order('slug');
      if (error) throw error;
      return (data ?? []).map((r) => toExercise(r as LibraryRow));
    })();
    library.catch(() => {
      library = null; // try again next time
    });
  }
  return library;
}

// ---------- plan, goal and history ----------

export type SessionSet = Pick<WorkoutSetRow, 'exercise_id' | 'position' | 'set_number' | 'reps' | 'seconds' | 'weight_kg'>;
export type SessionWithSets = WorkoutSessionRow & { workout_sets: SessionSet[] };

export interface TrainingData {
  plan: TrainingPlanRow | null;
  goalType: GoalType | null;
  focus: TrainingFocus;
  /** Newest first. */
  sessions: SessionWithSets[];
  library: Exercise[];
}

const HISTORY = 30;

export async function loadSessions(uid: string, limit = HISTORY): Promise<SessionWithSets[]> {
  const { data, error } = await supabase
    .from('workout_sessions')
    .select('*, workout_sets(exercise_id, position, set_number, reps, seconds, weight_kg)')
    .eq('user_id', uid)
    .order('performed_on', { ascending: false })
    .order('started_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as SessionWithSets[]).map((s) => ({
    ...s,
    workout_sets: [...(s.workout_sets ?? [])].sort((a, b) => a.position - b.position || a.set_number - b.set_number),
  }));
}

async function loadPlanAndGoal(uid: string): Promise<{ plan: TrainingPlanRow | null; goalType: GoalType | null }> {
  const [planRes, goalRes] = await Promise.all([
    supabase.from('training_plans').select('*').eq('user_id', uid).maybeSingle(),
    supabase.from('goals').select('goal_type').eq('user_id', uid).eq('is_active', true).maybeSingle(),
  ]);
  if (planRes.error) throw planRes.error;
  if (goalRes.error) throw goalRes.error;
  return {
    plan: (planRes.data as TrainingPlanRow | null) ?? null,
    goalType: (goalRes.data?.goal_type as GoalType | undefined) ?? null,
  };
}

export async function loadTraining(uid: string): Promise<TrainingData> {
  const [{ plan, goalType }, sessions, lib] = await Promise.all([loadPlanAndGoal(uid), loadSessions(uid), loadLibrary()]);
  return { plan, goalType, focus: focusForGoal(goalType), sessions, library: lib };
}

/** What the workout logger needs: the plan, the goal's focus and the library (no history). */
export async function loadWorkoutSetup(uid: string): Promise<Omit<TrainingData, 'sessions'>> {
  const [{ plan, goalType }, lib] = await Promise.all([loadPlanAndGoal(uid), loadLibrary()]);
  return { plan, goalType, focus: focusForGoal(goalType), library: lib };
}

export interface PlanChoice {
  days: number;
  gear: Gear[];
  level: Level;
}

/** Creates the plan, or changes its settings (the 4-week blocks keep counting from the first start). */
export async function savePlan(uid: string, choice: PlanChoice, existing: TrainingPlanRow | null): Promise<TrainingPlanRow> {
  const { data, error } = await supabase
    .from('training_plans')
    .upsert(
      {
        user_id: uid,
        days_per_week: choice.days,
        gear: choice.gear,
        level: choice.level,
        started_on: existing?.started_on ?? todayLocalISO(),
      },
      { onConflict: 'user_id' },
    )
    .select('*')
    .single();
  if (error) throw error;
  return data as TrainingPlanRow;
}

export async function deleteSession(id: string): Promise<void> {
  const { data, error } = await supabase.from('workout_sessions').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('This workout is not in your history any more.');
}

/** Workouts done this week (Monday to Sunday), and which of the plan's workouts they were. */
export function thisWeek(sessions: WorkoutSessionRow[], today = todayLocalISO()) {
  const monday = weekStart(today);
  const done = sessions.filter((s) => s.performed_on >= monday && s.performed_on <= today);
  return { count: done.length, keys: new Set(done.map((s) => s.workout_key).filter((k): k is string => !!k)) };
}

// ---------- last time ----------

export interface LastTime {
  performedOn: string;
  sets: LoggedSet[];
}

/** For each exercise, the sets of the latest workout that had it (none for exercises never logged). */
export async function loadLastSets(exerciseIds: string[]): Promise<Map<string, LastTime>> {
  const out = new Map<string, LastTime>();
  if (!exerciseIds.length) return out;
  const { data, error } = await supabase.rpc('last_sets', { p_exercise_ids: [...new Set(exerciseIds)] });
  if (error) throw error;
  for (const r of (data ?? []) as (LoggedSet & { exercise_id: string; performed_on: string })[]) {
    const t = out.get(r.exercise_id) ?? { performedOn: r.performed_on, sets: [] };
    t.sets.push({ reps: r.reps, seconds: r.seconds, weight_kg: r.weight_kg == null ? null : Number(r.weight_kg) });
    out.set(r.exercise_id, t);
  }
  return out;
}

// ---------- personal bests and an exercise's history ----------

interface BestsRow {
  exercise_id: string;
  weight_kg: number | string | null;
  weight_reps: number | null;
  weight_on: string | null;
  max_reps: number | null;
  reps_on: string | null;
  max_seconds: number | null;
  seconds_on: string | null;
  sessions: number;
  first_on: string | null;
}

/** Each exercise's bests over everything logged (none for exercises never logged). */
export async function loadBests(exerciseIds: string[]): Promise<Map<string, Bests>> {
  const out = new Map<string, Bests>();
  if (!exerciseIds.length) return out;
  const { data, error } = await supabase.rpc('exercise_bests', { p_exercise_ids: [...new Set(exerciseIds)] });
  if (error) throw error;
  for (const r of (data ?? []) as BestsRow[]) {
    out.set(r.exercise_id, {
      heaviest:
        r.weight_kg != null && r.weight_reps != null && r.weight_on
          ? { weight: Number(r.weight_kg), reps: r.weight_reps, on: r.weight_on }
          : null,
      mostReps: r.max_reps != null && r.reps_on ? { reps: r.max_reps, on: r.reps_on } : null,
      longest: r.max_seconds != null && r.seconds_on ? { seconds: r.max_seconds, on: r.seconds_on } : null,
      sessions: r.sessions ?? 0,
      firstOn: r.first_on,
    });
  }
  return out;
}

/** One past workout's sets of one exercise. */
export interface ExerciseSession {
  id: string;
  title: string;
  performedOn: string;
  sets: LoggedSet[];
}

/** The latest workouts that had this exercise, newest first, with only its sets. */
export async function loadExerciseHistory(uid: string, exerciseId: string, limit = 20): Promise<ExerciseSession[]> {
  const { data, error } = await supabase
    .from('workout_sessions')
    .select('id, title, performed_on, started_at, workout_sets!inner(position, set_number, reps, seconds, weight_kg)')
    .eq('user_id', uid)
    .eq('workout_sets.exercise_id', exerciseId)
    .order('performed_on', { ascending: false })
    .order('started_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  type Row = Pick<WorkoutSessionRow, 'id' | 'title' | 'performed_on'> & {
    workout_sets: Pick<WorkoutSetRow, 'position' | 'set_number' | 'reps' | 'seconds' | 'weight_kg'>[];
  };
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id,
    title: r.title,
    performedOn: r.performed_on,
    sets: [...(r.workout_sets ?? [])]
      .sort((a, b) => a.position - b.position || a.set_number - b.set_number)
      .map((x) => ({ reps: x.reps, seconds: x.seconds, weight_kg: x.weight_kg == null ? null : Number(x.weight_kg) })),
  }));
}

// ---------- the workout in progress (kept on the phone until it's saved; logic in workout-core) ----------

export type { DraftItem, DraftSet, WorkoutDraft };

const draftKey = (uid: string) => `andlerfit:workout:${uid}`;

export async function loadDraft(uid: string): Promise<WorkoutDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(draftKey(uid));
    if (!raw) return null;
    const d = JSON.parse(raw) as WorkoutDraft;
    return d?.v === 2 && d.uid === uid && Array.isArray(d.items) && d.items.length ? d : null;
  } catch {
    return null;
  }
}

export async function saveDraft(d: WorkoutDraft): Promise<void> {
  await AsyncStorage.setItem(draftKey(d.uid), JSON.stringify(d)).catch(() => undefined);
}

/** Drops the open workout (finished, discarded or replaced), and with it any rest or hold ping it left pending. */
export async function clearDraft(uid: string): Promise<void> {
  cancelWorkoutAlert();
  await AsyncStorage.removeItem(draftKey(uid)).catch(() => undefined);
}

/** A workout item ready to log: today's targets from last time, the record to beat, one row per set. */
export function draftItem(
  e: Exercise,
  rx: Prescription,
  block: Block,
  last: LastTime | undefined,
  lib: Exercise[],
  gear: Gear[],
  bests?: Bests,
): DraftItem {
  const target = suggest(e, rx, last?.sets ?? null, harderVariant(lib, e, gear));
  const summary = last ? lastSummary(e, last.sets) : null;
  const row: DraftSet = {
    weight: target.weight != null ? fmtKg(target.weight) : '',
    reps: target.reps != null ? String(target.reps) : '',
    seconds: target.seconds != null ? String(target.seconds) : '',
    done: false,
  };
  return {
    exerciseId: e.id,
    block,
    rx,
    loaded: isLoaded(e),
    unilateral: e.unilateral,
    target,
    last: last && summary ? { on: last.performedOn, summary } : null,
    lastSets: last?.sets ?? null,
    best: bestFor(e, bests),
    sets: Array.from({ length: rx.sets }, () => ({ ...row })),
  };
}

export function newDraft(
  uid: string,
  w: Workout,
  last: Map<string, LastTime>,
  lib: Exercise[],
  gear: Gear[],
  bests: Map<string, Bests>,
): WorkoutDraft {
  const now = new Date();
  return {
    v: 2,
    id: randomUUID(),
    uid,
    key: w.key,
    title: w.title,
    performedOn: todayLocalISO(now),
    startedAt: now.toISOString(),
    lastSetAt: null,
    items: w.items.map((it) =>
      draftItem(it.exercise, it.rx, it.block, last.get(it.exercise.id), lib, gear, bests.get(it.exercise.id)),
    ),
    rest: null,
    timer: null,
  };
}

/** Saves the ticked sets with the workout (one transaction), then forgets the draft. Returns when it ended. */
export async function finishWorkout(d: WorkoutDraft, now = Date.now()): Promise<Date> {
  const sets = d.items.flatMap((item, position) =>
    doneSets(item).map((s) => ({ exercise_id: item.exerciseId, position, ...s })),
  );
  if (!sets.length) throw new Error('Tick at least one set to save this workout.');
  const finishedAt = new Date(finishTime(d, now));
  const { error } = await supabase.rpc('log_workout', {
    p_session: {
      id: d.id,
      workout_key: d.key,
      title: d.title,
      performed_on: d.performedOn,
      started_at: d.startedAt,
      finished_at: finishedAt.toISOString(),
    },
    p_sets: sets,
  });
  if (error) throw error;
  await clearDraft(d.uid);
  return finishedAt;
}
