// Healthy tips (board pillar 7: "Scheduled tips, for example sauna, hydration, sleep and recovery"; "Tips push with
// random advice"): which tip a user gets on which day, and when it's delivered. Pure, no imports, so
// docs/tips/check.mjs can test it; loading and scheduling live in src/lib/tips.ts.
//
// The order is a deal, not a dice roll: every tip once before any repeats, one category after another (never two
// sleep tips in a row), shuffled per user. It runs from a fixed day, so a day's tip never changes while the list
// stays the same: a rescheduled reminder and the tip shown in the app agree.

export const TIP_CATEGORIES = ['hydration', 'sleep', 'recovery', 'sauna'] as const;
export type TipCategory = (typeof TIP_CATEGORIES)[number];

export interface Tip {
  id: string;
  slug: string;
  category: TipCategory;
  title: string;
  body: string;
}

export const TIP_LABEL: Record<TipCategory, string> = {
  hydration: 'Hydration',
  sleep: 'Sleep',
  recovery: 'Recovery',
  sauna: 'Sauna',
};

/** In front of the notification's title, so the lock screen says what kind of tip it is. */
export const TIP_EMOJI: Record<TipCategory, string> = {
  hydration: '💧',
  sleep: '🌙',
  recovery: '🔋',
  sauna: '🧖',
};

/**
 * How many days of tips the phone keeps queued (one notification each). iOS keeps at most 64 pending per app; the
 * fasting reminders take 3 and a workout ping 1. Opening the app tops the queue back up.
 */
export const TIP_DAYS_AHEAD = 28;

export const isTipCategory = (v: unknown): v is TipCategory =>
  typeof v === 'string' && (TIP_CATEGORIES as readonly string[]).includes(v);

// FNV-1a: a stable 32-bit number from a string.
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// mulberry32: a small seeded generator, so the same user and cycle always shuffle the same way.
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 0, 1);

/** Days from 1 Jan 2026 to a local date 'YYYY-MM-DD' (0 before it). Calendar arithmetic, so DST can't shift it. */
export function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.max(0, Math.round((Date.UTC(y, m - 1, d) - START) / DAY_MS));
}

/** Where the previous cycle ended: its last category, and the last three tips it dealt from each category. */
type Tail = { category: string; recentOf: Map<string, string[]> };

/**
 * One cycle: every tip once. Each category is a shuffled pile; a round deals one tip from every pile that has some
 * left, in a shuffled order whose first category differs from the one before it. The three tips a pile ended on
 * last cycle aren't among the first two it deals, so a tip doesn't come back within a week of its last showing.
 */
function deal(tips: Tip[], uid: string, cycle: number, tail: Tail | null): { cards: Tip[]; tail: Tail } {
  const rand = random(hash(`${uid}:${cycle}`));
  const byCategory = new Map<string, Tip[]>();
  for (const t of [...tips].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))) {
    byCategory.set(t.category, [...(byCategory.get(t.category) ?? []), t]);
  }
  const categories = [...byCategory.keys()].sort();
  const piles = new Map<string, Tip[]>();
  for (const c of categories) {
    // Dealt from the end of the array, so the first two to go are the last two.
    const pile = shuffle(byCategory.get(c) ?? [], rand);
    const recent = tail?.recentOf.get(c) ?? [];
    for (let i = pile.length - 1; i >= Math.max(0, pile.length - 2); i--) {
      if (!recent.includes(pile[i].slug)) continue;
      const later = pile.flatMap((t, j) => (j < pile.length - 2 && !recent.includes(t.slug) ? [j] : []));
      if (!later.length) break;
      const j = later[Math.floor(rand() * later.length)];
      [pile[i], pile[j]] = [pile[j], pile[i]];
    }
    piles.set(c, pile);
  }
  const cards: Tip[] = [];
  const recentOf = new Map<string, string[]>();
  let previous = tail?.category ?? null;
  while (cards.length < tips.length) {
    const round = shuffle(
      categories.filter((c) => (piles.get(c)?.length ?? 0) > 0),
      rand,
    );
    if (round.length > 1 && round[0] === previous) [round[0], round[1]] = [round[1], round[0]];
    for (const c of round) {
      const t = piles.get(c)!.pop()!;
      cards.push(t);
      recentOf.set(c, [...(recentOf.get(c) ?? []), t.slug].slice(-3));
    }
    previous = round[round.length - 1];
  }
  return { cards, tail: { category: previous ?? '', recentOf } };
}

/** The tip for each of `days` (see `dayNumber`) for this user. Empty when there are no tips. */
export function tipsForDays(tips: Tip[], uid: string, days: number[]): Tip[] {
  if (!tips.length || !days.length) return [];
  const n = tips.length;
  const lastCycle = Math.floor(Math.max(...days) / n);
  const cycles: Tip[][] = [];
  let tail: Tail | null = null;
  // From the first cycle on, so each cycle starts where the one before it really ended (a few hundred tips a year).
  for (let c = 0; c <= lastCycle; c++) {
    const dealt: { cards: Tip[]; tail: Tail } = deal(tips, uid, c, tail);
    cycles.push(dealt.cards);
    tail = dealt.tail;
  }
  return days.map((d) => cycles[Math.floor(d / n)][d % n]);
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 'HH:MM' or 'HH:MM:SS' (Postgres `time`) → hour and minute, or null. */
export function parseTipTime(time: string | null | undefined): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time ?? '');
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}

export const fmtTipTime = (t: { hour: number; minute: number }) => `${pad(t.hour)}:${pad(t.minute)}`;

export type TipSlot = { day: string; at: Date };

/**
 * The next `count` deliveries: one a day at `time` on the phone's clock, starting today unless that's under a
 * minute away or past. Built per day from the local date, so a DST change keeps the time on the clock.
 */
export function tipSlots(now: Date, time: string, count = TIP_DAYS_AHEAD): TipSlot[] {
  const t = parseTipTime(time);
  if (!t) return [];
  const slots: TipSlot[] = [];
  for (let i = 0; slots.length < count && i <= count; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, t.hour, t.minute, 0, 0);
    if (at.getTime() <= now.getTime() + 60_000) continue;
    slots.push({ day: localDay(at), at });
  }
  return slots;
}

/** One notification per day, named after it, so a day is never queued twice. */
export const tipId = (day: string) => `tip-${day}`;
export const isTipId = (id: string) => /^tip-\d{4}-\d{2}-\d{2}$/.test(id);

/** Changes when any tip is added, hidden or reworded. */
export function tipsContentKey(tips: Tip[]): string {
  const text = tips
    .map((t) => [t.slug, t.category, t.title, t.body].join('\u0001'))
    .sort()
    .join('\u0002');
  return `${tips.length}:${hash(text).toString(36)}`;
}

/**
 * What to change on the phone. `fresh`: the queue was built from these settings and tips, so only the days that are
 * missing get added (and any stray one taken back); otherwise everything queued goes and the wanted days are queued
 * again.
 */
export function planTips({
  wanted,
  queued,
  fresh,
}: {
  wanted: string[];
  queued: string[];
  fresh: boolean;
}): { cancel: string[]; schedule: string[] } {
  if (!fresh) return { cancel: [...queued], schedule: [...wanted] };
  const want = new Set(wanted);
  const have = new Set(queued);
  return { cancel: queued.filter((id) => !want.has(id)), schedule: wanted.filter((id) => !have.has(id)) };
}

export function tipNotification(t: Tip): { title: string; body: string } {
  return { title: `${TIP_EMOJI[t.category]} ${t.title}`, body: t.body };
}
