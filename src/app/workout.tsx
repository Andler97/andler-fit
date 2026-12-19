import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  Text,
  Vibration,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CoachLines } from '@/components/coach';
import {
  Button,
  Card,
  confirmAsync,
  ErrorNote,
  IconButton,
  Ionicons,
  ProgressBar,
  Screen,
  SelectSheet,
} from '@/components/kit';
import { ExerciseHistorySheet } from '@/components/exercise-history';
import { BLOCK_LABEL, WorkoutExercise } from '@/components/workout-exercise';
import { workoutDoneLines } from '@/lib/coach';
import { dayTitle, todayLocalISO } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { cancelWorkoutAlert, scheduleWorkoutAlert } from '@/lib/notifications';
import {
  clearDraft,
  draftItem,
  finishWorkout,
  loadBests,
  loadDraft,
  loadLastSets,
  loadWorkoutSetup,
  newDraft,
  saveDraft,
} from '@/lib/training';
import {
  beatLastTime,
  bestText,
  blockFor,
  buildWorkouts,
  candidates,
  GEAR_OPTIONS,
  lastSummary,
  LEVELS,
  prescription,
  WARM_UP_MINUTES,
  type Exercise,
  type PlanSettings,
} from '@/lib/training-core';
import {
  addSet,
  advance,
  doneSets,
  editSet,
  newBest,
  nextSet,
  recordSets,
  removeSet,
  setsDone,
  setsTotal,
  shiftRest,
  skipRest,
  startTimer,
  stopTimer,
  tickSet,
  timerPhase,
  workoutAlert,
  type Missing,
  type WorkoutDraft,
} from '@/lib/workout-core';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';
import { useAuth } from '@/providers/auth';

/** "42:05", "1:02:05". */
function fmtElapsed(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
const fmtClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;

/** The current time, every `ms` while `active` (timers and rests); frozen otherwise. */
function useNow(active: boolean, ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    // Catch up before the first frame of a new countdown, so it never shows a stale time.
    setWasActive(active);
    setNow(Date.now());
  }
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [active, ms]);
  return now;
}

/** The time since the workout started, ticking every second on its own (the screen doesn't re-render for it). */
function Elapsed({ since }: { since: string }) {
  const now = useNow(true, 1000);
  return <>{fmtElapsed(now - Date.parse(since))}</>;
}

/** A light tap for "3, 2, 1" and a ticked set; a strong buzz when a hold, a round or a rest ends, which you notice
 * with the phone on a bench; a success pattern for a new best. Nothing on web. */
function buzz(kind: 'count' | 'go' | 'end' | 'best') {
  if (Platform.OS === 'web') return;
  if (kind === 'end') {
    Vibration.vibrate(400);
    return;
  }
  if (kind === 'best') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    return;
  }
  Haptics.impactAsync(kind === 'go' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light).catch(
    () => undefined,
  );
}

/** Which countdown is showing (a timer's phase or the rest) and its whole seconds left. */
function countdownMark(d: WorkoutDraft, at: number): { id: string; left: number; phase: string } | null {
  if (d.timer) {
    const p = timerPhase(d.timer, at);
    return { id: `${d.timer.item}.${d.timer.set}.${p.phase}.${p.side}`, left: p.left, phase: p.phase };
  }
  if (d.rest) return { id: 'rest', left: Math.ceil((d.rest.endsAt - at) / 1000), phase: 'rest' };
  return null;
}

const gearText = (e: Exercise) => {
  const names = e.gear.map((g) => (g === 'chair' ? 'Chair' : (GEAR_OPTIONS.find((o) => o.key === g)?.label ?? g)));
  return names.length ? names.join(', ') : 'No equipment';
};

interface Summary {
  title: string;
  performedOn: string;
  minutes: number;
  sets: number;
  improved: number;
  /** Exercises with a new best today. */
  bests: number;
  /** `best`: "18 kg × 12, up from 16 kg × 12" for a new best. */
  rows: { id: string; name: string; text: string; up: boolean; best: string | null }[];
}

/**
 * The workout logger (pillar 4): every exercise of today's workout with its target from last time, a row per set to
 * type weight and reps or run a hold/interval timer, a rest timer between sets, and Finish to save the ticked sets.
 * The workout is kept on the phone while it's open (closing the screen keeps it), so nothing is lost mid-gym.
 */
export default function WorkoutScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session?.user.id;
  const { key } = useLocalSearchParams<{ key?: string }>();
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });

  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const [library, setLibrary] = useState<Exercise[]>([]);
  const [settings, setSettings] = useState<PlanSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [swapFor, setSwapFor] = useState<number | null>(null);
  /** The exercise whose history sheet is open. */
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [missing, setMissing] = useState<{ item: number; set: number; field: Missing } | null>(null);
  const [itemError, setItemError] = useState<{ item: number; text: string } | null>(null);
  /** Finished or discarded: the draft must not be written back. */
  const closed = useRef(false);
  const latest = useRef<WorkoutDraft | null>(null);
  const request = useRef(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const cardY = useRef<number[]>([]);
  /** The countdown phase last seen, so each "3, 2, 1" tap and each phase buzz happens once. */
  const cue = useRef<{ id: string; left: number; phase: string } | null>(null);
  /** Exercise names by id, for a notification written after the screen is gone. */
  const names = useRef(new Map<string, string>());

  const byId = new Map(library.map((e) => [e.id, e]));

  const load = useCallback(async () => {
    if (!uid) return;
    const id = ++request.current;
    setLoadError(null);
    try {
      const [setup, saved] = await Promise.all([loadWorkoutSetup(uid), loadDraft(uid)]);
      const lib = setup.library;
      const known = new Set(lib.map((e) => e.id));
      const plan = setup.plan;
      const st: PlanSettings | null = plan
        ? { focus: setup.focus, days: plan.days_per_week, gear: plan.gear, level: plan.level }
        : null;
      let d = saved;
      if (d && d.items.some((it) => !known.has(it.exerciseId))) {
        // An exercise left the library since this workout started: never show or save it.
        const items = d.items.filter((it) => known.has(it.exerciseId));
        d = items.length ? { ...d, items, rest: null, timer: null } : null;
        if (!d) await clearDraft(uid);
      }
      if (!d) {
        if (!plan || !st) throw new Error('Set up your training plan first.');
        const w = buildWorkouts(lib, st, blockFor(plan.started_on, todayLocalISO())).find((x) => x.key === key);
        if (!w) throw new Error('This workout isn’t in your plan any more.');
        const ids = w.items.map((it) => it.exercise.id);
        const [last, bests] = await Promise.all([loadLastSets(ids), loadBests(ids)]);
        if (id !== request.current) return;
        d = newDraft(uid, w, last, lib, plan.gear, bests);
        await saveDraft(d);
      }
      if (id !== request.current) return;
      names.current = new Map(lib.map((e) => [e.id, e.name]));
      setLibrary(lib);
      setSettings(st);
      setDraft(d);
    } catch (e) {
      if (id === request.current) setLoadError(errorMessage(e, 'Could not open this workout.'));
    }
  }, [uid, key]);

  useEffect(() => {
    load();
  }, [load]);

  // Keep the workout on the phone: shortly after each change, when the app goes to the background, and on close.
  useEffect(() => {
    latest.current = draft;
    if (!draft || closed.current) return;
    const t = setTimeout(() => {
      if (!closed.current) saveDraft(draft);
    }, 300);
    return () => clearTimeout(t);
  }, [draft]);
  // While the logger isn't on screen (app in the background, or the logger closed mid-rest), a notification stands
  // in for the buzz at the end of the rest or hold; back on screen, it's taken back.
  useEffect(() => {
    const away = () => {
      const d = latest.current;
      if (!d || closed.current) return;
      saveDraft(d);
      scheduleWorkoutAlert(workoutAlert(d, (i) => names.current.get(d.items[i]?.exerciseId ?? '') ?? 'Exercise'));
    };
    cancelWorkoutAlert();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') cancelWorkoutAlert();
      else away();
    });
    return () => {
      sub.remove();
      if (closed.current) cancelWorkoutAlert();
      else away();
    };
  }, []);

  // Timers and rests: move the clock on, tap "3, 2, 1", buzz when work starts, sides switch or something ends.
  const running = !!(draft?.timer || draft?.rest);
  const now = useNow(running, 250);
  useEffect(() => {
    if (!draft || !running) return;
    const { draft: next, ticks } = advance(draft, now);
    if (ticks.length) {
      setDraft((cur) => (cur ? advance(cur, now).draft : cur));
      buzz(ticks.includes('chained') ? 'go' : 'end');
      cue.current = countdownMark(next, now); // the phase it moved into is announced by this buzz
      const t = draft.timer;
      if (ticks.includes('timerDone') && t && next.items[t.item].sets.every((x) => x.done)) scrollToNext(next, t.item);
      return;
    }
    const m = countdownMark(draft, now);
    const prev = cue.current;
    cue.current = m;
    if (!m || !prev) return;
    if (prev.id !== m.id) {
      if (m.phase === 'work') buzz('go');
      else if (m.phase === 'switch') buzz('end');
    } else if (prev.left !== m.left && m.left >= 1 && m.left <= 3) buzz('count');
  }, [now, draft, running]);

  const scrollToNext = (d: WorkoutDraft, from: number) => {
    const next = nextSet(d, from);
    if (!next || next.item === from) return;
    const y = cardY.current[next.item];
    if (y == null) return;
    setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y - space.sm), animated: true }), 350);
  };

  const close = () => {
    if (latest.current && !closed.current) saveDraft(latest.current);
    if (router.canGoBack()) router.back();
    else router.replace('/training');
  };

  const discard = async () => {
    if (!uid) return;
    const ok = await confirmAsync('Discard workout?', 'Its sets won’t be saved.', 'Discard');
    if (!ok) return;
    closed.current = true;
    await clearDraft(uid);
    if (router.canGoBack()) router.back();
    else router.replace('/training');
  };

  const finish = async () => {
    if (!draft || saving || !uid) return;
    const ticked = setsDone(draft);
    if (!ticked) {
      const ok = await confirmAsync(
        'Nothing ticked yet',
        'Only ticked sets are saved. Discard this workout instead?',
        'Discard',
      );
      if (ok) {
        closed.current = true;
        await clearDraft(uid);
        close();
      }
      return;
    }
    const left = setsTotal(draft) - ticked;
    if (left > 0) {
      const ok = await confirmAsync(
        'Finish workout?',
        `${left} ${left === 1 ? 'set isn’t' : 'sets aren’t'} ticked and won’t be saved.`,
        'Finish',
      );
      if (!ok) return;
    }
    const snapshot: WorkoutDraft = { ...draft, timer: null, rest: null };
    setSaving(true);
    setSaveError(null);
    closed.current = true;
    try {
      const ended = await finishWorkout(snapshot);
      const rows = snapshot.items.flatMap((it) => {
        const sets = doneSets(it);
        const e = byId.get(it.exerciseId);
        if (!sets.length || !e) return [];
        const nb = newBest(it);
        return [
          {
            id: it.exerciseId,
            name: e.name,
            text: lastSummary(e, sets) ?? '',
            up: beatLastTime(sets, it.lastSets),
            best: nb ? `${bestText(nb.now, e.unilateral)}, up from ${bestText(nb.was, e.unilateral)}` : null,
          },
        ];
      });
      setSummary({
        title: snapshot.title,
        performedOn: snapshot.performedOn,
        minutes: Math.max(1, Math.round((ended.getTime() - Date.parse(snapshot.startedAt)) / 60_000)),
        sets: snapshot.items.reduce((n, it) => n + doneSets(it).length, 0),
        improved: rows.filter((r) => r.up).length,
        bests: rows.filter((r) => r.best).length,
        rows,
      });
      buzz('end');
    } catch (e) {
      closed.current = false;
      if (latest.current) saveDraft(latest.current);
      setSaveError(`${errorMessage(e, 'Couldn’t save your workout.')} It’s kept on this phone: try again in a moment.`);
    } finally {
      setSaving(false);
    }
  };

  const tick = (i: number, j: number) => {
    if (!draft) return;
    const r = tickSet(draft, i, j, Date.now());
    if (r.missing) {
      setMissing({ item: i, set: j, field: r.missing });
      return;
    }
    setMissing(null);
    setDraft(r.draft);
    const ticked = !draft.items[i].sets[j].done;
    if (ticked) {
      buzz(recordSets(r.draft.items[i])[j] ? 'best' : 'count');
      if (r.draft.items[i].sets.every((x) => x.done)) scrollToNext(r.draft, i);
    }
  };

  const swap = async (i: number, id: string) => {
    const cur = draft?.items[i];
    const e = byId.get(id);
    if (!cur || !e || !settings || e.id === cur.exerciseId) return;
    setItemError(null);
    try {
      const [last, bests] = await Promise.all([loadLastSets([e.id]), loadBests([e.id])]);
      const fresh = draftItem(
        e,
        prescription(cur.block, e, settings),
        cur.block,
        last.get(e.id),
        library,
        settings.gear,
        bests.get(e.id),
      );
      const original = cur.swappedFrom ?? cur.exerciseId;
      setDraft((d) => {
        const now = d?.items[i];
        if (!d || !now || now.exerciseId !== cur.exerciseId || now.sets.some((x) => x.done)) return d;
        return {
          ...d,
          items: d.items.map((it, k) =>
            k === i ? { ...fresh, swappedFrom: original === e.id ? undefined : original } : it,
          ),
          timer: d.timer?.item === i ? null : d.timer,
          rest: d.rest?.then?.item === i ? { ...d.rest, then: undefined } : d.rest,
        };
      });
      if (missing?.item === i) setMissing(null);
    } catch (err) {
      setItemError({ item: i, text: errorMessage(err, 'Could not swap this exercise.') });
    }
  };

  // ---------- after Finish ----------

  if (summary) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={{ paddingVertical: space.lg }}>
          <Text style={s.h1}>{summary.title} done</Text>
          <Text style={s.muted}>{dayTitle(summary.performedOn)}</Text>
          <CoachLines
            style={{ marginTop: space.md }}
            lines={workoutDoneLines({ improved: summary.improved, sets: summary.sets, bests: summary.bests })}
          />
          <Card style={{ marginTop: space.md }}>
            <View style={s.statsRow}>
              <Stat label="Time" value={`${summary.minutes} min`} />
              <Stat label="Sets" value={String(summary.sets)} />
              <Stat label="Up on last time" value={String(summary.improved)} />
            </View>
          </Card>
          <Card style={{ marginTop: space.md, paddingVertical: space.xs }}>
            {summary.rows.map((r, k) => (
              <View key={r.id} style={[s.sumRow, k > 0 && s.divider]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.sumName}>{r.name}</Text>
                  <Text style={s.muted}>{r.text}</Text>
                  {r.best ? <Text style={s.bestText}>{r.best}</Text> : null}
                </View>
                {r.best ? (
                  <View style={s.upTag} accessibilityLabel="New best">
                    <Ionicons name="trophy" size={15} color={colors.primary} />
                    <Text style={s.upText}>New best</Text>
                  </View>
                ) : r.up ? (
                  <View style={s.upTag} accessibilityLabel="Up on last time">
                    <Ionicons name="trending-up" size={16} color={colors.primary} />
                    <Text style={s.upText}>Up</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </Card>
          <View style={{ marginTop: space.lg }}>
            <Button title="Done" onPress={close} />
          </View>
        </ScrollView>
      </Screen>
    );
  }

  // ---------- loading ----------

  if (!draft) {
    return (
      <Screen>
        <View style={s.headRow}>
          <IconButton icon="chevron-down" label="Close" onPress={close} />
        </View>
        <View style={{ paddingTop: space.lg }}>
          {loadError ? <ErrorNote message={loadError} onRetry={load} /> : <ActivityIndicator color={colors.primary} />}
        </View>
      </Screen>
    );
  }

  // ---------- the workout ----------

  const done = setsDone(draft);
  const total = setsTotal(draft);
  const inWorkout = new Set(draft.items.map((it) => it.exerciseId));
  const swapItem = swapFor != null ? draft.items[swapFor] : null;
  const swapExercise = swapItem ? byId.get(swapItem.exerciseId) : undefined;
  const swapOptions =
    swapExercise && settings
      ? candidates(library, swapExercise.pattern, settings, true).filter(
          (e) => e.id === swapExercise.id || !inWorkout.has(e.id),
        )
      : [];

  const t = draft.timer;
  const phase = t ? timerPhase(t, now) : null;
  const rest = !t ? draft.rest : null;
  const restLeft = rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0;
  const upNext = rest ? (rest.then ?? nextSet(draft, rest.from)) : null;
  const nameOf = (i: number) => byId.get(draft.items[i]?.exerciseId ?? '')?.name ?? 'Exercise';
  const bar = t || rest;

  return (
    <Screen style={{ paddingHorizontal: 0 }}>
      <View style={s.pad}>
        <View style={s.headRow}>
          <IconButton icon="chevron-down" label="Close. The workout stays open" onPress={close} />
          <View style={s.headMid}>
            <Text style={s.title} numberOfLines={1}>
              {draft.title}
            </Text>
            <Text style={s.headSub}>
              <Elapsed since={draft.startedAt} /> · {done} of {total} sets
            </Text>
          </View>
          <Pressable
            onPress={finish}
            disabled={saving}
            accessibilityRole="button"
            style={({ pressed }) => [s.finishBtn, (pressed || saving) && { opacity: 0.7 }]}
          >
            {saving ? <ActivityIndicator color={colors.white} /> : <Text style={s.finishText}>Finish</Text>}
          </Pressable>
        </View>
        <View style={{ marginTop: space.sm }}>
          <ProgressBar progress={total ? done / total : 0} />
        </View>
        {saveError ? <ErrorNote message={saveError} onRetry={finish} style={{ marginTop: space.sm }} /> : null}

        <ScrollView
          ref={scroll}
          style={{ marginTop: space.sm }}
          contentContainerStyle={{ paddingTop: space.sm, paddingBottom: (bar ? 150 : space.lg) + insets.bottom }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          {done === 0 ? (
            <View style={s.warmUp}>
              <Ionicons name="flame-outline" size={18} color={colors.primary} />
              <Text style={s.warmUpText}>
                Warm up for {WARM_UP_MINUTES} minutes first: march or jog in place, swing your arms and legs, then do a
                light first set.
              </Text>
            </View>
          ) : null}
          {draft.items.map((it, i) => {
            const e = byId.get(it.exerciseId);
            if (!e) return null;
            return (
              <View key={`${i}.${it.exerciseId}`} onLayout={(ev) => (cardY.current[i] = ev.nativeEvent.layout.y)}>
                <WorkoutExercise
                  index={i}
                  count={draft.items.length}
                  item={it}
                  exercise={e}
                  swappedFrom={it.swappedFrom ? (byId.get(it.swappedFrom) ?? null) : null}
                  timer={t?.item === i ? t : null}
                  now={t?.item === i ? now : 0}
                  missing={missing?.item === i ? { set: missing.set, field: missing.field } : null}
                  error={itemError?.item === i ? itemError.text : null}
                  canSwap={!!settings && !it.sets.some((x) => x.done)}
                  records={recordSets(it)}
                  onHistory={() => setHistoryFor(it.exerciseId)}
                  onEdit={(j, field, v) => {
                    setDraft((d) => (d ? editSet(d, i, j, field, v) : d));
                    if (missing?.item === i && missing.set === j) setMissing(null);
                  }}
                  onTick={(j) => tick(i, j)}
                  onStart={(j) => {
                    setMissing(null);
                    setDraft((d) => (d ? startTimer(d, i, j, Date.now()) : d));
                  }}
                  onStop={() => setDraft((d) => (d ? stopTimer(d, Date.now()) : d))}
                  onAdd={() => setDraft((d) => (d ? addSet(d, i) : d))}
                  onRemove={() => setDraft((d) => (d ? removeSet(d, i) : d))}
                  onSwap={() => setSwapFor(i)}
                />
              </View>
            );
          })}
          <Button title="Finish workout" onPress={finish} loading={saving} />
          <Pressable onPress={discard} accessibilityRole="button" style={s.discard}>
            <Text style={s.discardText}>Discard workout</Text>
          </Pressable>
        </ScrollView>
      </View>

      {bar ? (
        <View style={[s.bar, { paddingBottom: insets.bottom + space.sm }]}>
          {t && phase ? (
            <>
              <View style={s.barRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.barLabel}>
                    {phase.phase === 'lead'
                      ? 'Get ready'
                      : phase.phase === 'switch'
                        ? 'Switch sides'
                        : `${draft.items[t.item].block === 'conditioning' ? 'Work' : 'Hold'}${t.sides === 2 ? ` · side ${phase.side}` : ''}`}
                  </Text>
                  <Text style={s.barClock} accessibilityLiveRegion="none">
                    {fmtClock(phase.left)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setDraft((d) => (d ? stopTimer(d, Date.now()) : d))}
                  accessibilityRole="button"
                  style={s.barBtnStrong}
                >
                  <Ionicons name="stop" size={16} color={colors.white} />
                  <Text style={s.barBtnStrongText}>Stop</Text>
                </Pressable>
              </View>
              <Countdown fraction={phase.phase === 'work' ? phase.left / t.seconds : 1} />
              <Text style={s.barNext} numberOfLines={1}>
                {nameOf(t.item)} · set {t.set + 1} of {draft.items[t.item].sets.length}
              </Text>
            </>
          ) : rest ? (
            <>
              <View style={s.barRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.barLabel}>Rest</Text>
                  <Text style={s.barClock} accessibilityLiveRegion="none">
                    {fmtClock(restLeft)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setDraft((d) => (d ? shiftRest(d, -15, Date.now()) : d))}
                  accessibilityRole="button"
                  accessibilityLabel="15 seconds less rest"
                  style={s.barBtn}
                >
                  <Text style={s.barBtnText}>−15</Text>
                </Pressable>
                <Pressable
                  onPress={() => setDraft((d) => (d ? shiftRest(d, 15, Date.now()) : d))}
                  accessibilityRole="button"
                  accessibilityLabel="15 seconds more rest"
                  style={s.barBtn}
                >
                  <Text style={s.barBtnText}>+15</Text>
                </Pressable>
                <Pressable
                  onPress={() => setDraft((d) => (d ? skipRest(d) : d))}
                  accessibilityRole="button"
                  style={s.barBtnStrong}
                >
                  <Text style={s.barBtnStrongText}>Skip</Text>
                </Pressable>
              </View>
              <Countdown fraction={restLeft / rest.total} />
              {upNext ? (
                <Text style={s.barNext} numberOfLines={1}>
                  {rest.then ? 'Next, starts on its own: ' : 'Next: '}
                  {nameOf(upNext.item)} · set {upNext.set + 1}
                  {draft.items[upNext.item] ? ` · ${BLOCK_LABEL[draft.items[upNext.item].block]}` : ''}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}

      <SelectSheet
        visible={swapFor != null && !!swapExercise}
        title="Swap for today"
        options={swapOptions.map((e) => ({
          key: e.id,
          label: `${e.name} · ${gearText(e)}${settings && LEVELS.indexOf(e.difficulty) > LEVELS.indexOf(settings.level) ? ' · harder' : ''}`,
        }))}
        selected={swapExercise?.id ?? ''}
        onSelect={(id) => {
          if (swapFor != null) swap(swapFor, id);
        }}
        onClose={() => setSwapFor(null)}
      />
      {uid ? (
        <ExerciseHistorySheet
          uid={uid}
          exercise={historyFor ? (byId.get(historyFor) ?? null) : null}
          inProgress
          onClose={() => setHistoryFor(null)}
        />
      ) : null}
    </Screen>
  );
}

/** Time left as a bar that shrinks with the countdown. A plain bar on purpose: the kit's trackers throw sparks on
 * every move, which would mean a spray four times a second. */
function Countdown({ fraction }: { fraction: number }) {
  const s = useStyles();
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  return (
    <View style={s.countTrack}>
      <View style={[s.countFill, { width: `${f * 100}%` }]} />
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const s = useStyles();
  return (
    <View style={s.stat}>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  pad: { flex: 1, paddingHorizontal: space.lg },
  h1: { fontSize: 28, fontWeight: '800', color: colors.text },
  muted: { fontSize: 14, color: colors.muted, marginTop: 2 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.sm },
  headMid: { flex: 1, alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  headSub: { fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'], marginTop: 1 },
  finishBtn: {
    height: 40,
    minWidth: 76,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishText: { fontSize: 15, fontWeight: '800', color: colors.white },
  warmUp: {
    flexDirection: 'row',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    marginBottom: space.md,
  },
  warmUpText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  discard: { alignSelf: 'center', paddingVertical: space.md, paddingHorizontal: space.lg, marginTop: space.xs },
  discardText: { fontSize: 15, fontWeight: '700', color: colors.danger },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    gap: space.xs,
  },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  barLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 1.1, color: colors.primary, textTransform: 'uppercase' },
  barClock: { fontSize: 34, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  barBtn: {
    height: 40,
    minWidth: 52,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barBtnText: { fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  barBtnStrong: {
    height: 40,
    minWidth: 64,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barBtnStrongText: { fontSize: 15, fontWeight: '800', color: colors.white },
  barNext: { fontSize: 13, color: colors.muted },
  countTrack: { height: 6, borderRadius: radius.pill, backgroundColor: colors.border, overflow: 'hidden' },
  countFill: { height: 6, borderRadius: radius.pill, backgroundColor: colors.accent },
  statsRow: { flexDirection: 'row' },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 24, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, color: colors.muted, marginTop: 2, textAlign: 'center' },
  sumRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  sumName: { fontSize: 16, fontWeight: '700', color: colors.text },
  upTag: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  upText: { fontSize: 13, fontWeight: '800', color: colors.primary },
  bestText: { fontSize: 14, fontWeight: '600', color: colors.primary, marginTop: 2 },
}));
