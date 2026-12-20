// Steps on Today (board: "Integrate Apple Health / Android Health Connect step counting"; first cut approved by the
// owner, 2026-12-20): the iPhone's own step count from its motion sensor (Core Motion through expo-sensors'
// Pedometer, which runs in Expo Go). Apple Health, with Apple Watch steps and a long history, needs the paid Apple
// Developer account; Android needs Health Connect and a dev build. Steps are read from the phone each time and never
// stored or sent anywhere, and they add no calories: the activity level picked at onboarding already counts the
// day's movement.
//
// Pure, no imports, so `node docs/steps/check.mjs` can run it. The device side is src/lib/steps.ts.

/** Core Motion keeps the last 7 days of steps: today and the 6 days before it. */
export const STEP_DAYS = 7;

/**
 * The daily step goal (kept on the phone, per user). 10,000 is the usual default in step counters; the owner hasn't
 * picked one, so it's a starting point the user changes in the Steps sheet.
 */
export const STEP_GOAL = { min: 1000, max: 40000, step: 500, fallback: 10000 } as const;

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parts = (iso: string) => iso.split('-').map(Number) as [number, number, number];

/** `day` moved by `n` days (at noon, so a DST change never lands it on another day). */
export function shiftDay(day: string, n: number): string {
  const [y, m, d] = parts(day);
  return isoOf(new Date(y, m - 1, d + n, 12));
}

/** Local midnight at the start of `day` (a DST day is 23 or 25 hours long; the next midnight is still right). */
export function dayStart(day: string): Date {
  const [y, m, d] = parts(day);
  return new Date(y, m - 1, d);
}

/** The days the phone has steps for, oldest first: the 6 days before `today`, then `today`. */
export function stepWeek(today: string): string[] {
  return Array.from({ length: STEP_DAYS }, (_, i) => shiftDay(today, i - (STEP_DAYS - 1)));
}

/** Whether `day` is one the phone still has steps for (the future has none yet). */
export function hasStepDay(day: string, today: string): boolean {
  return day <= today && day >= shiftDay(today, -(STEP_DAYS - 1));
}

/**
 * What to ask Core Motion for `day`: its local midnight to the next one, cut at `now` for today. Null for a day
 * that hasn't started.
 */
export function stepWindow(day: string, now: Date): { start: Date; end: Date } | null {
  const start = dayStart(day);
  if (start.getTime() > now.getTime()) return null;
  const next = dayStart(shiftDay(day, 1));
  return { start, end: next.getTime() < now.getTime() ? next : now };
}

/** A goal on the stepper's grid and in range; anything unreadable gives the default. */
export function cleanGoal(v: unknown): number {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) return STEP_GOAL.fallback;
  const snapped = Math.round(n / STEP_GOAL.step) * STEP_GOAL.step;
  return Math.min(STEP_GOAL.max, Math.max(STEP_GOAL.min, snapped));
}

/** "8,412" (English grouping until i18n; no Intl, so it's the same on Hermes, web and node). */
export function fmtSteps(n: number): string {
  const v = Math.max(0, Math.round(Number.isFinite(n) ? n : 0));
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export type StepStatus = {
  /** 0..1 and beyond: the share of the goal walked. */
  progress: number;
  reached: boolean;
  /** Steps still to go (0 once reached). */
  left: number;
  /** The line under the count. */
  text: string;
};

/** How a day stands against the goal. Today counts down ("to go"); a past day says how much of the goal it made. */
export function stepStatus(steps: number, goal: number, isToday: boolean): StepStatus {
  const g = cleanGoal(goal);
  const s = Math.max(0, Math.round(steps));
  const reached = s >= g;
  const left = reached ? 0 : g - s;
  const text = reached
    ? `Goal of ${fmtSteps(g)} reached`
    : isToday
      ? `${fmtSteps(left)} to your ${fmtSteps(g)} goal`
      : `${Math.floor((s / g) * 100)}% of your ${fmtSteps(g)} goal`;
  return { progress: s / g, reached, left, text };
}

export type WeekStats = {
  /** Mean of the full days (today is still going, so it's left out); null without any. */
  average: number | null;
  /** How many full days the average covers. */
  fullDays: number;
  /** Days of the week at or over the goal, today included once it's there. */
  atGoal: number;
  /** Days with a count. */
  counted: number;
};

/** The week's numbers for the Steps sheet. `counts` holds each day's steps (missing: not read). */
export function weekStats(counts: Record<string, number | undefined>, today: string, goal: number): WeekStats {
  const g = cleanGoal(goal);
  let sum = 0;
  let fullDays = 0;
  let atGoal = 0;
  let counted = 0;
  for (const day of stepWeek(today)) {
    const n = counts[day];
    if (n == null || !Number.isFinite(n)) continue;
    counted++;
    if (n >= g) atGoal++;
    if (day !== today) {
      sum += n;
      fullDays++;
    }
  }
  return { average: fullDays ? Math.round(sum / fullDays) : null, fullDays, atGoal, counted };
}

/**
 * The top of the week chart's scale: the goal or the best day, whichever is higher, plus headroom, rounded up to a
 * whole thousand so the goal line never sits on the top edge.
 */
export function chartTop(values: number[], goal: number): number {
  const top = Math.max(cleanGoal(goal), ...values.filter((v) => Number.isFinite(v)));
  return Math.ceil((top * 1.12) / 1000) * 1000;
}
