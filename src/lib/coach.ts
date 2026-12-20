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

/**
 * The diary for today. `tipsOn`: whether the user gets the daily tip (off: the last line points to it). `steps`:
 * today's count from the iPhone and the step goal, when the user shows steps.
 */
export function todayLines({
  kcal,
  target,
  protein,
  proteinTarget,
  entries,
  hour,
  tipsOn = true,
  steps = null,
}: {
  kcal: number;
  target: number | null;
  protein: number;
  proteinTarget: number | null;
  entries: number;
  hour: number;
  tipsOn?: boolean;
  steps?: { count: number; goal: number } | null;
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
  if (steps) {
    // Rounded to the hundred, so the line doesn't change with every few steps while it's showing.
    const left = steps.goal - steps.count;
    lines.push(
      left <= 0
        ? { id: 'today.stepsDone', text: 'Step goal done. That’s a lot of road under your boots!', pose: 'cheer' }
        : left < 1000
          ? { id: 'today.stepsClose', text: 'Under 1,000 steps to your goal. One more lap of the block!', pose: 'point' }
          : {
              id: 'today.steps',
              text: `About ${fmt(Math.ceil(left / 100) * 100)} steps to your goal. A brisk 10-minute walk is roughly 1,000.`,
              pose: 'point',
            },
    );
  }
  const discover: CoachLine[] = tipsOn
    ? []
    : [{ id: 'tip.dailyTips', text: 'Want a health tip a day? Switch on Daily tips in Profile.', pose: 'point' }];
  return [...lines, ...TODAY_TIPS, ...discover];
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
    if (!validStart || !at) return { id: 'fasting.badTime', text: 'Pick when your eating window starts.', pose: 'point' };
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

const WEIGHT_TIPS: CoachLine[] = [
  { id: 'tip.weighTime', text: 'Weigh in at the same time each day. A kilo up or down overnight is mostly water.', pose: 'idle' },
  { id: 'tip.trend', text: 'The bold line is your trend: it smooths out the daily noise. Watch it, not single days.', pose: 'point' },
  { id: 'tip.editWeight', text: 'Tap a weigh-in in the list to fix or delete it.', pose: 'point' },
];

const kg1 = (n: number) => Math.abs(n).toFixed(1);

/** The weight log. `rate` and `planned` are kg a week (negative is a loss); `planned` is 0 for recomp. */
export function weightLines({
  count,
  daysSinceLast,
  rate,
  planned,
  reached,
}: {
  count: number;
  daysSinceLast: number | null;
  rate: number | null;
  planned: number | null;
  reached: boolean;
}): CoachLine[] {
  const first = ((): CoachLine => {
    if (count === 0) {
      return {
        id: 'weight.none',
        text: 'Log your first weigh-in. Mornings work best: after the bathroom, before breakfast.',
        pose: 'point',
      };
    }
    if (reached) return { id: 'weight.reached', text: 'Target reached! Set a new goal in Profile when you’re ready.', pose: 'cheer' };
    if (daysSinceLast != null && daysSinceLast >= 7) {
      return {
        id: 'weight.stale',
        text: `Last weigh-in was ${daysSinceLast} days ago. Hop on the scale and keep the trend honest.`,
        pose: 'point',
      };
    }
    if (rate == null || planned == null) {
      return { id: 'weight.more', text: 'A few more weigh-ins over a week and I’ll show your weekly pace.', pose: 'idle' };
    }
    const r = kg1(rate);
    if (planned === 0) {
      return Math.abs(rate) <= 0.15
        ? { id: 'weight.steady', text: 'Weight’s holding steady: that’s the plan. Training does the rest.', pose: 'cheer' }
        : {
            id: 'weight.drift',
            text: `Drifting ${rate > 0 ? 'up' : 'down'} ${r} kg a week. Nudge your portions to hold steady.`,
            pose: 'idle',
          };
    }
    const losing = planned < 0;
    const ratio = rate / planned;
    if (Math.abs(rate) < 0.1) {
      return losing
        ? { id: 'weight.flatLose', text: 'Trend’s flat. Log everything for a week: drinks and snacks add up fast.', pose: 'idle' }
        : { id: 'weight.flatGain', text: 'Trend’s flat. Add a snack a day: nuts, yogurt or a shake.', pose: 'point' };
    }
    if (ratio < 0) {
      return losing
        ? { id: 'weight.upWhileLosing', text: 'Trend’s heading up. Check the log for extras and get back on route.', pose: 'idle' }
        : { id: 'weight.downWhileGaining', text: 'Trend’s heading down. You need a surplus to build: eat a bit more.', pose: 'point' };
    }
    if (ratio < 0.5) {
      return losing
        ? { id: 'weight.slowLose', text: `Down ${r} kg a week, slower than planned. Steady wins: tighten the portions a little.`, pose: 'idle' }
        : { id: 'weight.slowGain', text: `Up ${r} kg a week, slower than planned. Add a snack to fuel the build.`, pose: 'point' };
    }
    if (ratio > 1.6) {
      return losing
        ? { id: 'weight.fastLose', text: `Down ${r} kg a week, faster than planned. Keep protein up so the muscle stays.`, pose: 'point' }
        : { id: 'weight.fastGain', text: `Up ${r} kg a week, faster than planned. Trim a snack to keep it lean.`, pose: 'idle' };
    }
    return losing
      ? { id: 'weight.onLose', text: `Down ${r} kg a week: right on pace. Steady throttle!`, pose: 'cheer' }
      : { id: 'weight.onGain', text: `Up ${r} kg a week: right on pace for your bulk.`, pose: 'cheer' };
  })();
  return [first, ...WEIGHT_TIPS];
}

const TRAINING_TIPS: CoachLine[] = [
  { id: 'tip.lastTime', text: 'I set every set’s target from last time. One more rep than last time is a win.', pose: 'point' },
  { id: 'tip.swap', text: 'Machine taken? Tap the swap icon on an exercise to trade it for one that fits.', pose: 'point' },
  { id: 'tip.blocks', text: 'Every 4 weeks the exercises change. Same plan, fresh moves.', pose: 'idle' },
  { id: 'tip.form', text: 'Form first, weight second. Tap “How to” on any exercise.', pose: 'point' },
];

/** The Training tab. */
export function trainingLines({
  hasPlan,
  done,
  target,
  next,
  open,
}: {
  hasPlan: boolean;
  done: number;
  target: number;
  /** The next workout's title. */
  next: string | null;
  /** The title of a workout that's started and not finished. */
  open?: string | null;
}): CoachLine[] {
  const first = ((): CoachLine => {
    if (!hasPlan) {
      return { id: 'training.setup', text: 'Tell me your days and your gear, and I’ll build your week.', pose: 'point' };
    }
    if (open) {
      return { id: 'training.open', text: `${open} is still open. Jump back in, or finish it to save your sets.`, pose: 'point' };
    }
    if (done === 0) {
      return { id: 'training.weekStart', text: `New week, fresh legs. ${next ?? 'Your workout'} is ready when you are.`, pose: 'wave' };
    }
    if (done < target) {
      return { id: 'training.partway', text: `${done} down, ${target - done} to go this week. Keep the throttle open!`, pose: 'cheer' };
    }
    return { id: 'training.weekDone', text: `${done} of ${target} this week: full tank! Rest days build muscle too.`, pose: 'cheer' };
  })();
  return [first, ...TRAINING_TIPS];
}

/** After a workout is saved. `improved`: exercises that beat last time. */
export function workoutDoneLines({
  improved,
  sets,
  bests = 0,
}: {
  improved: number;
  sets: number;
  /** Exercises with a new best today. */
  bests?: number;
}): CoachLine[] {
  const first: CoachLine =
    bests > 0
      ? {
          id: 'workout.best',
          text: `${bests === 1 ? 'A new best' : `${bests} new bests`} today. You just outrode yourself!`,
          pose: 'cheer',
        }
      : improved > 0
        ? {
            id: 'workout.improved',
            text: `${improved} ${improved === 1 ? 'exercise' : 'exercises'} up on last time. That’s how it’s done!`,
            pose: 'cheer',
          }
        : { id: 'workout.done', text: `${sets} ${sets === 1 ? 'set' : 'sets'} in the bag. Short ride, big thrill!`, pose: 'cheer' };
  return [
    first,
    { id: 'workout.refuel', text: 'Refuel with some protein in the next few hours, and log it on Today.', pose: 'point' },
  ];
}
