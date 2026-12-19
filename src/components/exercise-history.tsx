import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { ErrorNote, Ionicons, Sheet } from '@/components/kit';
import { ProgressChart } from '@/components/progress-chart';
import { dayLabel, dayTitle } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { loadBests, loadExerciseHistory, type ExerciseSession } from '@/lib/training';
import {
  bestFor,
  bestText,
  fmtKg,
  lastSummary,
  recordKind,
  sessionTop,
  type Bests,
  type Exercise,
  type RecordKind,
} from '@/lib/training-core';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

const RECORD_LABEL: Record<RecordKind, string> = { weight: 'Heaviest set', reps: 'Most reps', seconds: 'Longest hold' };
const CHART_TITLE: Record<RecordKind, string> = {
  weight: 'Heaviest weight per workout',
  reps: 'Most reps in a set per workout',
  seconds: 'Longest hold per workout',
};
const CHART_UNIT: Record<RecordKind, number> = { weight: 0.5, reps: 1, seconds: 1 };
const valueText = (kind: RecordKind, v: number) => (kind === 'weight' ? `${fmtKg(v)} kg` : kind === 'reps' ? `${v} reps` : `${v} s`);
const shortDate = (iso: string) => dayLabel(iso).date;

/**
 * An exercise's history (board: training that "tracks history"): its record and when it was set, how often it's been
 * done, a chart of each workout's top set, and the latest workouts with their sets. From the workout logger.
 */
export function ExerciseHistorySheet({
  uid,
  exercise,
  inProgress,
  onClose,
}: {
  uid: string;
  /** The exercise to show; null keeps the sheet closed. */
  exercise: Exercise | null;
  /** Opened mid-workout: today's sets aren't saved yet. */
  inProgress?: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const { height } = useWindowDimensions();
  const [data, setData] = useState<{ id: string; bests: Bests | null; sessions: ExerciseSession[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!exercise) return;
    const id = ++request.current;
    setError(null);
    try {
      const [bests, sessions] = await Promise.all([loadBests([exercise.id]), loadExerciseHistory(uid, exercise.id)]);
      if (id === request.current) setData({ id: exercise.id, bests: bests.get(exercise.id) ?? null, sessions });
    } catch (e) {
      if (id === request.current) setError(errorMessage(e, 'Could not load this exercise’s history.'));
    }
  }, [uid, exercise]);

  useEffect(() => {
    load();
  }, [load]);

  if (!exercise) return null;
  const ready = data?.id === exercise.id ? data : null;
  const kind = recordKind(exercise);
  const best = ready ? bestFor(exercise, ready.bests) : null;
  const sessions = ready?.sessions ?? [];
  const points =
    kind && ready
      ? sessions
          .map((x) => ({ on: x.performedOn, value: sessionTop(kind, x.sets) }))
          .filter((p): p is { on: string; value: number } => p.value != null)
          .reverse()
      : [];
  const count = ready?.bests?.sessions ?? 0;
  const side = exercise.unilateral ? ' a side' : '';

  return (
    <Sheet visible title={exercise.name} onClose={onClose}>
      <ScrollView style={{ maxHeight: height * 0.7 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {error ? (
          <ErrorNote message={error} onRetry={load} />
        ) : !ready ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: space.lg }} />
        ) : !sessions.length ? (
          <Text style={s.empty}>
            Nothing logged yet. Your best and every workout with {exercise.name} show up here once you finish one.
          </Text>
        ) : (
          <>
            <View style={s.stats}>
              {kind && best ? (
                <View style={s.stat}>
                  <View style={s.statHead}>
                    <Ionicons name="trophy" size={14} color={colors.primary} />
                    <Text style={s.statLabel}>{RECORD_LABEL[kind]}</Text>
                  </View>
                  <Text style={s.statValue}>{bestText(best, exercise.unilateral)}</Text>
                  <Text style={s.statSub}>{dayTitle(best.on)}</Text>
                </View>
              ) : null}
              <View style={s.stat}>
                <Text style={s.statLabel}>Workouts</Text>
                <Text style={s.statValue}>{count}</Text>
                {ready.bests?.firstOn ? <Text style={s.statSub}>since {shortDate(ready.bests.firstOn)}</Text> : null}
              </View>
            </View>

            {kind && points.length >= 2 && width > 0 ? (
              <View style={{ marginTop: space.md }}>
                <Text style={s.section}>{CHART_TITLE[kind]}</Text>
                <ProgressChart
                  points={points}
                  unit={CHART_UNIT[kind]}
                  format={(v) => valueText(kind, v) + side}
                  width={width}
                  accessibilityLabel={`${CHART_TITLE[kind]}: ${valueText(kind, points[0].value)} on ${dayTitle(points[0].on)}, ${valueText(kind, points[points.length - 1].value)} on ${dayTitle(points[points.length - 1].on)}. The list below has every workout.`}
                />
              </View>
            ) : null}

            <Text style={[s.section, { marginTop: space.md }]}>Latest workouts</Text>
            {sessions.map((x, k) => {
              const record = best != null && x.performedOn === best.on;
              return (
                <View key={x.id} style={[s.row, k > 0 && s.divider]}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle}>
                      {dayTitle(x.performedOn)} · <Text style={s.rowMuted}>{x.title}</Text>
                    </Text>
                    <Text style={s.rowSets}>{lastSummary(exercise, x.sets) ?? '–'}</Text>
                  </View>
                  {record ? (
                    <View style={s.bestTag} accessibilityLabel="Set the best that day">
                      <Ionicons name="trophy" size={14} color={colors.primary} />
                      <Text style={s.bestTagText}>Best</Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
            {count > sessions.length ? (
              <Text style={s.note}>The latest {sessions.length} of {count} workouts.</Text>
            ) : null}
          </>
        )}
        {inProgress && !error ? <Text style={s.note}>Today’s sets show up here once you finish the workout.</Text> : null}
      </ScrollView>
    </Sheet>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  empty: { fontSize: 15, lineHeight: 21, color: colors.muted, marginVertical: space.md },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: {
    flex: 1,
    padding: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.muted, textTransform: 'uppercase' },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 4, fontVariant: ['tabular-nums'] },
  statSub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  section: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: colors.muted,
    textTransform: 'uppercase',
    marginBottom: space.xs,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  rowMuted: { fontWeight: '500', color: colors.muted },
  rowSets: { fontSize: 14, color: colors.text, marginTop: 2, fontVariant: ['tabular-nums'] },
  bestTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bestTagText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  note: { fontSize: 13, color: colors.muted, marginTop: space.sm, marginBottom: space.xs },
}));
