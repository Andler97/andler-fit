// Training (pillar 4, P2): turns the curated exercise library into a weekly full-body plan and suggests each set's
// target from the last time an exercise was logged. Pure logic, no imports, so it runs in Node tests.
//
// Board: "Dynamic full-body training. Curated exercise library is the source of truth"; Andler Checklist: weekly
// training program builder → personalized training (tracks history, varies exercises over time) via pre-composed
// sets. Goal → focus (scenario map): weight loss → cardio/HIIT and isometric holds; muscle gain → hypertrophy;
// maintenance (recomp) → a mix of hypertrophy, cardio/HIIT and isometric holds. Every plan keeps full-body strength
// work: it's what keeps muscle while losing weight.

export type Pattern =
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'push_h'
  | 'push_v'
  | 'pull_h'
  | 'pull_v'
  | 'core'
  | 'isometric'
  | 'conditioning';
export type Gear = 'chair' | 'dumbbells' | 'bench' | 'pullup_bar' | 'barbell' | 'rack' | 'machine' | 'cable';
export type Level = 'beginner' | 'intermediate' | 'advanced';
export type TrainingFocus = 'loss' | 'gain' | 'recomp';

export interface Exercise {
  id: string;
  slug: string;
  name: string;
  pattern: Pattern;
  mode: 'reps' | 'seconds';
  primary: string[];
  secondary: string[];
  gear: Gear[];
  difficulty: Level;
  /** Easier to harder within a pattern. */
  rank: number;
  /** Done one side at a time: reps and holds are per side. */
  unilateral: boolean;
  /** Its own rep range (hard bodyweight moves like chin-ups), in place of the goal's. */
  reps: [number, number] | null;
  cues: string[];
}

export interface PlanSettings {
  focus: TrainingFocus;
  /** Workouts a week, 2–5. */
  days: number;
  /** What the user has. A sturdy chair is assumed everywhere (`withChair`). */
  gear: Gear[];
  level: Level;
}

/** How an exercise is done in a workout: sets of a rep range or of a hold/work time, and the rest after each set. */
export interface Prescription {
  sets: number;
  reps?: [number, number];
  /** Per side for one-sided holds. */
  seconds?: number;
  rest: number;
}

export type Block = 'strength' | 'conditioning' | 'isometric' | 'core';

export interface WorkoutItem {
  exercise: Exercise;
  rx: Prescription;
  block: Block;
}

export interface Workout {
  /** 'A', 'B', … in the order the plan cycles through them. */
  key: string;
  index: number;
  title: string;
  /** "Squat · Chest · Hinge · Lats · HIIT · Holds". */
  summary: string;
  items: WorkoutItem[];
  /** Rough length including a 5-minute warm-up, rounded to 5. */
  minutes: number;
}

export const LEVELS: Level[] = ['beginner', 'intermediate', 'advanced'];
export const MIN_DAYS = 2;
export const MAX_DAYS = 5;
/** Exercises move on to their next variant every this many weeks, so there's time to progress on each. */
export const BLOCK_WEEKS = 4;
export const WARM_UP_MINUTES = 5;

export const LEVEL_INFO: Record<Level, { label: string; hint: string }> = {
  beginner: { label: 'Beginner', hint: 'New to training, or back after a long break' },
  intermediate: { label: 'Intermediate', hint: 'Training regularly for 6 months or more' },
  advanced: { label: 'Advanced', hint: 'Training for 2+ years, solid form on the big lifts' },
};

/** The gear the setup offers (the chair is assumed). */
export const GEAR_OPTIONS: { key: Gear; label: string }[] = [
  { key: 'dumbbells', label: 'Dumbbells' },
  { key: 'bench', label: 'Bench' },
  { key: 'pullup_bar', label: 'Pull-up bar' },
  { key: 'barbell', label: 'Barbell' },
  { key: 'rack', label: 'Squat rack' },
  { key: 'machine', label: 'Machines' },
  { key: 'cable', label: 'Cables' },
];
export const FULL_GYM: Gear[] = ['dumbbells', 'bench', 'pullup_bar', 'barbell', 'rack', 'machine', 'cable'];

export const FOCUS_INFO: Record<TrainingFocus, { goal: string; mix: string }> = {
  loss: { goal: 'Lose weight', mix: 'Full-body strength, HIIT and isometric holds' },
  gain: { goal: 'Gain muscle', mix: 'Full-body hypertrophy: 8–12 reps, more sets, longer rests' },
  recomp: { goal: 'Recomp', mix: 'A mix of hypertrophy, HIIT and isometric holds' },
};

export function focusForGoal(goalType: string | null | undefined): TrainingFocus {
  return goalType === 'gain_muscle' ? 'gain' : goalType === 'recomp' ? 'recomp' : 'loss';
}

export const withChair = (gear: Gear[]): Gear[] => (gear.includes('chair') ? gear : ['chair', ...gear]);

/** Full-body templates: every workout trains legs, a hinge, a push and a pull, in a different mix. */
const TEMPLATES: Pattern[][] = [
  ['squat', 'push_h', 'hinge', 'pull_v'],
  ['lunge', 'push_v', 'hinge', 'pull_h'],
  ['squat', 'pull_h', 'hinge', 'push_h'],
  ['lunge', 'pull_v', 'hinge', 'push_v'],
  ['squat', 'push_h', 'hinge', 'pull_h'],
];
/** When a pattern has no exercise for the user's gear and level, the slot takes this one instead. */
const FALLBACK: Partial<Record<Pattern, Pattern>> = {
  push_v: 'push_h',
  pull_v: 'pull_h',
  pull_h: 'pull_v',
  squat: 'lunge',
  lunge: 'squat',
};
const SUMMARY: Record<Pattern, string> = {
  squat: 'Squat',
  lunge: 'Lunge',
  hinge: 'Hinge',
  push_h: 'Chest',
  push_v: 'Shoulders',
  pull_h: 'Upper back',
  pull_v: 'Lats',
  core: 'Core',
  isometric: 'Holds',
  conditioning: 'HIIT',
};

const levelIndex = (l: Level) => LEVELS.indexOf(l);
/** Gear that makes an exercise loadable (more than the body and a chair). */
const LOADED: Gear[] = ['dumbbells', 'barbell', 'machine', 'cable'];
export const isLoaded = (e: Pick<Exercise, 'gear'>) => e.gear.some((g) => LOADED.includes(g));
const fits = (e: Exercise, gear: Gear[]) => e.gear.every((g) => gear.includes(g));

/**
 * How well an exercise suits the user: at their level (loaded exercises suit every level at or above theirs, since
 * the weight scales, and so do holds and intervals, which get longer and harder by level), loaded versions first when
 * building muscle, and harder ranks a little ahead.
 */
function scorer(s: PlanSettings) {
  const u = levelIndex(s.level);
  const loadBonus = s.focus === 'loss' ? 1 : 2;
  return (e: Exercise) => {
    const d = u - levelIndex(e.difficulty);
    const scales = isLoaded(e) || e.mode === 'seconds';
    const level = d < 0 ? -2 : scales || d === 0 ? 3 : d === 1 ? 1 : 0;
    return level + (isLoaded(e) ? loadBonus : 0) + e.rank * 0.1;
  };
}

/**
 * The exercises a slot can use, best first: only what the user's gear allows and at or below their level (any
 * level with `anyLevel`).
 */
export function candidates(library: Exercise[], pattern: Pattern, s: PlanSettings, anyLevel = false): Exercise[] {
  const gear = withChair(s.gear);
  const u = levelIndex(s.level);
  const score = scorer(s);
  return library
    .filter((e) => e.pattern === pattern && fits(e, gear) && (anyLevel || levelIndex(e.difficulty) <= u))
    .sort((a, b) => score(b) - score(a) || a.slug.localeCompare(b.slug));
}

/** What a slot rotates through: up to three candidates about as good as the best one (no bodyweight squats for
 * someone with a barbell). */
function rotation(list: Exercise[], s: PlanSettings): Exercise[] {
  if (!list.length) return list;
  const score = scorer(s);
  const best = score(list[0]);
  return list.filter((e) => score(e) >= best - 1.5).slice(0, 3);
}

/** The prescription for a block, by focus and level; an exercise with its own rep range keeps it. */
export function prescription(block: Block, e: Exercise, s: PlanSettings): Prescription {
  const lvl = levelIndex(s.level);
  const own = (range: [number, number]): [number, number] => e.reps ?? range;
  if (block === 'strength') {
    if (s.focus === 'loss') return { sets: lvl === 0 ? 2 : 3, reps: own([12, 15]), rest: 45 };
    if (s.focus === 'gain') return { sets: lvl === 2 ? 4 : 3, reps: own([8, 12]), rest: isLoaded(e) ? 90 : 75 };
    return { sets: 3, reps: own([8, 12]), rest: 75 };
  }
  if (block === 'core') return { sets: lvl === 0 ? 2 : 3, reps: own([8, 12]), rest: 45 };
  if (block === 'isometric') return { sets: s.focus === 'loss' ? 3 : 2, seconds: [20, 30, 45][lvl], rest: 30 };
  // Conditioning: rounds of work and rest by level.
  const [work, rest] = ([[20, 40], [30, 30], [40, 20]] as const)[lvl];
  return { sets: s.focus === 'loss' ? [3, 4, 5][lvl] : 4, seconds: work, rest };
}

/** Rough time of one set and its rest, in seconds (3 s a rep). */
function setSeconds({ rx, exercise }: WorkoutItem): number {
  const work = rx.seconds ?? ((rx.reps![0] + rx.reps![1]) / 2) * 3;
  return (exercise.unilateral ? work * 2 : work) + rx.rest;
}

function pick(list: Exercise[], s: PlanSettings, occurrence: number, block: number, used: Set<string>): Exercise | null {
  const top = rotation(list, s);
  for (let i = 0; i < top.length; i++) {
    const e = top[(occurrence + block + i) % top.length];
    if (!used.has(e.id)) return e;
  }
  return list.find((e) => !used.has(e.id)) ?? null;
}

export const workoutKey = (index: number) => String.fromCharCode(65 + index);

/**
 * The plan's workouts in a given block: every `BLOCK_WEEKS` weeks each slot moves on to its next variant
 * ("varies exercises over time"), and within a week a pattern that comes up twice gets two different exercises.
 * Deterministic: the same library, settings and block give the same workouts.
 */
export function buildWorkouts(library: Exercise[], s: PlanSettings, block = 0): Workout[] {
  const days = Math.min(MAX_DAYS, Math.max(MIN_DAYS, Math.round(s.days)));
  const seen = new Map<Pattern, number>(); // how often each pattern has come up so far this week
  const next = (p: Pattern) => {
    const n = seen.get(p) ?? 0;
    seen.set(p, n + 1);
    return n;
  };
  const choose = (pattern: Pattern, used: Set<string>): Exercise | null => {
    let p = pattern;
    let list = candidates(library, p, s);
    if (!list.length && FALLBACK[pattern]) {
      p = FALLBACK[pattern]!;
      list = candidates(library, p, s);
    }
    if (!list.length) {
      p = pattern;
      list = candidates(library, p, s, true); // nothing at their level: the closest above it
    }
    return list.length ? pick(list, s, next(p), block, used) : null;
  };

  const workouts: Workout[] = [];
  for (let i = 0; i < days; i++) {
    const used = new Set<string>();
    const items: WorkoutItem[] = [];
    const add = (pattern: Pattern, kind: Block) => {
      const e = choose(pattern, used);
      if (!e) return;
      used.add(e.id);
      items.push({ exercise: e, rx: prescription(kind, e, s), block: kind });
    };
    for (const p of TEMPLATES[i % TEMPLATES.length]) add(p, 'strength');
    if (s.focus !== 'gain') {
      add('conditioning', 'conditioning');
      if (s.focus === 'loss') add('conditioning', 'conditioning');
    }
    // Holds on most days; dynamic core every other day when building muscle.
    if (s.focus === 'gain' && i % 2 === 1) add('core', 'core');
    else add('isometric', 'isometric');

    const labels = [...new Set(items.map((it) => SUMMARY[it.exercise.pattern]))];
    const seconds = items.reduce((t, it) => t + it.rx.sets * setSeconds(it), 0);
    workouts.push({
      key: workoutKey(i),
      index: i,
      title: `Workout ${workoutKey(i)}`,
      summary: labels.join(' · '),
      items,
      minutes: Math.max(15, Math.round((seconds / 60 + WARM_UP_MINUTES) / 5) * 5),
    });
  }
  return workouts;
}

/**
 * A harder variation to move on to once the rep range is easy (bodyweight moves only): same pattern and gear, no
 * added load, the next rank up.
 */
export function harderVariant(library: Exercise[], e: Exercise, gear: Gear[]): Exercise | null {
  if (isLoaded(e) || e.mode === 'seconds') return null; // loaded exercises progress by weight, holds by time
  const g = withChair(gear);
  return (
    library
      .filter((x) => x.pattern === e.pattern && x.id !== e.id && !isLoaded(x) && x.rank > e.rank && fits(x, g))
      .sort((a, b) => a.rank - b.rank || a.slug.localeCompare(b.slug))[0] ?? null
  );
}

// ---------- dates ----------

const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;
const isoFromDayNumber = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);

/** Whole weeks between two local dates ('YYYY-MM-DD'), never negative. */
export function weeksBetween(fromISO: string, toISO: string): number {
  return Math.max(0, Math.floor((dayNumber(toISO) - dayNumber(fromISO)) / 7));
}

/** Which block (0, 1, …) a day falls in, counted from the plan's start. */
export const blockFor = (planStartISO: string, todayISO: string) => Math.floor(weeksBetween(planStartISO, todayISO) / BLOCK_WEEKS);

/** The first day of the block after the one `todayISO` is in. */
export function nextBlockStart(planStartISO: string, todayISO: string): string {
  return isoFromDayNumber(dayNumber(planStartISO) + (blockFor(planStartISO, todayISO) + 1) * BLOCK_WEEKS * 7);
}

/** Week of the block, 1..BLOCK_WEEKS. */
export const weekOfBlock = (planStartISO: string, todayISO: string) => (weeksBetween(planStartISO, todayISO) % BLOCK_WEEKS) + 1;

/** Monday of the week `iso` is in. */
export function weekStart(iso: string): string {
  const n = dayNumber(iso);
  const weekday = (new Date(n * 86_400_000).getUTCDay() + 6) % 7; // Monday 0
  return isoFromDayNumber(n - weekday);
}

/** The workout after the last one done (by key), so a missed day just moves the plan along. */
export function nextWorkoutIndex(lastKey: string | null | undefined, days: number): number {
  if (!lastKey) return 0;
  const i = lastKey.charCodeAt(0) - 65;
  return i >= 0 && i < days ? (i + 1) % days : 0;
}

// ---------- progression ----------

export interface LoggedSet {
  reps: number | null;
  seconds: number | null;
  weight_kg: number | null;
}

export interface SetTarget {
  /** Kilograms to use (per dumbbell for dumbbells), or null for bodyweight / not known yet. */
  weight: number | null;
  reps: number | null;
  /** Per side for one-sided holds. */
  seconds: number | null;
  /** One line on what to aim for and why, shown under the exercise. */
  note: string | null;
}

/** The next weight step: dumbbells usually go up 2 kg at a time, plates and stacks 2.5 kg. */
export function weightStep(e: Pick<Exercise, 'gear'>): number {
  return e.gear.includes('barbell') || e.gear.includes('machine') || e.gear.includes('cable') ? 2.5 : 2;
}

export const fmtKg = (n: number) => String(Math.round(n * 10) / 10);
const doneSets = (last: LoggedSet[] | null) => (last ?? []).filter((x) => (x.reps ?? 0) > 0 || (x.seconds ?? 0) > 0);

/**
 * Today's target from the last session with this exercise ("tracks history"): reps then weight (double
 * progression), +1 rep at a time without weights and then a harder variation, +5 s on holds and intervals once
 * every set lasted the full time.
 */
export function suggest(e: Exercise, rx: Prescription, last: LoggedSet[] | null, harder?: Exercise | null): SetTarget {
  const done = doneSets(last);
  const side = e.unilateral ? ' a side' : '';
  if (rx.seconds != null) {
    const base = rx.seconds;
    if (!done.length) return { weight: null, reps: null, seconds: base, note: null };
    const held = Math.min(...done.map((x) => x.seconds ?? 0));
    const verb = e.pattern === 'conditioning' ? 'Worked' : 'Held';
    if (held >= base) {
      const next = Math.min(held + 5, base + 30);
      return {
        weight: null,
        reps: null,
        seconds: next,
        note: next > held ? `${verb} ${held} s${side} every time: try ${next} s.` : `${verb} ${held} s${side} every time: keep it there.`,
      };
    }
    return { weight: null, reps: null, seconds: base, note: `Last time ${held} s${side}: aim for ${base} s every time.` };
  }
  const [lo, hi] = rx.reps ?? [8, 12];
  if (!done.length) {
    return {
      weight: null,
      reps: lo,
      seconds: null,
      note: isLoaded(e) ? 'First time: pick a weight that leaves 2–3 reps in the tank on each set.' : null,
    };
  }
  const top = Math.max(...done.map((x) => x.weight_kg ?? 0));
  const atTop = done.filter((x) => (x.weight_kg ?? 0) === top);
  const minReps = Math.min(...atTop.map((x) => x.reps ?? 0));
  if (top > 0) {
    if (minReps >= hi) {
      const w = top + weightStep(e);
      return { weight: w, reps: lo, seconds: null, note: `${hi}${side} on every set at ${fmtKg(top)} kg: move up to ${fmtKg(w)} kg.` };
    }
    const r = Math.min(hi, minReps + 1);
    return { weight: top, reps: r, seconds: null, note: `Last time ${fmtKg(top)} kg × ${minReps}${side}: aim for ${r} on every set.` };
  }
  if (minReps >= hi) {
    const r = Math.min(minReps + 2, hi + 8);
    return {
      weight: null,
      reps: r,
      seconds: null,
      note: harder
        ? `${minReps}${side} on every set: ready for ${harder.name}. Swap it in, or go for ${r}.`
        : `${minReps}${side} on every set: go for ${r}.`,
    };
  }
  const r = Math.min(hi, minReps + 1);
  return { weight: null, reps: r, seconds: null, note: `Last time ${minReps}${side}: aim for ${r} on every set.` };
}

/** "16 kg × 12, 12, 11", "12, 12, 10 a side", "30 s, 30 s". */
export function lastSummary(e: Exercise, last: LoggedSet[] | null): string | null {
  const done = doneSets(last);
  if (!done.length) return null;
  if (e.mode === 'seconds' || done.every((x) => x.reps == null)) return done.map((x) => `${x.seconds ?? 0} s`).join(', ');
  const weights = [...new Set(done.map((x) => x.weight_kg ?? 0))];
  const reps = done.map((x) => x.reps ?? 0).join(', ');
  const side = e.unilateral ? ' a side' : '';
  if (weights.length === 1) return weights[0] > 0 ? `${fmtKg(weights[0])} kg × ${reps}${side}` : `${reps}${side}`;
  return done.map((x) => (x.weight_kg ? `${fmtKg(x.weight_kg)} × ${x.reps ?? 0}` : `${x.reps ?? 0}`)).join(', ') + side;
}

/** Did today's sets beat last time's? More weight, more reps at the same weight, or longer holds. */
export function beatLastTime(today: LoggedSet[], last: LoggedSet[] | null): boolean {
  const t = doneSets(today);
  const l = doneSets(last);
  if (!t.length || !l.length) return false;
  const best = (sets: LoggedSet[]) => {
    const w = Math.max(...sets.map((x) => x.weight_kg ?? 0));
    const atW = sets.filter((x) => (x.weight_kg ?? 0) === w);
    return {
      w,
      reps: atW.reduce((n, x) => n + (x.reps ?? 0), 0) / atW.length,
      secs: Math.min(...sets.map((x) => x.seconds ?? 0)),
    };
  };
  const a = best(t);
  const b = best(l);
  if (a.w !== b.w) return a.w > b.w;
  if (t.every((x) => x.reps == null)) return a.secs > b.secs;
  return a.reps > b.reps;
}

// ---------- personal bests ----------

/** One exercise's bests over every logged set (`exercise_bests` RPC), each with the day it was first reached. */
export interface Bests {
  heaviest: { weight: number; reps: number; on: string } | null;
  /** Without weight. */
  mostReps: { reps: number; on: string } | null;
  longest: { seconds: number; on: string } | null;
  /** Workouts that had the exercise, and the first one's day. */
  sessions: number;
  firstOn: string | null;
}

export type RecordKind = 'weight' | 'reps' | 'seconds';

/**
 * The record an exercise keeps: its heaviest set (most reps at the top weight) when it's done with weights, else the
 * most reps in a set, or the longest hold. Intervals keep none: the plan sets their work time, so longer isn't better.
 */
export function recordKind(e: Pick<Exercise, 'mode' | 'pattern' | 'gear'>): RecordKind | null {
  if (e.pattern === 'conditioning') return null;
  if (e.mode === 'seconds') return 'seconds';
  return isLoaded(e) ? 'weight' : 'reps';
}

/** A record to beat, kept with the workout in progress. */
export type Best =
  | { kind: 'weight'; weight: number; reps: number; on: string }
  | { kind: 'reps'; reps: number; on: string }
  | { kind: 'seconds'; seconds: number; on: string };

/** The exercise's record from its bests; null when there's nothing to beat yet. */
export function bestFor(e: Pick<Exercise, 'mode' | 'pattern' | 'gear'>, b: Bests | null | undefined): Best | null {
  const kind = recordKind(e);
  if (!b || !kind) return null;
  if (kind === 'weight') return b.heaviest ? { kind, ...b.heaviest } : null;
  if (kind === 'reps') return b.mostReps ? { kind, ...b.mostReps } : null;
  return b.longest ? { kind, ...b.longest } : null;
}

/** "18 kg × 10", "22 reps a side", "75 s". */
export function bestText(best: Best, unilateral: boolean): string {
  const side = unilateral ? ' a side' : '';
  if (best.kind === 'weight') return `${fmtKg(best.weight)} kg × ${best.reps}${side}`;
  if (best.kind === 'reps') return `${best.reps} ${best.reps === 1 ? 'rep' : 'reps'}${side}`;
  return `${best.seconds} s${side}`;
}

/** Is the record one of these sets (last time's, say)? Then there's no need to show it again. */
export function bestIn(best: Best, sets: LoggedSet[] | null): boolean {
  return (sets ?? []).some((x) =>
    best.kind === 'weight'
      ? x.weight_kg === best.weight && x.reps === best.reps
      : best.kind === 'reps'
        ? !x.weight_kg && x.reps === best.reps
        : x.seconds === best.seconds,
  );
}

/** A workout's top value for the progress chart: its heaviest weight, most reps without weight, or longest hold. */
export function sessionTop(kind: RecordKind, sets: LoggedSet[]): number | null {
  const values = sets
    .map((x) => (kind === 'weight' ? x.weight_kg : kind === 'reps' ? ((x.weight_kg ?? 0) > 0 ? null : x.reps) : x.seconds))
    .filter((v): v is number => v != null && v > 0);
  return values.length ? Math.max(...values) : null;
}

/** "3 × 8–12", "3 × 10–12 a side", "4 × 30 s", "2 × 30 s a side". */
export function rxText(e: Exercise, rx: Prescription): string {
  const side = e.unilateral ? ' a side' : '';
  if (rx.seconds != null) return `${rx.sets} × ${rx.seconds} s${side}`;
  const [lo, hi] = rx.reps!;
  return `${rx.sets} × ${lo}–${hi}${side}`;
}

/** "0:45", "1:30", "12:05". */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
