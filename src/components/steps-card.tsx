import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { Button, Card, Ionicons, ProgressBar, SectionTitle, confirmAsync } from '@/components/kit';
import { StepsSheet } from '@/components/steps-sheet';
import { todayLocalISO } from '@/lib/dates';
import {
  askStepAccess,
  loadStepPrefs,
  readStepWeek,
  saveStepGoal,
  saveStepsHidden,
  stepAccess,
  stepsAvailable,
  watchSteps,
  type StepAccess,
} from '@/lib/steps';
import { STEP_GOAL, cleanGoal, fmtSteps, hasStepDay, stepStatus, stepWeek } from '@/lib/steps-core';
import { space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

export type StepsData = {
  /** Whether this phone counts steps for the app (iPhone only); null while checking. */
  available: boolean | null;
  /** The motion permission; null until checked. */
  access: StepAccess | null;
  /** The user switched steps off (Profile, or "Not now" on Today). */
  hidden: boolean;
  goal: number;
  /** Steps on each of the last 7 days, today's growing live; null until read. */
  counts: Record<string, number> | null;
  /** Reading the counts failed while access is granted. */
  failed: boolean;
  refresh: () => Promise<void>;
  /** Shows the system prompt (if it was never answered), then reads again. */
  ask: () => Promise<void>;
  setGoal: (goal: number) => void;
  setHidden: (hidden: boolean) => Promise<void>;
};

type Read = { gen: number; today: string; base: Record<string, number>; live: number };

/**
 * The iPhone's steps for a screen. On focus and whenever the app comes back it checks the phone, the permission and
 * the user's choices; with `live` it also reads the last 7 days and adds today's running count while the screen is
 * open (Core Motion stops sending it in the background, and the next return reads everything again).
 */
export function useSteps(uid: string | undefined, { live }: { live: boolean }): StepsData {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [access, setAccess] = useState<StepAccess | null>(null);
  const [goal, setGoalState] = useState<number>(STEP_GOAL.fallback);
  const [hidden, setHiddenState] = useState(false);
  const [read, setRead] = useState<Read | null>(null);
  const [failed, setFailed] = useState(false);
  /** Only the latest refresh may change anything (focus, return to the app and pull-to-refresh can overlap). */
  const gen = useRef(0);
  /** Changes made while a refresh was reading the saved choices win over what it read. */
  const goalEdits = useRef(0);
  const hiddenEdits = useRef(0);
  const watch = useRef<{ remove: () => void } | null>(null);
  const restart = useRef<() => void>(() => undefined);

  const stopWatch = useCallback(() => {
    watch.current?.remove();
    watch.current = null;
  }, []);

  const refresh = useCallback(async () => {
    const id = ++gen.current;
    const goalAt = goalEdits.current;
    const hiddenAt = hiddenEdits.current;
    stopWatch();
    if (!uid) return;
    const [ok, saved] = await Promise.all([stepsAvailable(), loadStepPrefs(uid)]);
    if (id !== gen.current) return;
    setAvailable(ok);
    if (!ok) return;
    // Checked even while steps are hidden, so switching them back on knows whether iOS still has to ask.
    const acc = await stepAccess().catch((): StepAccess => 'blocked');
    if (id !== gen.current) return;
    setAccess(acc);
    if (goalEdits.current === goalAt) setGoalState(saved.goal);
    if (hiddenEdits.current !== hiddenAt) return; // switching steps on or off runs its own follow-up
    setHiddenState(saved.hidden);
    if (saved.hidden || acc !== 'granted' || !live) return;

    const at = new Date();
    const today = todayLocalISO(at);
    let latest = 0;
    try {
      // Listen before reading, so no step falls between today's count (up to `at`) and the live total from `at`.
      watch.current = watchSteps((steps) => {
        if (id !== gen.current) return;
        if (todayLocalISO() !== today) {
          restart.current(); // past midnight: start over on the new day
          return;
        }
        latest = steps;
        setRead((r) => (r?.gen === id ? { ...r, live: steps } : r));
      });
      const base = await readStepWeek(today, at);
      if (id !== gen.current) return;
      setRead({ gen: id, today, base, live: latest });
      setFailed(false);
    } catch {
      if (id !== gen.current) return;
      stopWatch();
      // A failed read can mean Motion & Fitness was just switched off.
      const after = await stepAccess().catch((): StepAccess => 'blocked');
      if (id !== gen.current) return;
      setAccess(after);
      setFailed(after === 'granted');
    }
  }, [uid, live, stopWatch]);

  useEffect(() => {
    restart.current = () => void refresh();
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refresh();
        else if (state === 'background') {
          gen.current++;
          stopWatch();
        }
      });
      return () => {
        gen.current++;
        stopWatch();
        sub.remove();
      };
    }, [refresh, stopWatch]),
  );

  const ask = useCallback(async () => {
    await askStepAccess().catch(() => undefined);
    await refresh();
  }, [refresh]);

  const setGoal = useCallback(
    (next: number) => {
      const g = cleanGoal(next);
      goalEdits.current++;
      setGoalState(g);
      if (uid) saveStepGoal(uid, g).catch(() => undefined);
    },
    [uid],
  );

  const setHidden = useCallback(
    async (next: boolean) => {
      hiddenEdits.current++;
      setHiddenState(next);
      if (next) {
        gen.current++;
        stopWatch();
      }
      if (uid) await saveStepsHidden(uid, next).catch(() => undefined);
      if (!next) await refresh();
    },
    [uid, stopWatch, refresh],
  );

  const counts = read ? { ...read.base, [read.today]: (read.base[read.today] ?? 0) + read.live } : null;
  return { available, access, hidden, goal, counts, failed, refresh, ask, setGoal, setHidden };
}

/**
 * Today's Steps section (under the meals): the viewed day's count against the goal while the phone still has it
 * (the last 7 days), or, on today, the ask for motion access and the way to Settings when it's off. Nothing on
 * Android, web, or after the user hid steps. A tap on the count opens the week and the goal.
 */
export function StepsSection({
  steps,
  day,
  today,
  guard,
}: {
  steps: StepsData;
  day: string;
  today: string;
  /** The diary's tap filter (a swipe's release isn't a tap). */
  guard: (action: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!steps.available || steps.hidden || !steps.access) return null;
  const granted = steps.access === 'granted';
  if (granted ? !hasStepDay(day, today) : day !== today) return null;

  const hide = async () => {
    const ok = await confirmAsync('Hide steps?', 'You can show them again in Profile.', 'Hide', false);
    if (ok) await steps.setHidden(true);
  };

  return (
    <>
      <SectionTitle>Steps</SectionTitle>
      {!granted ? (
        steps.access === 'ask' ? (
          <StepsAskCard onAsk={steps.ask} onHide={hide} />
        ) : (
          <StepsOffCard onHide={hide} />
        )
      ) : steps.failed ? (
        <StepsFailedCard />
      ) : (
        <StepsCountCard
          steps={steps.counts?.[day] ?? null}
          goal={steps.goal}
          day={day}
          today={today}
          counts={steps.counts}
          onOpen={() => guard(() => setOpen(true))}
        />
      )}
      {granted ? (
        <StepsSheet
          visible={open}
          onClose={() => setOpen(false)}
          counts={steps.counts}
          today={today}
          day={day}
          goal={steps.goal}
          onGoal={steps.setGoal}
        />
      ) : null}
    </>
  );
}

/**
 * The count for one day: steps, the line under them (to go, reached, or how much of the goal a past day made), the
 * week's shape and a bar to the goal that glides with the theme's sparks or bubbles as steps come in. Like the
 * meal and weight cards, the whole card is the touch target, with no role of its own.
 */
export function StepsCountCard({
  steps,
  goal,
  day,
  today,
  counts,
  onOpen,
}: {
  steps: number | null;
  goal: number;
  day: string;
  today: string;
  counts: Record<string, number> | null;
  onOpen: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const status = steps != null ? stepStatus(steps, goal, day === today) : null;
  const unit = steps === 1 ? ' step' : ' steps';
  return (
    <Pressable onPress={onOpen} accessible={false} style={({ pressed }) => [s.wrap, pressed && { opacity: 0.85 }]}>
      <Card>
        <View style={s.head}>
          <View
            style={{ flex: 1 }}
            accessible
            accessibilityLabel={steps != null && status ? `${fmtSteps(steps)}${unit}. ${status.text}.` : 'Steps, counting.'}
            accessibilityHint="Shows your week and your step goal."
          >
            <Text style={s.value}>
              {steps != null ? fmtSteps(steps) : '—'}
              <Text style={s.unit}>{unit}</Text>
            </Text>
            <View style={s.subRow}>
              {status?.reached ? <Ionicons name="checkmark-circle" size={14} color={colors.green} /> : null}
              <Text style={s.sub} numberOfLines={1}>
                {status ? status.text : 'Counting…'}
              </Text>
            </View>
          </View>
          {counts ? <MiniWeek counts={counts} today={today} day={day} goal={goal} /> : null}
        </View>
        <View style={s.bar}>
          <ProgressBar progress={status ? status.progress : 0} />
        </View>
      </Card>
    </Pressable>
  );
}

const MINI = { bar: 6, gap: 4, h: 30 };

/** A bar with rounded top corners, square on the baseline. */
function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  const k = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + k}Q${x},${y} ${x + k},${y}H${x + w - k}Q${x + w},${y} ${x + w},${y + k}V${y + h}Z`;
}

/** The week as bare bars, the shown day in the accent color: shape only, the numbers are in the sheet. */
function MiniWeek({ counts, today, day, goal }: { counts: Record<string, number>; today: string; day: string; goal: number }) {
  const { colors } = useTheme();
  const week = stepWeek(today);
  const top = Math.max(cleanGoal(goal), ...week.map((d) => counts[d] ?? 0));
  const width = week.length * MINI.bar + (week.length - 1) * MINI.gap;
  return (
    <View style={{ marginLeft: space.md }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={MINI.h}>
        {week.map((d, i) => {
          const n = counts[d];
          if (n == null) return null;
          const h = Math.max(2, (n / top) * MINI.h);
          return (
            <Path
              key={d}
              d={topRounded(i * (MINI.bar + MINI.gap), MINI.h - h, MINI.bar, h, 2)}
              fill={d === day ? colors.accent : colors.muted}
            />
          );
        })}
      </Svg>
    </View>
  );
}

function PromptHead({ title, body }: { title: string; body: string }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.promptHead}>
      <View style={s.icon}>
        <Ionicons name="footsteps" size={20} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.body}>{body}</Text>
      </View>
    </View>
  );
}

/** Motion access was never asked: say what it's for, then let iOS ask. */
export function StepsAskCard({ onAsk, onHide }: { onAsk: () => Promise<void> | void; onHide: () => void }) {
  const s = useStyles();
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    setBusy(true);
    try {
      await onAsk();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={s.wrap}>
      <PromptHead title="Count your steps" body="Your iPhone counts them while you carry it. They stay on your phone." />
      <View style={s.actions}>
        <View>
          <Button title="Not now" variant="secondary" disabled={busy} onPress={onHide} />
        </View>
        <View style={s.mainAction}>
          <Button title="Show my steps" loading={busy} onPress={ask} />
        </View>
      </View>
    </Card>
  );
}

/** Motion access was refused, or Motion & Fitness is off: only Settings can change it now. */
export function StepsOffCard({ onHide }: { onHide: () => void }) {
  const s = useStyles();
  return (
    <Card style={s.wrap}>
      <PromptHead
        title="Steps are off"
        body="Allow Motion & Fitness for this app in your iPhone’s Settings to see your steps here."
      />
      <View style={s.actions}>
        <View>
          <Button title="Hide" variant="secondary" onPress={onHide} />
        </View>
        <View style={s.mainAction}>
          <Button title="Open Settings" onPress={() => Linking.openSettings().catch(() => undefined)} />
        </View>
      </View>
    </Card>
  );
}

export function StepsFailedCard() {
  const s = useStyles();
  return (
    <Card style={s.wrap}>
      <Text style={s.title}>Steps unavailable</Text>
      <Text style={s.body}>Pull down to try again.</Text>
    </Card>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  wrap: { marginBottom: space.sm },
  head: { flexDirection: 'row', alignItems: 'center' },
  value: { fontSize: 24, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 15, fontWeight: '700', color: colors.muted },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  sub: { flexShrink: 1, fontSize: 14, color: colors.muted },
  bar: { marginTop: space.md },
  promptHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  body: { fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  // The way out is as wide as its title; the main button takes the rest, so neither title wraps.
  mainAction: { flex: 1 },
}));
