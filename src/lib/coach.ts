// What the mascots say (owner, 2026-12-18: "The mascots should guide and encourage the user"). Pure functions
// of the screen's data, so the copy can be reviewed and changed in one place. Each returns the lines in order:
// the first fits the moment, tapping the mascot moves to the next (app tips and habits). Tone: short, upbeat,
// rider talk (Andler Riders: "Short rides. Big thrills."), never shaming, no medical claims.

import { fmtDuration, KETOSIS_AFTER_MINUTES, type FastingPhase } from '@/lib/fasting';

export type Pose = 'idle' | 'wave' | 'cheer' | 'point';

/** `id` names the situation (the text may change with the numbers); the bubble goes back to line 1 when it changes. */
export type CoachLine = { id: string; text: string; pose: Pose };

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

const TODAY_TIPS: CoachLine[] = [
  { id: 'tip.addFood', text: 'Tap a meal card to add food to it. Swipe an entry left to delete it.', pose: 'point' },
  { id: 'tip.datePicker', text: 'Long-press the date to jump to any day.', pose: 'point' },
  { id: 'tip.water', text: 'A glass of water before each meal: an easy win with zero calories.', pose: 'idle' },
];

/** The diary for today. */
export function todayLines({
  kcal,
  target,
  protein,
  proteinTarget,
  entries,
  hour,
}: {
  kcal: number;
  target: number | null;
  protein: number;
  proteinTarget: number | null;
  entries: number;
  hour: number;
}): CoachLine[] {
  const lines: CoachLine[] = [];
  if (!target) {
    lines.push({ id: 'today.noGoal', text: 'Set your goal in Profile and I’ll keep score for you.', pose: 'point' });
  } else if (entries === 0) {
    if (hour < 11) {
      lines.push({ id: 'today.morning', text: 'Morning, rider! Log breakfast and I’ll keep score.', pose: 'wave' });
    } else if (hour < 16) {
      lines.push({ id: 'today.empty', text: 'Nothing logged yet. Tap a meal to add what you’ve eaten.', pose: 'point' });
    } else {
      lines.push({ id: 'today.emptyLate', text: 'Empty log so far. Add what you ate, even a rough guess helps.', pose: 'point' });
    }
  } else {
    const ratio = kcal / target;
    const left = target - kcal;
    if (ratio > 1.1) {
      lines.push({
        id: 'today.over',
        text: `${fmt(-left)} kcal over today. One day doesn’t make the trip: back on route tomorrow.`,
        pose: 'idle',
      });
    } else if (ratio >= 0.9) {
      lines.push({ id: 'today.onTarget', text: 'Right on target. That’s a clean ride!', pose: 'cheer' });
    } else if (hour >= 20 && ratio < 0.6) {
      lines.push({
        id: 'today.lowLate',
        text: `${fmt(left)} kcal left and it’s getting late. Don’t ride on an empty tank.`,
        pose: 'point',
      });
    } else if (ratio < 0.35) {
      lines.push({ id: 'today.start', text: `Good start. ${fmt(left)} kcal still in the tank.`, pose: 'wave' });
    } else {
      lines.push({ id: 'today.toGo', text: `${fmt(left)} kcal to go. Steady throttle.`, pose: 'idle' });
    }
    if (proteinTarget) {
      lines.push(
        protein >= proteinTarget * 0.9
          ? {
              id: 'today.proteinDone',
              text: `Protein covered: ${fmt(protein)} of ${fmt(proteinTarget)} g. Strong work.`,
              pose: 'cheer',
            }
          : {
              id: 'today.protein',
              text: `Protein so far: ${fmt(protein)} of ${fmt(proteinTarget)} g. Eggs, chicken, fish, yogurt or beans close the gap.`,
              pose: 'point',
            },
      );
    }
  }
  return [...lines, ...TODAY_TIPS];
}

const FASTING_TIPS: CoachLine[] = [
  { id: 'tip.save', text: 'Changes count once you tap Save: that’s when I set your reminders.', pose: 'point' },
  { id: 'tip.start16', text: 'New to fasting? 16:8 is the easiest place to start.', pose: 'idle' },
];

/** The fasting screen, live from its settings (unsaved edits included). */
export function fastingLines({
  enabled,
  validStart,
  at,
}: {
  enabled: boolean;
  validStart: boolean;
  at: FastingPhase | null;
}): CoachLine[] {
  const first = ((): CoachLine => {
    if (!enabled) {
      return {
        id: 'fasting.off',
        text: 'Pick a protocol and switch fasting on. I’ll remind you when your window opens and closes.',
        pose: 'point',
      };
    }
    if (!validStart || !at) return { id: 'fasting.badTime', text: 'Enter the start time as HH:MM, like 12:00.', pose: 'point' };
    const left = Math.ceil(at.remainingMinutes);
    if (at.phase === 'eating') {
      return {
        id: 'fasting.eating',
        text: `Eating window’s open for ${fmtDuration(left)}. Protein first, then the rest.`,
        pose: 'wave',
      };
    }
    if (left <= 60) return { id: 'fasting.almost', text: `Almost there: ${fmtDuration(left)} to go!`, pose: 'cheer' };
    if (at.fastingMinutes <= KETOSIS_AFTER_MINUTES) {
      return {
        id: 'fasting.short',
        text: `Fasting: ${fmtDuration(left)} to go. Water, tea and black coffee are fine.`,
        pose: 'idle',
      };
    }
    const toZone = Math.ceil(KETOSIS_AFTER_MINUTES - at.elapsedMinutes);
    if (toZone <= 0) return { id: 'fasting.zone', text: 'You’re in the fat-burning zone. Hold the line!', pose: 'cheer' };
    return {
      id: 'fasting.toZone',
      text: `${fmtDuration(toZone)} to the fat-burning zone. Water, tea and black coffee are fine while you fast.`,
      pose: 'idle',
    };
  })();
  return [first, ...FASTING_TIPS];
}

/** Onboarding and editing the goal. */
export function goalLines(mode: 'onboarding' | 'edit'): CoachLine[] {
  return [
    mode === 'onboarding'
      ? {
          id: 'goal.onboarding',
          text: 'Hey, I’m your riding buddy! Tell me about you and I’ll work out your daily targets.',
          pose: 'wave',
        }
      : { id: 'goal.edit', text: 'New goal? Save it and I’ll recalculate your targets.', pose: 'point' },
    { id: 'goal.optional', text: 'Target weight is optional. You can change all of this later in Profile.', pose: 'idle' },
    { id: 'goal.activity', text: 'Be honest about activity: it moves your calories more than you’d think.', pose: 'point' },
  ];
}
