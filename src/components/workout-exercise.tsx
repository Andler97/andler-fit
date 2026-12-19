import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Card, IconButton, Ionicons } from '@/components/kit';
import { MONTHS, fromISODate } from '@/lib/dates';
import { bestIn, bestText, fmtKg, rxText, type Block, type Exercise, type LoggedSet } from '@/lib/training-core';
import { isTimed, MAX_SETS, timerPhase, type DraftItem, type Missing, type RunningTimer } from '@/lib/workout-core';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

export const BLOCK_LABEL: Record<Block, string> = {
  strength: 'Strength',
  conditioning: 'HIIT',
  isometric: 'Hold',
  core: 'Core',
};

/** "1:30", "45 s". */
export const restText = (seconds: number) =>
  seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : `${seconds} s`;

const cap = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);
/** "12 Dec". */
const shortDay = (iso: string) => {
  const d = fromISODate(iso);
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}` : iso;
};

/** What a set was last time, for the Last column: "16 × 12", "12", "30 s". */
function previous(item: DraftItem, j: number): string {
  const p: LoggedSet | undefined = item.lastSets?.[j];
  if (!p) return '–';
  if (p.seconds != null) return `${p.seconds} s`;
  return p.weight_kg ? `${fmtKg(p.weight_kg)} × ${p.reps ?? 0}` : `${p.reps ?? 0}`;
}

const MISSING_TEXT: Record<Missing, string> = {
  weight: 'Type the weight you used, then tick the set.',
  reps: 'Type your reps, then tick the set.',
  seconds: 'Type the seconds, then tick the set.',
};

/**
 * One exercise of the workout in progress: what to do and why (last time, the best, today's target), how to do it,
 * its history, and a row per set to type the weight and reps (or run the hold/interval timer) and tick it off. A set
 * that beats the best gets a trophy.
 */
export function WorkoutExercise({
  index,
  count,
  item,
  exercise,
  swappedFrom,
  timer,
  now,
  missing,
  error,
  canSwap,
  records,
  onEdit,
  onTick,
  onStart,
  onStop,
  onAdd,
  onRemove,
  onSwap,
  onHistory,
}: {
  index: number;
  count: number;
  item: DraftItem;
  exercise: Exercise;
  /** The plan's exercise this one replaces today. */
  swappedFrom: Exercise | null;
  /** This exercise's running timer, if any. */
  timer: RunningTimer | null;
  now: number;
  missing: { set: number; field: Missing } | null;
  error: string | null;
  canSwap: boolean;
  /** Per set: a new best (`recordSets`). */
  records: boolean[];
  onEdit: (set: number, field: 'weight' | 'reps' | 'seconds', value: string) => void;
  onTick: (set: number) => void;
  onStart: (set: number) => void;
  onStop: () => void;
  onAdd: () => void;
  onRemove: () => void;
  onSwap: () => void;
  onHistory: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [howTo, setHowTo] = useState(false);
  const timed = isTimed(item);
  const done = item.sets.filter((x) => x.done).length;
  const complete = done === item.sets.length;
  const lastSet = item.sets[item.sets.length - 1];
  const name = exercise.name;
  const newBest = records.some(Boolean);
  // The record line, unless last time's sets show it already.
  const best = item.best && !bestIn(item.best, item.lastSets) ? item.best : null;

  return (
    <Card style={s.card}>
      <View style={s.topRow}>
        <Text style={s.block}>
          {BLOCK_LABEL[item.block]} · {index + 1} of {count}
        </Text>
        <View style={s.tags}>
          {newBest ? (
            <View style={s.doneTag} accessibilityLabel="New best today">
              <Ionicons name="trophy" size={15} color={colors.primary} />
              <Text style={s.doneTagText}>New best</Text>
            </View>
          ) : null}
          {complete ? (
            <View style={s.doneTag} accessibilityLabel="All sets done">
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
              <Text style={s.doneTagText}>Done</Text>
            </View>
          ) : canSwap ? (
            <IconButton
              icon="swap-horizontal"
              variant="light"
              size={34}
              label={`Swap ${name} for today`}
              onPress={onSwap}
            />
          ) : null}
        </View>
      </View>
      <Text style={s.name}>{name}</Text>
      <Text style={s.meta}>
        {rxText(exercise, item.rx)} · rest {restText(item.rx.rest)}
        {exercise.primary.length ? ` · ${exercise.primary.map(cap).join(', ')}` : ''}
      </Text>
      {swappedFrom ? (
        <Text style={s.swapped}>
          <Ionicons name="swap-horizontal" size={13} color={colors.muted} /> Swapped in for {swappedFrom.name} today
        </Text>
      ) : null}

      {item.last ? (
        <Text style={s.last}>
          Last time, {shortDay(item.last.on)}: <Text style={s.lastStrong}>{item.last.summary}</Text>
        </Text>
      ) : null}
      {best ? (
        <Text style={s.bestLine}>
          <Ionicons name="trophy" size={13} color={colors.muted} /> Best, {shortDay(best.on)}:{' '}
          <Text style={s.lastStrong}>{bestText(best, item.unilateral)}</Text>
        </Text>
      ) : null}
      {item.target.note ? (
        <View style={s.targetRow}>
          <Ionicons name="trending-up" size={16} color={colors.primary} style={{ marginTop: 1 }} />
          <Text style={s.target}>{item.target.note}</Text>
        </View>
      ) : null}

      <View style={s.links}>
        <Pressable
          onPress={() => setHowTo(!howTo)}
          accessibilityRole="button"
          accessibilityState={{ expanded: howTo }}
          accessibilityLabel={`How to do ${name}`}
          hitSlop={6}
          style={s.howToBtn}
        >
          <Text style={s.howToText}>How to</Text>
          <Ionicons name={howTo ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primary} />
        </Pressable>
        <Pressable
          onPress={onHistory}
          accessibilityRole="button"
          accessibilityLabel={`${name}: your history and best`}
          hitSlop={6}
          style={s.howToBtn}
        >
          <Ionicons name="stats-chart" size={14} color={colors.primary} />
          <Text style={s.howToText}>History</Text>
        </Pressable>
      </View>
      {howTo ? (
        <View style={s.cues}>
          {exercise.cues.map((c, k) => (
            <View key={k} style={s.cueRow}>
              <Text style={s.cueNum}>{k + 1}</Text>
              <Text style={s.cue}>{c}</Text>
            </View>
          ))}
          {exercise.secondary.length ? (
            <Text style={s.also}>Also works: {exercise.secondary.map(cap).join(', ')}</Text>
          ) : null}
        </View>
      ) : null}

      <View style={[s.row, s.headRow]} importantForAccessibility="no-hide-descendants">
        <Text style={[s.th, s.colSet]}>Set</Text>
        <Text style={[s.th, s.colPrev]}>Last</Text>
        {item.loaded ? <Text style={[s.th, s.colField]}>kg</Text> : null}
        <Text style={[s.th, s.colField]}>
          {timed ? (item.unilateral ? 'Sec a side' : 'Seconds') : item.unilateral ? 'Reps a side' : 'Reps'}
        </Text>
        {timed ? <View style={s.colBtn} /> : null}
        <View style={s.colBtn} />
      </View>

      {item.sets.map((set, j) => {
        const running = timer?.set === j ? timerPhase(timer, now) : null;
        const label = `Set ${j + 1}`;
        const miss = missing?.set === j ? missing.field : null;
        return (
          <View key={j} style={[s.row, s.setRow, set.done && s.setRowDone]}>
            {records[j] ? (
              <View style={[s.colSet, { alignItems: 'center' }]} accessibilityLabel={`${label}: new best`}>
                <Ionicons name="trophy" size={17} color={colors.primary} />
              </View>
            ) : (
              <Text style={[s.colSet, s.setNum, set.done && { color: colors.primary }]}>{j + 1}</Text>
            )}
            <Text style={[s.colPrev, s.prev]} numberOfLines={1}>
              {previous(item, j)}
            </Text>
            {item.loaded ? (
              <TextInput
                value={set.weight}
                onChangeText={(v) => onEdit(j, 'weight', v)}
                keyboardType="decimal-pad"
                placeholder="kg"
                placeholderTextColor={colors.muted}
                selectTextOnFocus
                maxLength={5}
                style={[s.colField, s.input, miss === 'weight' && s.inputMissing]}
                accessibilityLabel={`${label} weight in kilograms`}
              />
            ) : null}
            {running ? (
              <View style={[s.colField, s.liveCell]} accessibilityLabel={`${label} timer`}>
                <Text style={s.live}>
                  {running.phase === 'lead' ? 'Ready ' : running.phase === 'switch' ? 'Switch ' : ''}
                  {running.left}
                </Text>
              </View>
            ) : (
              <TextInput
                value={timed ? set.seconds : set.reps}
                onChangeText={(v) => onEdit(j, timed ? 'seconds' : 'reps', v)}
                keyboardType="number-pad"
                placeholder={timed ? 's' : '0'}
                placeholderTextColor={colors.muted}
                selectTextOnFocus
                maxLength={timed ? 4 : 3}
                style={[s.colField, s.input, (miss === 'reps' || miss === 'seconds') && s.inputMissing]}
                accessibilityLabel={`${label} ${timed ? 'seconds' : 'reps'}`}
              />
            )}
            {timed ? (
              <View style={s.colBtn}>
                {!set.done ? (
                  <IconButton
                    icon={running ? 'stop' : 'play'}
                    variant={running ? 'filled' : 'light'}
                    size={38}
                    label={running ? `Stop ${label}` : `Start the timer for ${label}`}
                    onPress={() => (running ? onStop() : onStart(j))}
                  />
                ) : null}
              </View>
            ) : null}
            <View style={s.colBtn}>
              <Pressable
                onPress={() => onTick(j)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: set.done }}
                aria-checked={set.done}
                accessibilityLabel={`${label} done${records[j] ? ', a new best' : ''}`}
                hitSlop={4}
                style={({ pressed }) => [s.tick, set.done && s.tickOn, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="checkmark" size={22} color={set.done ? colors.white : colors.muted} />
              </Pressable>
            </View>
          </View>
        );
      })}
      {missing ? <Text style={s.missing}>{MISSING_TEXT[missing.field]}</Text> : null}
      {error ? <Text style={s.missing}>{error}</Text> : null}

      <View style={s.footRow}>
        {item.sets.length < MAX_SETS ? (
          <Pressable onPress={onAdd} accessibilityRole="button" hitSlop={6} style={s.footBtn}>
            <Ionicons name="add" size={18} color={colors.primary} />
            <Text style={s.footText}>Add set</Text>
          </Pressable>
        ) : (
          <View />
        )}
        {item.sets.length > 1 && !lastSet.done ? (
          <Pressable
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel={`Remove set ${item.sets.length}`}
            hitSlop={6}
            style={s.footBtn}
          >
            <Text style={s.footMuted}>Remove set</Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  card: { marginBottom: space.md },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34 },
  tags: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  block: { fontSize: 12, fontWeight: '700', letterSpacing: 1.1, color: colors.muted, textTransform: 'uppercase' },
  doneTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  doneTagText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  name: { fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 2 },
  meta: { fontSize: 14, color: colors.muted, marginTop: 2, lineHeight: 20 },
  swapped: { fontSize: 13, color: colors.muted, marginTop: space.xs },
  last: { fontSize: 14, color: colors.muted, marginTop: space.sm },
  lastStrong: { color: colors.text, fontWeight: '600' },
  bestLine: { fontSize: 14, color: colors.muted, marginTop: 4 },
  targetRow: { flexDirection: 'row', gap: 6, marginTop: space.xs },
  target: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.primary, fontWeight: '600' },
  links: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginTop: space.sm },
  howToBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  howToText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  cues: { marginTop: space.xs, gap: 6 },
  cueRow: { flexDirection: 'row', gap: space.sm },
  cueNum: { width: 18, fontSize: 14, fontWeight: '800', color: colors.primary, textAlign: 'center' },
  cue: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  also: { fontSize: 13, color: colors.muted, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  headRow: { marginTop: space.md, marginBottom: 2 },
  th: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.muted,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  colSet: { width: 26, textAlign: 'center' },
  colPrev: { width: 60, textAlign: 'center' },
  colField: { flex: 1, minWidth: 50 },
  colBtn: { width: 40, alignItems: 'center' },
  setRow: { paddingVertical: 5, borderRadius: radius.sm },
  setRowDone: { backgroundColor: colors.primarySoft },
  setNum: { fontSize: 15, fontWeight: '800', color: colors.text },
  prev: { fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] },
  input: {
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 4,
  },
  inputMissing: { borderColor: colors.danger, borderWidth: 2 },
  liveCell: { height: 40, alignItems: 'center', justifyContent: 'center' },
  live: { fontSize: 18, fontWeight: '800', color: colors.primary, fontVariant: ['tabular-nums'] },
  tick: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  missing: { fontSize: 13, color: colors.danger, marginTop: space.xs },
  footRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm },
  footBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 },
  footText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  footMuted: { fontSize: 14, fontWeight: '600', color: colors.muted },
}));
