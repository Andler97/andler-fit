// Healthy tips: loading the advice database (public.tips), the user's choice (profiles.tips_enabled / tips_time)
// and the daily notifications on this phone. Which tip goes on which day is in src/lib/tips-core.ts.
//
// Tips are local notifications, queued for the next TIP_DAYS_AHEAD days and topped up whenever the app comes to the
// foreground: they work offline and in Expo Go, where remote push doesn't (the board's later "push fan-out" needs
// push credentials, so an Apple Developer account).

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import {
  dayNumber,
  isTipCategory,
  isTipId,
  parseTipTime,
  planTips,
  tipId,
  tipNotification,
  tipsContentKey,
  tipSlots,
  tipsForDays,
  type Tip,
} from '@/lib/tips-core';

const TIPS_CHANNEL_ID = 'tips';
/** The last list read from the server, so tips can be queued offline. Public content. */
const CACHE_KEY = 'andlerfit:tips';
/** The settings and tips this phone's queue was built from (see `syncTipNotifications`). */
const QUEUED_KEY = 'andlerfit:tip-reminders';

export interface TipSettings {
  enabled: boolean;
  /** Local time of day, 'HH:MM' or 'HH:MM:SS'. */
  time: string;
}

export type TipsResult = 'scheduled' | 'disabled' | 'denied' | 'unsupported' | 'unavailable';

function clean(rows: unknown): Tip[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (r): r is Tip =>
      r != null &&
      typeof r.id === 'string' &&
      typeof r.slug === 'string' &&
      isTipCategory(r.category) &&
      typeof r.title === 'string' &&
      typeof r.body === 'string',
  );
}

async function cachedTips(): Promise<Tip[]> {
  const raw = await AsyncStorage.getItem(CACHE_KEY).catch(() => null);
  if (!raw) return [];
  try {
    return clean(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** Every published tip, from the server or, offline, the last copy this phone saw. Throws if there's neither. */
export async function loadTips(): Promise<Tip[]> {
  const { data, error } = await supabase
    .from('tips')
    .select('id, slug, category, title, body')
    .eq('is_public', true)
    .order('slug');
  const tips = error ? [] : clean(data);
  if (tips.length) {
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(tips)).catch(() => undefined);
    return tips;
  }
  const cached = await cachedTips();
  if (cached.length) return cached;
  if (error) throw error;
  return [];
}

export async function saveTipSettings(uid: string, settings: TipSettings): Promise<void> {
  const t = parseTipTime(settings.time);
  if (!t) throw new Error(`Invalid tip time "${settings.time}"`);
  const pad = (n: number) => String(n).padStart(2, '0');
  const { error } = await supabase
    .from('profiles')
    .update({ tips_enabled: settings.enabled, tips_time: `${pad(t.hour)}:${pad(t.minute)}:00` })
    .eq('id', uid);
  if (error) throw error;
}

// Android 8+ shows notifications only through a channel, and Android 13+ asks for permission only once one exists.
async function ensureTipsChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(TIPS_CHANNEL_ID, {
    name: 'Daily tips',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/** Asks for notification permission if it hasn't been answered yet (only when the user switches tips on). */
export async function allowTipNotifications(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await ensureTipsChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Whether tips can show on this phone right now, without asking. */
export async function tipPermission(): Promise<'granted' | 'blocked' | 'unsupported'> {
  if (Platform.OS === 'web') return 'unsupported';
  const p = await Notifications.getPermissionsAsync().catch(() => null);
  return p?.granted ? 'granted' : 'blocked';
}

// Everything that touches the queue runs one call at a time, in the order asked: the launch sync, a foreground
// top-up and a change in Profile can overlap.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function cancelQueuedTips(): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  for (const n of all) {
    if (isTipId(n.identifier)) await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => undefined);
  }
  await AsyncStorage.removeItem(QUEUED_KEY).catch(() => undefined);
}

/** Takes back every queued tip on this phone (sign-out, account deletion). */
export function cancelTipNotifications(): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  return serial(cancelQueuedTips);
}

type Queued = { settings: string; content: string };

/**
 * Brings this phone's queued tips in line with the signed-in user's choice (null user: signed out, so none). Runs at
 * launch, on sign-in and sign-out, whenever the app comes back to the foreground and after a change in Profile. It
 * never asks for permission, and it's cheap when the queue is already full: the tips are read (from the server, or
 * the copy on the phone offline) only when a day is missing, the settings changed or nothing was queued yet.
 */
export function syncTipNotifications(uid: string | null, settings: TipSettings | null): Promise<TipsResult> {
  if (Platform.OS === 'web') return Promise.resolve('unsupported');
  return serial(async (): Promise<TipsResult> => {
    if (!uid || !settings?.enabled) {
      await cancelQueuedTips();
      return 'disabled';
    }
    const t = parseTipTime(settings.time);
    if (!t) return 'unavailable';
    if (!(await Notifications.getPermissionsAsync()).granted) return 'denied';

    const slots = tipSlots(new Date(), settings.time);
    const wanted = slots.map((s) => tipId(s.day));
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    // A new time zone moves every delivery, so it counts as a change of settings.
    const settingsKey = JSON.stringify([uid, t.hour, t.minute, zone]);
    const [raw, all] = await Promise.all([
      AsyncStorage.getItem(QUEUED_KEY).catch(() => null),
      Notifications.getAllScheduledNotificationsAsync(),
    ]);
    let stored: Queued | null = null;
    try {
      stored = raw ? (JSON.parse(raw) as Queued) : null;
    } catch {
      stored = null;
    }
    const queued = all.map((n) => n.identifier).filter(isTipId);
    const have = new Set(queued);
    if (stored?.settings === settingsKey && wanted.every((id) => have.has(id))) return 'scheduled';

    const tips = await loadTips().catch(() => [] as Tip[]);
    if (!tips.length) return 'unavailable'; // keep whatever is queued
    const content = tipsContentKey(tips);
    const plan = planTips({ wanted, queued, fresh: stored?.settings === settingsKey && stored?.content === content });
    const picks = tipsForDays(tips, uid, slots.map((s) => dayNumber(s.day)));
    const byId = new Map(slots.map((s, i) => [tipId(s.day), { at: s.at, tip: picks[i] }]));

    // A half-done rebuild must not pass for a finished one: forget the old state first, record the new one last.
    if (!plan.cancel.length && !plan.schedule.length) {
      await AsyncStorage.setItem(QUEUED_KEY, JSON.stringify({ settings: settingsKey, content })).catch(() => undefined);
      return 'scheduled';
    }
    await AsyncStorage.removeItem(QUEUED_KEY).catch(() => undefined);
    for (const id of plan.cancel) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
    await ensureTipsChannel();
    for (const id of plan.schedule) {
      const slot = byId.get(id);
      if (!slot?.tip) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: { ...tipNotification(slot.tip), data: { kind: 'tip', slug: slot.tip.slug } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: slot.at, channelId: TIPS_CHANNEL_ID },
      });
    }
    await AsyncStorage.setItem(QUEUED_KEY, JSON.stringify({ settings: settingsKey, content })).catch(() => undefined);
    return 'scheduled';
  });
}
