import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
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
  SectionTitle,
  Sheet,
} from '@/components/kit';
import { gearSummary, TrainingSetup } from '@/components/training-setup';
import { trainingLines } from '@/lib/coach';
import { dayTitle, fromISODate, MONTHS, todayLocalISO } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import {
  clearDraft,
  deleteSession,
  loadDraft,
  loadTraining,
  savePlan,
  thisWeek,
  type PlanChoice,
  type SessionWithSets,
  type TrainingData,
  type WorkoutDraft,
} from '@/lib/training';
import {
  BLOCK_WEEKS,
  blockFor,
  buildWorkouts,
  FOCUS_INFO,
  fmtKg,
  nextBlockStart,
  nextWorkoutIndex,
  rxText,
  weekOfBlock,
  type Exercise,
  type Workout,
} from '@/lib/training-core';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';
import { useAuth } from '@/providers/auth';

/** "15 Jan". */
const shortDate = (iso: string) => {
  const d = fromISODate(iso);
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}` : iso;
};
const minutesBetween = (a: string, b: string) => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 60_000));

export default function Training() {
  const { colors } = useTheme();
  const s = useStyles();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session?.user.id;
  const today = todayLocalISO();

  const [data, setData] = useState<TrainingData | null>(null);
  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** The workout shown in the "next up" card, when the user picked another one. */
  const [picked, setPicked] = useState<number | null>(null);
  const [opened, setOpened] = useState<SessionWithSets | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!uid) return;
    const id = ++request.current;
    try {
      const [d, dr] = await Promise.all([loadTraining(uid), loadDraft(uid)]);
      if (id !== request.current) return;
      setData(d);
      setDraft(dr);
      setError(null);
    } catch (e) {
      if (id === request.current) setError(errorMessage(e, 'Could not load your training.'));
    }
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      setPicked(null);
      load();
    }, [load]),
  );

  const save = async (choice: PlanChoice) => {
    if (!uid || !data) return;
    setSaving(true);
    setSaveError(null);
    try {
      const plan = await savePlan(uid, choice, data.plan);
      setData({ ...data, plan });
      setEditing(false);
      setPicked(null);
    } catch (e) {
      setSaveError(errorMessage(e, 'Could not save your plan.'));
    } finally {
      setSaving(false);
    }
  };

  const starting = useRef(false);
  const start = async (w: Workout) => {
    if (!uid || starting.current) return;
    starting.current = true;
    setTimeout(() => (starting.current = false), 1000);
    if (draft && draft.key !== w.key) {
      const ok = await confirmAsync(
        'Start a new workout?',
        `${draft.title} is still in progress. Starting ${w.title} throws away its sets.`,
        'Start new',
      );
      if (!ok) return;
      await clearDraft(uid);
      setDraft(null);
    }
    router.push({ pathname: '/workout', params: { key: w.key } });
  };

  const refresh = (
    <RefreshControl
      tintColor={colors.muted}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    />
  );

  if (!data) {
    return (
      <Screen>
        <View style={{ paddingVertical: space.lg }}>
          <Text style={s.h1}>Training</Text>
          {error ? (
            <ErrorNote message={error} onRetry={load} />
          ) : (
            <ActivityIndicator color={colors.primary} style={{ marginTop: space.lg }} />
          )}
        </View>
      </Screen>
    );
  }

  const { plan, focus, sessions, library } = data;
  const goToGoal = () => router.push('/edit-goal');

  if (!plan || editing) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={{ paddingVertical: space.lg }} keyboardShouldPersistTaps="handled">
          <Text style={s.h1}>Training</Text>
          {!plan ? (
            <CoachLines style={{ marginBottom: space.md }} lines={trainingLines({ hasPlan: false, done: 0, target: 0, next: null })} />
          ) : null}
          <TrainingSetup
            initial={plan ? { days: plan.days_per_week, gear: plan.gear, level: plan.level } : null}
            focus={focus}
            saving={saving}
            error={saveError}
            onSave={save}
            onCancel={plan ? () => (setEditing(false), setSaveError(null)) : undefined}
            onChangeGoal={goToGoal}
          />
          <Text style={s.footnote}>
            Exercises come from our curated library. It’s an early draft that a coach hasn’t reviewed yet, so stop any
            exercise that hurts.
          </Text>
        </ScrollView>
      </Screen>
    );
  }

  const settings = { focus, days: plan.days_per_week, gear: plan.gear, level: plan.level };
  const workouts = buildWorkouts(library, settings, blockFor(plan.started_on, today));
  const week = thisWeek(sessions, today);
  const nextIndex = nextWorkoutIndex(sessions[0]?.workout_key, workouts.length);
  const shownIndex = draft ? workouts.findIndex((w) => w.key === draft.key) : (picked ?? nextIndex);
  const shown = workouts[shownIndex] ?? workouts[nextIndex] ?? workouts[0];
  const names = new Map(library.map((e) => [e.id, e]));
  const draftSets = draft ? draft.items.reduce((n, it) => n + it.sets.filter((x) => x.done).length, 0) : 0;
  const draftTotal = draft ? draft.items.reduce((n, it) => n + it.sets.length, 0) : 0;

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: space.lg }} refreshControl={refresh}>
        <View style={s.headRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.h1}>Training</Text>
            <Text style={s.subtitle}>
              {FOCUS_INFO[focus].goal} · {plan.days_per_week} a week · {gearSummary(plan.gear)}
            </Text>
          </View>
          <IconButton icon="options-outline" label="Edit your plan" onPress={() => setEditing(true)} />
        </View>
        {error ? <ErrorNote message={error} onRetry={load} style={{ marginTop: space.md }} /> : null}

        <CoachLines
          style={{ marginTop: space.md, marginBottom: space.md }}
          lines={trainingLines({
            hasPlan: true,
            done: week.count,
            target: plan.days_per_week,
            next: workouts[nextIndex]?.title ?? null,
            open: draft?.title ?? null,
          })}
        />

        <Card>
          <View style={s.rowBetween}>
            <Text style={s.cardLabel}>This week</Text>
            <Text style={s.muted}>
              Week {weekOfBlock(plan.started_on, today)} of {BLOCK_WEEKS}
            </Text>
          </View>
          <Text style={s.big} accessibilityLabel={`${week.count} of ${plan.days_per_week} workouts done this week`}>
            {week.count} <Text style={s.bigOf}>of {plan.days_per_week} workouts</Text>
          </Text>
          <ProgressBar progress={week.count / plan.days_per_week} />
          <Text style={s.note}>New exercise variations from {shortDate(nextBlockStart(plan.started_on, today))}.</Text>
        </Card>

        <SectionTitle>{draft ? 'In progress' : shownIndex === nextIndex ? 'Next up' : 'Your pick'}</SectionTitle>
        {draft ? (
          <Card>
            <View style={s.rowBetween}>
              <Text style={s.workoutTitle}>{draft.title}</Text>
              <Text style={s.muted}>started {new Date(draft.startedAt).toTimeString().slice(0, 5)}</Text>
            </View>
            <Text style={s.summary}>
              {draftSets} of {draftTotal} sets done
            </Text>
            <View style={{ marginTop: space.sm }}>
              {draft.items.map((it) => {
                const done = it.sets.filter((x) => x.done).length;
                return (
                  <View key={it.exerciseId} style={s.exRow}>
                    <Text style={s.exName} numberOfLines={1}>
                      {names.get(it.exerciseId)?.name ?? 'Exercise'}
                    </Text>
                    <Text style={[s.exRx, done === it.sets.length && { color: colors.primary }]}>
                      {done}/{it.sets.length}
                    </Text>
                  </View>
                );
              })}
            </View>
            <View style={{ marginTop: space.md }}>
              <Button title={`Resume ${draft.title}`} onPress={() => router.push({ pathname: '/workout', params: { key: draft.key } })} />
            </View>
          </Card>
        ) : (
          <Card>
            <View style={s.rowBetween}>
              <Text style={s.workoutTitle}>{shown.title}</Text>
              <Text style={s.muted}>about {shown.minutes} min</Text>
            </View>
            <Text style={s.summary}>{shown.summary}</Text>
            <View style={{ marginTop: space.sm }}>
              {shown.items.map((it) => (
                <View key={it.exercise.id} style={s.exRow}>
                  <Text style={s.exName} numberOfLines={1}>
                    {it.exercise.name}
                  </Text>
                  <Text style={s.exRx}>{rxText(it.exercise, it.rx)}</Text>
                </View>
              ))}
            </View>
            <View style={{ marginTop: space.md }}>
              <Button title={`Start ${shown.title}`} onPress={() => start(shown)} />
            </View>
          </Card>
        )}

        <SectionTitle>Your week</SectionTitle>
        <Card style={{ paddingVertical: space.xs }}>
          {workouts.map((w, i) => {
            const done = week.keys.has(w.key);
            const active = i === shownIndex;
            return (
              <Pressable
                key={w.key}
                onPress={() => setPicked(i)}
                disabled={!!draft}
                accessibilityRole="button"
                accessibilityLabel={`${w.title}, ${w.summary}${done ? ', done this week' : i === nextIndex ? ', next up' : ''}`}
                accessibilityState={{ selected: active, disabled: !!draft }}
                style={({ pressed }) => [s.weekRow, i > 0 && s.divider, pressed && { opacity: 0.7 }]}
              >
                <View style={[s.badge, done ? { backgroundColor: colors.primaryDark } : { borderColor: active ? colors.primary : colors.border, borderWidth: 1.5 }]}>
                  {done ? (
                    <Ionicons name="checkmark" size={18} color={colors.white} />
                  ) : (
                    <Text style={[s.badgeText, active && { color: colors.primary }]}>{w.key}</Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.weekTitle, active && { color: colors.primary }]}>{w.title}</Text>
                  <Text style={s.muted} numberOfLines={1}>
                    {w.summary}
                  </Text>
                </View>
                <Text style={s.muted}>{done ? 'Done' : i === nextIndex ? 'Next' : `${w.minutes} min`}</Text>
              </Pressable>
            );
          })}
        </Card>

        <SectionTitle>History</SectionTitle>
        {sessions.length ? (
          <Card style={{ paddingVertical: space.xs }}>
            {sessions.slice(0, 10).map((x, i) => (
              <Pressable
                key={x.id}
                onPress={() => setOpened(x)}
                accessibilityRole="button"
                accessibilityLabel={`${x.title}, ${dayTitle(x.performed_on, today)}. Show sets`}
                style={({ pressed }) => [s.weekRow, i > 0 && s.divider, pressed && { opacity: 0.7 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.weekTitle}>{x.title}</Text>
                  <Text style={s.muted}>
                    {dayTitle(x.performed_on, today)} · {minutesBetween(x.started_at, x.finished_at)} min · {x.workout_sets.length}{' '}
                    {x.workout_sets.length === 1 ? 'set' : 'sets'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </Card>
        ) : (
          <Text style={s.muted}>Your finished workouts show up here.</Text>
        )}
        <Text style={s.footnote}>
          Exercises come from our curated library. It’s an early draft that a coach hasn’t reviewed yet, so stop any
          exercise that hurts.
        </Text>
      </ScrollView>

      {opened ? (
        <SessionSheet
          session={opened}
          names={names}
          onClose={() => setOpened(null)}
          onDeleted={() => {
            setOpened(null);
            load();
          }}
        />
      ) : null}
    </Screen>
  );
}

function SessionSheet({
  session,
  names,
  onClose,
  onDeleted,
}: {
  session: SessionWithSets;
  names: Map<string, Exercise>;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groups: { position: number; exerciseId: string; sets: SessionWithSets['workout_sets'] }[] = [];
  for (const set of session.workout_sets) {
    const g = groups.find((x) => x.position === set.position);
    if (g) g.sets.push(set);
    else groups.push({ position: set.position, exerciseId: set.exercise_id, sets: [set] });
  }
  const setText = (x: SessionWithSets['workout_sets'][number]) =>
    x.seconds != null
      ? `${x.seconds} s`
      : x.weight_kg
        ? `${fmtKg(Number(x.weight_kg))} kg × ${x.reps ?? 0}`
        : `${x.reps ?? 0}`;
  const remove = async () => {
    const ok = await confirmAsync('Delete workout?', `${session.title} from ${dayTitle(session.performed_on)} and its sets will be gone.`);
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await deleteSession(session.id);
      onDeleted();
    } catch (e) {
      setError(errorMessage(e, 'Could not delete this workout.'));
      setBusy(false);
    }
  };
  return (
    <Sheet visible title={`${session.title} · ${dayTitle(session.performed_on)}`} onClose={onClose}>
      <ScrollView style={{ maxHeight: 420 }}>
        <Text style={[s.muted, { marginBottom: space.sm }]}>
          {new Date(session.started_at).toTimeString().slice(0, 5)}–{new Date(session.finished_at).toTimeString().slice(0, 5)} ·{' '}
          {minutesBetween(session.started_at, session.finished_at)} min
        </Text>
        {groups.map((g) => {
          const e = names.get(g.exerciseId);
          return (
            <View key={g.position} style={{ marginBottom: space.sm }}>
              <Text style={s.weekTitle}>{e?.name ?? 'Exercise'}</Text>
              <Text style={s.muted}>
                {g.sets.map(setText).join(' · ')}
                {e?.unilateral ? ' a side' : ''}
              </Text>
            </View>
          );
        })}
      </ScrollView>
      {error ? <ErrorNote message={error} /> : null}
      <Pressable onPress={remove} disabled={busy} accessibilityRole="button" style={s.deleteBtn}>
        {busy ? <ActivityIndicator color={colors.danger} /> : <Text style={s.deleteText}>Delete workout</Text>}
      </Pressable>
    </Sheet>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  h1: { fontSize: 28, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted, marginTop: 2 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  cardLabel: { fontSize: 13, fontWeight: '700', letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  big: { fontSize: 28, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'], marginTop: space.xs, marginBottom: space.sm },
  bigOf: { fontSize: 15, fontWeight: '600', color: colors.muted },
  note: { fontSize: 13, color: colors.muted, marginTop: space.sm },
  muted: { fontSize: 13, color: colors.muted },
  workoutTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  summary: { fontSize: 14, color: colors.muted, marginTop: 2 },
  exRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, paddingVertical: 5 },
  exName: { flex: 1, fontSize: 15, color: colors.text },
  exRx: { fontSize: 14, color: colors.muted, fontVariant: ['tabular-nums'] },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 15, fontWeight: '800', color: colors.text },
  weekTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  footnote: { fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: space.lg },
  deleteBtn: { alignSelf: 'center', paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: radius.md },
  deleteText: { fontSize: 15, fontWeight: '700', color: colors.danger },
}));
