/** A local time of day. */
export type Clock = { hour: number; minute: number };

const DAY_MINUTES = 24 * 60;

/**
 * How long into a fast the "fat-burning" checkpoint sits. It's an approximate, encouraging milestone (the body
 * leans more on fat after roughly half a day without food), not a medical threshold.
 */
export const KETOSIS_AFTER_MINUTES = 12 * 60;

/** Parses "H:MM"/"HH:MM"(:SS) into a valid 24h time, or null. */
export function parseHHMM(value: string): Clock | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!m) return null;
  const hour = parseInt(m[1], 10);
  const minute = parseInt(m[2], 10);
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

function clockAt(minutes: number): Clock {
  const t = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return { hour: Math.floor(t / 60), minute: t % 60 };
}

/** "08:00": 24-hour, like the eating-window input. */
export function fmtClock(t: Clock): string {
  return `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
}

/** "16 h", "23 h", "7 h 30 min". */
export function fmtDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export type FastingTimes = {
  eatingStart: Clock;
  /** Also when the fast starts. */
  eatingEnd: Clock;
  eatingMinutes: number;
  fastingMinutes: number;
  /** KETOSIS_AFTER_MINUTES into the fast; null when the fast is shorter than that. */
  ketosis: Clock | null;
};

/** The daily cycle: eat from `start` for `eatingMinutes` (wrapping past midnight), then fast until `start`. */
export function fastingTimes(start: Clock, eatingMinutes: number): FastingTimes {
  const eating = Math.max(0, Math.min(DAY_MINUTES, Math.round(eatingMinutes)));
  const end = start.hour * 60 + start.minute + eating;
  const fasting = DAY_MINUTES - eating;
  return {
    eatingStart: start,
    eatingEnd: clockAt(end),
    eatingMinutes: eating,
    fastingMinutes: fasting,
    ketosis: fasting > KETOSIS_AFTER_MINUTES ? clockAt(end + KETOSIS_AFTER_MINUTES) : null,
  };
}

export type FastingPhase = {
  phase: 'eating' | 'fasting';
  /** Minutes since the current phase started. */
  elapsedMinutes: number;
  /** Minutes until it ends. */
  remainingMinutes: number;
  /** Length of a whole fast (the day minus the eating window). */
  fastingMinutes: number;
  /** When the current phase ends. */
  endsAt: Clock;
};

/** Where `now` falls in the daily cycle: inside the eating window, or how far into today's fast. */
export function fastingNow(start: Clock, eatingMinutes: number, now: Date = new Date()): FastingPhase {
  const eating = Math.max(0, Math.min(DAY_MINUTES, Math.round(eatingMinutes)));
  const open = start.hour * 60 + start.minute;
  const minute = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const sinceOpen = (((minute - open) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  const fasting = DAY_MINUTES - eating;
  if (sinceOpen < eating) {
    return {
      phase: 'eating',
      elapsedMinutes: sinceOpen,
      remainingMinutes: eating - sinceOpen,
      fastingMinutes: fasting,
      endsAt: clockAt(open + eating),
    };
  }
  return {
    phase: 'fasting',
    elapsedMinutes: sinceOpen - eating,
    remainingMinutes: DAY_MINUTES - sinceOpen,
    fastingMinutes: fasting,
    endsAt: clockAt(open),
  };
}

/** "13:42": hours and minutes, for the gauge readout. */
export function fmtHM(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
