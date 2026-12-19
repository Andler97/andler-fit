import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { fastingTimes, parseHHMM, type Clock } from '@/lib/fasting';
import { supabase } from '@/lib/supabase';
import type { FastingSettings } from '@/types/db';

// Imported from the root layout so it is registered before any notification can arrive.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const WORKOUT_ALERT_ID = 'workout-alert';
const WORKOUT_CHANNEL_ID = 'workout';
const FASTING_START_ID = 'fasting-window-start';
const FASTING_END_ID = 'fasting-window-end';
const FASTING_KETOSIS_ID = 'fasting-ketosis';
const FASTING_CHANNEL_ID = 'fasting';
/** The settings (and user) this device's reminders were last scheduled from; see `syncFastingNotifications`. */
const SCHEDULED_KEY = 'andlerfit:fasting-reminders';

const signature = (s: FastingSettings) =>
  JSON.stringify([s.user_id, s.enabled, s.eating_window_start, s.eating_window_minutes, s.notify_start, s.notify_end]);

export type ScheduleResult = 'scheduled' | 'disabled' | 'denied' | 'unsupported';

// Android 8+ delivers notifications only through a channel, and Android 13+ won't even show
// the permission prompt until one exists, so create it before asking.
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(FASTING_CHANNEL_ID, {
    name: 'Fasting reminders',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  await ensureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

/** Workout pings are scheduled and taken back in the order asked, so a quick away-and-back never leaves one set. */
let workoutQueue: Promise<void> = Promise.resolve();
const queued = (fn: () => Promise<void>) =>
  (workoutQueue = workoutQueue.then(() => fn().catch(() => undefined))); // a missed ping is not worth an error

const cancelWorkoutAlertNow = async () => {
  await Notifications.cancelScheduledNotificationAsync(WORKOUT_ALERT_ID).catch(() => undefined);
  await Notifications.dismissNotificationAsync(WORKOUT_ALERT_ID).catch(() => undefined);
};

/**
 * Pings when a rest or a hold ends while the workout logger isn't on screen (the logger schedules it when the app
 * goes to the background or the logger closes, and cancels it when it's back). Only with notifications already
 * allowed: it never asks. Failures are ignored; the workout itself never depends on it.
 */
export function scheduleWorkoutAlert(alert: { at: number; title: string; body: string } | null): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  return queued(async () => {
    await cancelWorkoutAlertNow();
    if (!alert || alert.at < Date.now() + 2000) return;
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(WORKOUT_CHANNEL_ID, {
        name: 'Workout timers',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    await Notifications.scheduleNotificationAsync({
      identifier: WORKOUT_ALERT_ID,
      content: { title: alert.title, body: alert.body, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(alert.at), channelId: WORKOUT_CHANNEL_ID },
    });
  });
}

/** Takes back a pending workout ping, and clears one that already showed. */
export function cancelWorkoutAlert(): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  return queued(cancelWorkoutAlertNow);
}

export async function cancelFastingNotifications(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(FASTING_START_ID).catch(() => undefined);
  await Notifications.cancelScheduledNotificationAsync(FASTING_END_ID).catch(() => undefined);
  await Notifications.cancelScheduledNotificationAsync(FASTING_KETOSIS_ID).catch(() => undefined);
  await AsyncStorage.removeItem(SCHEDULED_KEY).catch(() => undefined);
}

/**
 * Brings this device's fasting reminders in line with the signed-in user's saved settings (null: signed out, so
 * none). Runs at launch and on every sign-in and sign-out, so reminders come back after a reinstall, on a new
 * phone or after signing out and in, and stop for whoever signs out. It never asks for permission (only Save
 * does), and keeps what's scheduled when the settings can't be read (offline).
 */
export async function syncFastingNotifications(uid: string | null): Promise<void> {
  if (Platform.OS === 'web') return;
  if (!uid) return cancelFastingNotifications();
  const { data, error } = await supabase.from('fasting_settings').select('*').eq('user_id', uid).maybeSingle();
  if (error) return;
  const settings = data as FastingSettings | null;
  if (!settings?.enabled || (!settings.notify_start && !settings.notify_end)) return cancelFastingNotifications();
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  const [stored, queued] = await Promise.all([
    AsyncStorage.getItem(SCHEDULED_KEY),
    Notifications.getAllScheduledNotificationsAsync(),
  ]);
  const ids = new Set(queued.map((n) => n.identifier));
  const expected = [settings.notify_start ? FASTING_START_ID : null, settings.notify_end ? FASTING_END_ID : null];
  if (stored === signature(settings) && expected.every((id) => id == null || ids.has(id))) return;
  await scheduleFastingNotifications(settings);
}

export async function scheduleFastingNotifications(settings: FastingSettings): Promise<ScheduleResult> {
  if (Platform.OS === 'web') return 'unsupported';
  await cancelFastingNotifications();
  if (!settings.enabled || (!settings.notify_start && !settings.notify_end)) return 'disabled';
  const start = parseHHMM(settings.eating_window_start);
  if (!start) throw new Error(`Invalid eating window start "${settings.eating_window_start}"`);
  if (!(await ensureNotificationPermissions())) return 'denied';

  const times = fastingTimes(start, settings.eating_window_minutes);
  const daily = (t: Clock) => ({
    type: Notifications.SchedulableTriggerInputTypes.DAILY,
    hour: t.hour,
    minute: t.minute,
    channelId: FASTING_CHANNEL_ID,
  } as const);

  if (settings.notify_start) {
    await Notifications.scheduleNotificationAsync({
      identifier: FASTING_START_ID,
      content: { title: 'Eating window open', body: 'Your eating window has started. Time to refuel.' },
      trigger: daily(start),
    });
  }
  if (settings.notify_end) {
    await Notifications.scheduleNotificationAsync({
      identifier: FASTING_END_ID,
      content: { title: 'Fasting starts now', body: 'Eating window closed. Fasting begins.' },
      trigger: daily(times.eatingEnd),
    });
    // Encouragement at the ~12 h mark of the fast; worded as approximate, not a medical claim.
    if (times.ketosis) {
      await Notifications.scheduleNotificationAsync({
        identifier: FASTING_KETOSIS_ID,
        content: {
          title: '🔥 Fat-burning mode 💪',
          body: 'About 12 hours fasted — your body is shifting toward burning fat. Keep going!',
        },
        trigger: daily(times.ketosis),
      });
    }
  }

  await AsyncStorage.setItem(SCHEDULED_KEY, signature(settings)).catch(() => undefined);

  if (__DEV__) {
    const queued = await Notifications.getAllScheduledNotificationsAsync();
    console.log(
      '[notifications] scheduled:',
      JSON.stringify(queued.map((n) => ({ id: n.identifier, trigger: n.trigger }))),
    );
  }
  return 'scheduled';
}
