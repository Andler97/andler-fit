export function todayLocalISO(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** A 'YYYY-MM-DD' local calendar date (route params, `logged_on`). */
export function isISODate(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && fromISODate(v) != null;
}

/** The local date for 'YYYY-MM-DD', at noon so DST shifts never move it to another day. */
export function fromISODate(iso: string): Date | null {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

export function addDays(iso: string, days: number): string {
  const d = fromISODate(iso) ?? new Date();
  d.setDate(d.getDate() + days);
  return todayLocalISO(d);
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Short weekday names, Sunday first (`Date.getDay()` order). */
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Diary header parts: `rel` is Today / Yesterday / Tomorrow, else the short weekday; `date` is "21 Nov"
 * (with the year when it isn't this year). English only until i18n lands.
 */
export function dayLabel(iso: string, today = todayLocalISO()): { rel: string; date: string; relative: boolean } {
  const d = fromISODate(iso) ?? new Date();
  const t = fromISODate(today) ?? new Date();
  const rel =
    iso === today ? 'Today' : iso === addDays(today, -1) ? 'Yesterday' : iso === addDays(today, 1) ? 'Tomorrow' : null;
  const year = d.getFullYear() !== t.getFullYear() ? ` ${d.getFullYear()}` : '';
  return {
    rel: rel ?? WEEKDAYS[d.getDay()],
    date: `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}${year}`,
    relative: rel != null,
  };
}

/** "Yesterday, 20 Nov", "Wed, 18 Nov". */
export function dayTitle(iso: string, today = todayLocalISO()): string {
  const l = dayLabel(iso, today);
  return `${l.rel}, ${l.date}`;
}

/** "today", "yesterday", "tomorrow", or "18 Nov", for sentences ("Remove X from …?"). */
export function dayPhrase(iso: string, today = todayLocalISO()): string {
  const l = dayLabel(iso, today);
  return l.relative ? l.rel.toLowerCase() : l.date;
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export function mealForNow(d: Date = new Date()): MealSlot {
  const h = d.getHours();
  if (h < 11) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 21) return 'dinner';
  return 'snack';
}
