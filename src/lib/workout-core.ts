// The workout in progress (pillar 4): what ticking a set, a hold or interval timer and the rest between sets do to
// the draft. Pure functions over plain data (type imports only), so they run in Node tests; the logger screen
// (src/app/workout.tsx) keeps the draft on the phone and saves it with `finishWorkout` (src/lib/training.ts).

import type { Best, Block, LoggedSet, Prescription, SetTarget } from './training-core';

/** Inputs stay strings while typing ("12." or an empty field). */
export interface DraftSet {
  weight: string;
  reps: string;
  seconds: string;
  done: boolean;
}

export interface DraftItem {
  exerciseId: string;
  block: Block;
  rx: Prescription;
  /** Done with a weight (dumbbells, barbell, machine, cable): a set needs one to be ticked. */
  loaded: boolean;
  /** Reps and holds are per side. */
  unilateral: boolean;
  target: SetTarget;
  /** "16 kg × 12, 12, 11" and when, from the last workout with this exercise. */
  last: { on: string; summary: string } | null;
  /** Last time's sets, for the Last column and to tell whether today beat them. */
  lastSets: LoggedSet[] | null;
  /** The record from earlier workouts (none the first time, and for intervals): a set that beats it gets a trophy. */
  best?: Best | null;
  sets: DraftSet[];
  /** The plan's exercise, when this one was swapped in for today. */
  swappedFrom?: string;
}

/** A hold or interval that's running. Times are epoch ms. */
export interface RunningTimer {
  item: number;
  set: number;
  /** When the work starts, after a short "get ready" when started by hand. */
  startsAt: number;
  /** Work per side, in seconds. */
  seconds: number;
  /** 2 for one-sided holds: side 1, a short switch, side 2. */
  sides: 1 | 2;
  endsAt: number;
}

export interface Rest {
  endsAt: number;
  /** Seconds, for the countdown bar. */
  total: number;
  /** The exercise whose set started the rest. */
  from: number;
  /** A timed set that starts on its own when the rest ends (the next hold or round of the same exercise). */
  then?: { item: number; set: number };
}

export interface WorkoutDraft {
  v: 2;
  /** The session's id, made when the workout starts, so a retried save can't log it twice. */
  id: string;
  uid: string;
  key: string;
  title: string;
  performedOn: string;
  startedAt: string;
  /** When the latest set was ticked (epoch ms), to date the end of a workout that was never finished. */
  lastSetAt: number | null;
  items: DraftItem[];
  rest: Rest | null;
  timer: RunningTimer | null;
}

/** The database keeps set numbers 1–10. */
export const MAX_SETS = 10;
/** "Get ready" before a hold or interval started by hand. */
export const LEAD_SECONDS = 5;
/** Between the sides of a one-sided hold. */
export const SWITCH_SECONDS = 5;
/** Stopped within this many seconds of the work starting: a false start, nothing is logged. */
export const FALSE_START_SECONDS = 3;
/** The next hold or round starts on its own only if the rest ended moments ago, not while the app was away. */
const CHAIN_WINDOW_MS = 2000;
/** A workout left open this long after its last set ends a minute after that set. */
const STALE_MS = 30 * 60_000;

/** A typed number, or null ("12,5" counts as 12.5). */
export function parseNum(v: string): number | null {
  const n = Number(v.replace(',', '.').trim());
  return v.trim() && Number.isFinite(n) && n >= 0 ? n : null;
}

export const isTimed = (it: Pick<DraftItem, 'rx'>) => it.rx.seconds != null;
export const setsDone = (d: Pick<WorkoutDraft, 'items'>) =>
  d.items.reduce((n, it) => n + it.sets.filter((s) => s.done).length, 0);
export const setsTotal = (d: Pick<WorkoutDraft, 'items'>) => d.items.reduce((n, it) => n + it.sets.length, 0);

function withSets(d: WorkoutDraft, i: number, fn: (sets: DraftSet[]) => DraftSet[]): WorkoutDraft {
  return { ...d, items: d.items.map((it, k) => (k === i ? { ...it, sets: fn(it.sets) } : it)) };
}

/** The set to do after exercise `from`: its own next unticked set, else the first one in the exercises after it
 * (wrapping round to any that were skipped). */
export function nextSet(d: Pick<WorkoutDraft, 'items'>, from: number): { item: number; set: number } | null {
  const n = d.items.length;
  for (let k = 0; k < n; k++) {
    const i = (from + k) % n;
    const j = d.items[i]?.sets.findIndex((s) => !s.done) ?? -1;
    if (j >= 0) return { item: i, set: j };
  }
  return null;
}

/**
 * Types into a set's field. A new weight carries on to the sets after it that aren't ticked and had the same weight
 * (or none), so changing the weight once changes the whole exercise.
 */
export function editSet(
  d: WorkoutDraft,
  i: number,
  j: number,
  field: 'weight' | 'reps' | 'seconds',
  value: string,
): WorkoutDraft {
  const old = d.items[i]?.sets[j]?.[field];
  if (old == null) return d;
  return withSets(d, i, (sets) =>
    sets.map((s, k) => {
      if (k === j) return { ...s, [field]: value };
      if (field === 'weight' && k > j && !s.done && (s.weight === old || s.weight === ''))
        return { ...s, weight: value };
      return s;
    }),
  );
}

/** The rest after a set of exercise `i`, and the timed set it leads into when `chain` is on. */
function restAfter(d: WorkoutDraft, i: number, at: number, chain: boolean): Rest | null {
  const next = nextSet(d, i);
  if (!next) return null; // that was the last set
  const total = d.items[i].rx.rest;
  return { endsAt: at + total * 1000, total, from: i, ...(chain && next.item === i ? { then: next } : null) };
}

export type Missing = 'weight' | 'reps' | 'seconds';

/**
 * Ticks a set (or unticks a ticked one). Empty fields take the set's target (a weight, the previous set's), and
 * ticking starts the rest. A weighted set with no weight isn't ticked: `missing` says what to fill in.
 */
export function tickSet(
  d: WorkoutDraft,
  i: number,
  j: number,
  now: number,
): { draft: WorkoutDraft; missing?: Missing } {
  const item = d.items[i];
  const set = item?.sets[j];
  if (!item || !set) return { draft: d };
  if (set.done) return { draft: withSets(d, i, (sets) => sets.map((s, k) => (k === j ? { ...s, done: false } : s))) };

  const filled: DraftSet = { ...set, done: true };
  if (isTimed(item)) {
    if (!parseNum(filled.seconds)) filled.seconds = item.target.seconds != null ? String(item.target.seconds) : '';
    if (!parseNum(filled.seconds)) return { draft: d, missing: 'seconds' };
  } else {
    if (!parseNum(filled.reps)) filled.reps = item.target.reps != null ? String(item.target.reps) : '';
    if (!parseNum(filled.reps)) return { draft: d, missing: 'reps' };
  }
  if (item.loaded && !parseNum(filled.weight)) {
    const before = item.sets
      .slice(0, j)
      .reverse()
      .find((s) => parseNum(s.weight));
    filled.weight = before?.weight ?? (item.target.weight != null ? String(item.target.weight) : '');
    if (!parseNum(filled.weight)) return { draft: d, missing: 'weight' };
  }
  let x = withSets(d, i, (sets) => sets.map((s, k) => (k === j ? filled : s)));
  x = { ...x, lastSetAt: now, timer: x.timer?.item === i && x.timer.set === j ? null : x.timer };
  return { draft: { ...x, rest: x.timer ? x.rest : restAfter(x, i, now, false) } };
}

/** Starts a hold or interval: work begins after a short "get ready" (`lead` seconds; none when a rest led in). */
export function startTimer(d: WorkoutDraft, i: number, j: number, now: number, lead = LEAD_SECONDS): WorkoutDraft {
  const item = d.items[i];
  const set = item?.sets[j];
  if (!item || !set || set.done || !isTimed(item)) return d;
  const seconds = Math.max(1, Math.round(parseNum(set.seconds) || item.target.seconds || item.rx.seconds || 30));
  const sides: 1 | 2 = item.unilateral ? 2 : 1;
  const startsAt = now + lead * 1000;
  const endsAt = startsAt + (seconds * sides + (sides - 1) * SWITCH_SECONDS) * 1000;
  return { ...d, rest: null, timer: { item: i, set: j, startsAt, seconds, sides, endsAt } };
}

export type TimerPhase = { phase: 'lead' | 'work' | 'switch' | 'done'; side: 1 | 2; left: number };

/** Where a running timer is: getting ready, working (which side), switching sides, or done; whole seconds left. */
export function timerPhase(t: RunningTimer, now: number): TimerPhase {
  if (now < t.startsAt) return { phase: 'lead', side: 1, left: Math.ceil((t.startsAt - now) / 1000) };
  const w = (now - t.startsAt) / 1000;
  if (w < t.seconds) return { phase: 'work', side: 1, left: Math.ceil(t.seconds - w) };
  if (t.sides === 2) {
    if (w < t.seconds + SWITCH_SECONDS)
      return { phase: 'switch', side: 2, left: Math.ceil(t.seconds + SWITCH_SECONDS - w) };
    if (w < 2 * t.seconds + SWITCH_SECONDS)
      return { phase: 'work', side: 2, left: Math.ceil(2 * t.seconds + SWITCH_SECONDS - w) };
  }
  return { phase: 'done', side: t.sides, left: 0 };
}

/** Logs the running set with `held` seconds (per side) and starts the rest; `chain` lets the next one start on its own. */
function completeTimer(d: WorkoutDraft, at: number, held: number, chain: boolean): WorkoutDraft {
  const t = d.timer;
  if (!t) return d;
  let x = withSets(d, t.item, (sets) =>
    sets.map((s, k) => (k === t.set ? { ...s, seconds: String(held), done: true } : s)),
  );
  x = { ...x, timer: null, lastSetAt: at };
  return { ...x, rest: restAfter(x, t.item, at, chain) };
}

/**
 * Stops a running timer early: logs what was held (the second side's time once it started), or nothing for a false
 * start. The next set doesn't start on its own after a stop.
 */
export function stopTimer(d: WorkoutDraft, now: number): WorkoutDraft {
  const t = d.timer;
  if (!t) return d;
  const w = (now - t.startsAt) / 1000;
  if (w < FALSE_START_SECONDS) return { ...d, timer: null };
  const held =
    t.sides === 2 && w >= t.seconds + SWITCH_SECONDS ? w - t.seconds - SWITCH_SECONDS : Math.min(w, t.seconds);
  return completeTimer(d, now, Math.max(1, Math.floor(held)), false);
}

export type Tick = 'timerDone' | 'restDone' | 'chained';

/**
 * Moves the clock on: a timer that ran out logs its set in full and starts the rest; a rest that ran out ends, and
 * starts the next hold or round when it leads into one (only if it ended moments ago: after time away from the app,
 * nothing is logged that the user didn't see).
 */
export function advance(d: WorkoutDraft, now: number): { draft: WorkoutDraft; ticks: Tick[] } {
  const ticks: Tick[] = [];
  let x = d;
  if (x.timer && now >= x.timer.endsAt) {
    x = completeTimer(x, x.timer.endsAt, x.timer.seconds, true);
    ticks.push('timerDone');
  }
  if (!x.timer && x.rest && now >= x.rest.endsAt) {
    const r = x.rest;
    x = { ...x, rest: null };
    ticks.push('restDone');
    if (r.then && now - r.endsAt <= CHAIN_WINDOW_MS && x.items[r.then.item]?.sets[r.then.set]?.done === false) {
      x = startTimer(x, r.then.item, r.then.set, r.endsAt, 0);
      ticks.push('chained');
    }
  }
  return { draft: x, ticks };
}

/** −15 s / +15 s on the rest; a rest pushed into the past ends without starting anything. */
export function shiftRest(d: WorkoutDraft, deltaSeconds: number, now: number): WorkoutDraft {
  if (!d.rest) return d;
  const endsAt = d.rest.endsAt + deltaSeconds * 1000;
  if (endsAt <= now) return { ...d, rest: null };
  return { ...d, rest: { ...d.rest, endsAt, total: Math.max(1, d.rest.total + deltaSeconds) } };
}

export const skipRest = (d: WorkoutDraft): WorkoutDraft => ({ ...d, rest: null });

/** One more set, like the last one but not ticked (up to `MAX_SETS`). */
export function addSet(d: WorkoutDraft, i: number): WorkoutDraft {
  const sets = d.items[i]?.sets;
  if (!sets || sets.length >= MAX_SETS) return d;
  const last = sets[sets.length - 1];
  const fresh: DraftSet = last ? { ...last, done: false } : { weight: '', reps: '', seconds: '', done: false };
  return withSets(d, i, (s) => [...s, fresh]);
}

/** Removes the last set when it isn't ticked; one set always stays. */
export function removeSet(d: WorkoutDraft, i: number): WorkoutDraft {
  const sets = d.items[i]?.sets;
  if (!sets || sets.length <= 1 || sets[sets.length - 1].done) return d;
  const j = sets.length - 1;
  const timer = d.timer?.item === i && d.timer.set === j ? null : d.timer;
  const rest = d.rest?.then?.item === i && d.rest.then.set === j ? { ...d.rest, then: undefined } : d.rest;
  return { ...withSets(d, i, (s) => s.slice(0, -1)), timer, rest };
}

/** The ticked sets as they'll be saved: whole reps and seconds above 0, a weight to 0.1 kg (none for bodyweight). */
export function doneSets(item: DraftItem): (LoggedSet & { set_number: number })[] {
  return item.sets.flatMap((s, k) => {
    if (!s.done) return [];
    const reps = isTimed(item) ? null : Math.min(999, Math.round(parseNum(s.reps) ?? 0));
    const seconds = isTimed(item) ? Math.min(3600, Math.round(parseNum(s.seconds) ?? 0)) : null;
    if (!reps && !seconds) return [];
    const w = parseNum(s.weight);
    return [
      {
        set_number: k + 1,
        reps: reps || null,
        seconds: seconds || null,
        weight_kg: w && w > 0 ? Math.min(999.9, Math.round(w * 10) / 10) : null,
      },
    ];
  });
}

/** A ticked set as a record of `kind`, or null when it can't be one (a weighted set without a weight). */
function asBest(kind: Best['kind'], s: DraftSet): Best | null {
  const reps = Math.round(parseNum(s.reps) ?? 0);
  if (kind === 'weight') {
    const weight = Math.round((parseNum(s.weight) ?? 0) * 10) / 10; // as it's saved
    return weight > 0 && reps > 0 ? { kind, weight, reps, on: '' } : null;
  }
  if (kind === 'reps') return reps > 0 ? { kind, reps, on: '' } : null;
  const seconds = Math.round(parseNum(s.seconds) ?? 0);
  return seconds > 0 ? { kind, seconds, on: '' } : null;
}

/** Does `a` beat `b`? More weight, or as much for more reps; more reps; a longer hold. */
function beats(a: Best, b: Best): boolean {
  if (a.kind === 'weight' && b.kind === 'weight') return a.weight > b.weight || (a.weight === b.weight && a.reps > b.reps);
  if (a.kind === 'reps' && b.kind === 'reps') return a.reps > b.reps;
  if (a.kind === 'seconds' && b.kind === 'seconds') return a.seconds > b.seconds;
  return false;
}

/**
 * Which ticked sets are new bests: each beats the record before it, which is the best from earlier workouts and then
 * any set before it today that beat it. None the first time an exercise is done: there's nothing to beat yet.
 */
export function recordSets(item: Pick<DraftItem, 'best' | 'sets'>): boolean[] {
  let best = item.best ?? null;
  return item.sets.map((s) => {
    if (!best || !s.done) return false;
    const mine = asBest(best.kind, s);
    if (!mine || !beats(mine, best)) return false;
    best = mine;
    return true;
  });
}

/** Today's new best for an exercise (its last record set) and the record it beat; null when there's none. */
export function newBest(item: Pick<DraftItem, 'best' | 'sets'>): { now: Best; was: Best } | null {
  const was = item.best ?? null;
  const flags = recordSets(item);
  const j = flags.lastIndexOf(true);
  const now = was && j >= 0 ? asBest(was.kind, item.sets[j]) : null;
  return was && now ? { now, was } : null;
}

/**
 * The ping for when the countdown on screen ends while the logger isn't showing (phone locked, music app, logger
 * closed): the end of a hold or round, or of the rest with the set that comes next. Null when nothing is running,
 * or when the rest leads nowhere (every set ticked meanwhile).
 */
export function workoutAlert(
  d: WorkoutDraft,
  nameOf: (item: number) => string,
): { at: number; title: string; body: string } | null {
  if (d.timer) {
    return { at: d.timer.endsAt, title: 'Time!', body: `${nameOf(d.timer.item)}, set ${d.timer.set + 1} is done.` };
  }
  // Worked out now rather than taken from `rest.then`: sets ticked by hand during the rest are skipped.
  const next = d.rest && nextSet(d, d.rest.from);
  if (!d.rest || !next) return null;
  return { at: d.rest.endsAt, title: 'Rest’s over', body: `Next up: ${nameOf(next.item)}, set ${next.set + 1}.` };
}

/** When the workout ended: now, or a minute after the last set if it was left open (the app forgotten mid-gym). */
export function finishTime(d: Pick<WorkoutDraft, 'startedAt' | 'lastSetAt'>, now: number): number {
  const start = Date.parse(d.startedAt);
  const end = d.lastSetAt != null && now - d.lastSetAt > STALE_MS ? d.lastSetAt + 60_000 : now;
  return Math.max(start, end);
}
