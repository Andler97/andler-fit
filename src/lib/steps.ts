import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pedometer } from 'expo-sensors';
import { Platform } from 'react-native';
import { STEP_GOAL, cleanGoal, stepWeek, stepWindow } from '@/lib/steps-core';

// The iPhone's step count (src/lib/steps-core.ts says why it's this and not Apple Health). Core Motion answers for
// any span of the last 7 days and sends live updates while the app is open; nothing here is stored on a server. The
// goal and the "hide steps" choice are kept on the phone per user (deleting the account clears every `andlerfit:`
// key).

/** `ask`: never asked; `blocked`: refused, or Motion & Fitness is off for the phone or the app (Settings fixes it). */
export type StepAccess = 'granted' | 'ask' | 'blocked';

/**
 * Whether this phone can count steps for the app. iOS only: Android keeps no step history without Health Connect
 * (a dev build), and web has no sensor.
 */
export async function stepsAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  return Pedometer.isAvailableAsync().catch(() => false);
}

function accessOf(p: { granted: boolean; status: string }): StepAccess {
  return p.granted ? 'granted' : p.status === 'undetermined' ? 'ask' : 'blocked';
}

/** The motion permission, without asking. */
export async function stepAccess(): Promise<StepAccess> {
  return accessOf(await Pedometer.getPermissionsAsync());
}

/** Shows the system prompt if it was never answered; only on a tap that asks for steps. */
export async function askStepAccess(): Promise<StepAccess> {
  return accessOf(await Pedometer.requestPermissionsAsync());
}

/** Steps on each of the last 7 days (today until `now`), by local day. */
export async function readStepWeek(today: string, now: Date): Promise<Record<string, number>> {
  const days = stepWeek(today);
  const counts = await Promise.all(
    days.map(async (day) => {
      const span = stepWindow(day, now);
      if (!span) return 0;
      const { steps } = await Pedometer.getStepCountAsync(span.start, span.end);
      return Math.max(0, Math.round(steps));
    }),
  );
  return Object.fromEntries(days.map((day, i) => [day, counts[i]]));
}

/**
 * Live steps since the call (Core Motion sends a running total every few seconds while the phone moves; nothing
 * arrives in the background). Remove the subscription when the screen goes away.
 */
export function watchSteps(onSteps: (steps: number) => void): { remove: () => void } {
  return Pedometer.watchStepCount(({ steps }) => onSteps(Math.max(0, Math.round(steps))));
}

export type StepPrefs = { goal: number; hidden: boolean };

const goalKey = (uid: string) => `andlerfit:step-goal:${uid}`;
const hiddenKey = (uid: string) => `andlerfit:steps-hidden:${uid}`;

/** The user's step goal and whether they hid steps; defaults when nothing is saved (or storage fails). */
export async function loadStepPrefs(uid: string): Promise<StepPrefs> {
  try {
    const [[, goal], [, hidden]] = await AsyncStorage.multiGet([goalKey(uid), hiddenKey(uid)]);
    return { goal: goal == null ? STEP_GOAL.fallback : cleanGoal(goal), hidden: hidden === '1' };
  } catch {
    return { goal: STEP_GOAL.fallback, hidden: false };
  }
}

export async function saveStepGoal(uid: string, goal: number): Promise<void> {
  await AsyncStorage.setItem(goalKey(uid), String(cleanGoal(goal)));
}

export async function saveStepsHidden(uid: string, hidden: boolean): Promise<void> {
  if (hidden) await AsyncStorage.setItem(hiddenKey(uid), '1');
  else await AsyncStorage.removeItem(hiddenKey(uid));
}
