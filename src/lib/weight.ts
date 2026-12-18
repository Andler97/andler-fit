// Weight log and trend (board, MVP tracker: "weight log and trend"). One weigh-in per day: logging a day that
// already has one replaces it. The trend is a local straight-line fit about a week wide (see trendSeries), so a
// salty dinner or a water swing doesn't read as progress or a setback, and a steady loss isn't shown late.
// The weekly pace is the least-squares slope of the last four weeks of weigh-ins.

import { addDays, fromISODate } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import type { Goal, WeightLog } from '@/types/db';

export type DayWeight = { day: string; kg: number };

/** Bounds for a weigh-in, in kg (a typo guard, not a judgement). */
export const WEIGHT_MIN_KG = 25;
export const WEIGHT_MAX_KG = 350;
/** How far back a weigh-in can be logged. */
export const WEIGH_IN_PAST_DAYS = 365;

export const RANGES = [
  { key: '1m', label: '1M', days: 30, name: 'last month' },
  { key: '3m', label: '3M', days: 91, name: 'last 3 months' },
  { key: '6m', label: '6M', days: 182, name: 'last 6 months' },
  { key: '1y', label: '1Y', days: 365, name: 'last year' },
  { key: 'all', label: 'All', days: null, name: 'all time' },
] as const;
export type RangeKey = (typeof RANGES)[number]['key'];

/** Whole days from `a` to `b` ('YYYY-MM-DD'), negative when `b` is earlier. */
export function daysBetween(a: string, b: string): number {
  const da = fromISODate(a);
  const db = fromISODate(b);
  if (!da || !db) return 0;
  return Math.round((db.getTime() - da.getTime()) / 86_400_000);
}

/** One weight per day (the latest logged for it), oldest first. */
export function dailyWeights(rows: Pick<WeightLog, 'logged_on' | 'weight_kg' | 'created_at'>[]): DayWeight[] {
  const byDay = new Map<string, { kg: number; at: string }>();
  for (const r of rows) {
    const prev = byDay.get(r.logged_on);
    if (!prev || r.created_at >= prev.at) byDay.set(r.logged_on, { kg: Number(r.weight_kg), at: r.created_at });
  }
  return [...byDay.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([day, v]) => ({ day, kg: v.kg }));
}

/** Kernel width in days: weigh-ins within about a week of a day count most, three weeks away hardly at all. */
const TREND_BANDWIDTH_DAYS = 7;
/** Holds the local slope back when the nearby weigh-ins span only a few days, so a short run can't tilt the line. */
const TREND_SLOPE_PRIOR_DAYS2 = 4;

/**
 * The trend at each weigh-in day: a local straight-line fit over the weigh-ins around it (Gaussian weights about a
 * week wide, earlier and later days alike; the newest day uses only the past). Unlike a running average it doesn't
 * lag a steady loss or gain: a 10 %-a-day average ended ~0.65 kg above the true weight on a 0.5 kg/week loss in
 * simulation, this ends within ~0.1 kg (2026-12-18). A past day's value can shift a little as later weigh-ins arrive.
 */
export function trendSeries(daily: DayWeight[]): DayWeight[] {
  if (!daily.length) return [];
  const x = daily.map((p) => daysBetween(daily[0].day, p.day));
  const reach = 3 * TREND_BANDWIDTH_DAYS;
  const twoH2 = 2 * TREND_BANDWIDTH_DAYS ** 2;
  let lo = 0;
  let hi = 0;
  return daily.map((p, i) => {
    while (x[i] - x[lo] > reach) lo++;
    while (hi + 1 < daily.length && x[hi + 1] - x[i] <= reach) hi++;
    let sw = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (let j = lo; j <= hi; j++) {
      const dx = x[j] - x[i];
      const w = Math.exp(-(dx * dx) / twoH2);
      sw += w;
      sx += w * dx;
      sy += w * daily[j].kg;
      sxx += w * dx * dx;
      sxy += w * dx * daily[j].kg;
    }
    const mx = sx / sw;
    const my = sy / sw;
    const slope = (sxy - sw * mx * my) / (sxx - sw * mx * mx + sw * TREND_SLOPE_PRIOR_DAYS2);
    return { day: p.day, kg: my - slope * mx };
  });
}

/**
 * kg per week over the `windowDays` up to `today` (least-squares slope; negative is a loss), or null with fewer
 * than 3 weigh-ins or under a week between the first and last.
 */
export function weeklyRate(daily: DayWeight[], today: string, windowDays = 28): number | null {
  const from = addDays(today, -windowDays);
  const pts = daily.filter((p) => p.day >= from && p.day <= today);
  if (pts.length < 3) return null;
  const xs = pts.map((p) => daysBetween(from, p.day));
  if (xs[xs.length - 1] - xs[0] < 7) return null;
  const n = pts.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = pts.reduce((a, p) => a + p.kg, 0) / n;
  let sxy = 0;
  let sxx = 0;
  pts.forEach((p, i) => {
    sxy += (xs[i] - mx) * (p.kg - my);
    sxx += (xs[i] - mx) ** 2;
  });
  return sxx > 0 ? (sxy / sxx) * 7 : null;
}

/** The goal's planned change in kg per week: negative to lose, positive to gain, 0 for recomp (maintenance). */
export function plannedRate(goal: Pick<Goal, 'goal_type' | 'rate_kg_per_week'> | null): number | null {
  if (!goal) return null;
  const r = goal.rate_kg_per_week != null ? Math.abs(Number(goal.rate_kg_per_week)) : null;
  if (goal.goal_type === 'lose_weight') return -(r ?? 0.5);
  if (goal.goal_type === 'gain_muscle') return r ?? 0.25;
  return 0;
}

/**
 * How the weekly pace compares with the plan. `flat` is under 0.1 kg a week either way; `wrong` heads away from
 * the goal. For recomp (planned 0): `steady` within 0.15 kg a week, else `drift`.
 */
export type Pace = 'on' | 'slow' | 'fast' | 'flat' | 'wrong' | 'steady' | 'drift';
export function paceOf(rate: number, planned: number): Pace {
  if (planned === 0) return Math.abs(rate) <= 0.15 ? 'steady' : 'drift';
  if (Math.abs(rate) < 0.1) return 'flat';
  const ratio = rate / planned;
  if (ratio < 0) return 'wrong';
  if (ratio < 0.5) return 'slow';
  if (ratio > 1.6) return 'fast';
  return 'on';
}

/** Weeks to `target` at `rate`, when the trend heads toward it; 0 once there. */
export function weeksToTarget(current: number, target: number, rate: number | null): number | null {
  const diff = target - current;
  if (Math.abs(diff) < 0.05) return 0;
  if (rate == null || Math.abs(rate) < 0.05 || Math.sign(diff) !== Math.sign(rate)) return null;
  return diff / rate;
}

/** "≈ 1 week", "≈ 5 weeks", "≈ 4 months", "over 2 years": how long until the target at the current pace. */
export function fmtWeeks(weeks: number): string {
  if (weeks < 0.75) return 'this week';
  if (weeks <= 12) {
    const w = Math.round(weeks);
    return `≈ ${w} ${w === 1 ? 'week' : 'weeks'}`;
  }
  const months = Math.round(weeks / 4.345);
  return months > 24 ? 'over 2 years' : `≈ ${months} months`;
}

/** Whether `current` has reached the goal's target (down to it when losing, up to it when gaining). */
export function targetReached(goal: Pick<Goal, 'goal_type' | 'target_weight_kg'> | null, current: number): boolean {
  if (goal?.target_weight_kg == null) return false;
  const target = Number(goal.target_weight_kg);
  if (goal.goal_type === 'lose_weight') return current <= target + 0.05;
  if (goal.goal_type === 'gain_muscle') return current >= target - 0.05;
  return false;
}

/** "82.4" */
export const fmtKg = (kg: number) => kg.toFixed(1);
/** "−0.4", "+1.2", "0.0" (a real minus sign). */
export function fmtSignedKg(kg: number): string {
  const r = Math.round(kg * 10) / 10;
  if (r === 0) return '0.0';
  return `${r > 0 ? '+' : '\u2212'}${Math.abs(r).toFixed(1)}`;
}

/** The user's weigh-ins (up to the latest 1,000), oldest first; from `sinceDay` on when given. */
export async function loadWeights(uid: string, sinceDay?: string): Promise<WeightLog[]> {
  let q = supabase.from('weight_logs').select('id, user_id, logged_on, weight_kg, body_fat_pct, note, created_at').eq('user_id', uid);
  if (sinceDay) q = q.gte('logged_on', sinceDay);
  const { data, error } = await q
    .order('logged_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) throw error;
  return ((data ?? []) as WeightLog[]).reverse();
}

/** Logs `kg` for `day`, replacing that day's weigh-in if it has one (the latest, if a goal save added another). */
export async function logWeight(uid: string, day: string, kg: number): Promise<void> {
  const { data, error } = await supabase
    .from('weight_logs')
    .select('id')
    .eq('user_id', uid)
    .eq('logged_on', day)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  const id = (data?.[0] as { id: string } | undefined)?.id;
  const res = id
    ? await supabase.from('weight_logs').update({ weight_kg: kg }).eq('id', id).eq('user_id', uid)
    : await supabase.from('weight_logs').insert({ user_id: uid, logged_on: day, weight_kg: kg });
  if (res.error) throw res.error;
}

/** Deletes every weigh-in on `day`. */
export async function deleteWeightDay(uid: string, day: string): Promise<void> {
  const { error } = await supabase.from('weight_logs').delete().eq('user_id', uid).eq('logged_on', day);
  if (error) throw error;
}

/** Parses typed kg ("82,4" or "82.4"); null unless it's within the bounds. */
export function parseKg(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < WEIGHT_MIN_KG || n > WEIGHT_MAX_KG) return null;
  return Math.round(n * 10) / 10;
}
