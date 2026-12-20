import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';
import { IconButton, Ionicons, Sheet, useTween } from '@/components/kit';
import { WEEKDAYS, dayTitle, fromISODate } from '@/lib/dates';
import { STEP_GOAL, chartTop, fmtSteps, stepStatus, stepWeek, weekStats } from '@/lib/steps-core';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

/** Height of the bars' area, of the weekday labels under it, and of the right-hand room for the goal's label. */
const PLOT_H = 132;
const LABEL_H = 24;
const GUTTER = 46;

/**
 * The week behind Today's step count: a readout for the tapped day (the viewed day to start), a bar per day of the
 * 7 the iPhone keeps with the goal as a dashed line, the daily average and the days at goal, and the goal itself
 * (kept on the phone). Today's bar keeps growing while the sheet is open.
 */
export function StepsSheet({
  visible,
  onClose,
  counts,
  today,
  day,
  goal,
  onGoal,
}: {
  visible: boolean;
  onClose: () => void;
  counts: Record<string, number> | null;
  today: string;
  /** The day to start on (today when it's out of the week). */
  day: string;
  goal: number;
  onGoal: (goal: number) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const week = stepWeek(today);
  const [picked, setPicked] = useState(day);
  // Every opening starts on the day being viewed.
  useEffect(() => {
    if (visible) setPicked(day);
  }, [visible, day]);
  const selected = week.includes(picked) ? picked : today;
  const n = counts?.[selected] ?? null;
  const status = n != null ? stepStatus(n, goal, selected === today) : null;
  const stats = counts ? weekStats(counts, today, goal) : null;
  const unit = n === 1 ? ' step' : ' steps';
  // Today is still going, so the average is of the full days before it.
  const averageLabel = stats?.fullDays ? `${stats.fullDays}-day average` : 'Daily average';

  return (
    <Sheet visible={visible} title="Steps" onClose={onClose}>
      <View
        style={s.readout}
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${dayTitle(selected, today)}: ${n != null ? `${fmtSteps(n)}${unit}` : 'no count'}${status ? `. ${status.text}` : ''}.`}
      >
        <Text style={s.readDay}>{dayTitle(selected, today)}</Text>
        <Text style={s.readValue}>
          {n != null ? fmtSteps(n) : '—'}
          <Text style={s.readUnit}>{unit}</Text>
        </Text>
        <View style={s.subRow}>
          {status?.reached ? <Ionicons name="checkmark-circle" size={14} color={colors.green} /> : null}
          <Text style={s.sub}>{status ? status.text : ' '}</Text>
        </View>
      </View>

      <WeekBars week={week} counts={counts} goal={goal} today={today} selected={selected} onSelect={setPicked} />

      <View style={s.stats}>
        <View style={s.stat}>
          <Text style={s.statValue}>{stats?.average != null ? fmtSteps(stats.average) : '—'}</Text>
          <Text style={s.statLabel}>{averageLabel}</Text>
        </View>
        <View style={s.stat}>
          <Text style={s.statValue}>{stats ? `${stats.atGoal} of ${stats.counted}` : '—'}</Text>
          <Text style={s.statLabel}>Days at goal</Text>
        </View>
      </View>

      <GoalStepper goal={goal} onChange={onGoal} />

      <Text style={s.fine}>
        Your iPhone counts steps while you carry it and keeps the last 7 days. Apple Watch steps aren’t included.
        Steps stay on this phone.
      </Text>
    </Sheet>
  );
}

/** One bar per day, oldest left; tap a day to read it. The goal is the dashed line, labelled once on the right. */
function WeekBars({
  week,
  counts,
  goal,
  today,
  selected,
  onSelect,
}: {
  week: string[];
  counts: Record<string, number> | null;
  goal: number;
  today: string;
  selected: string;
  onSelect: (day: string) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [width, setWidth] = useState(0);
  const top = chartTop(
    week.map((d) => counts?.[d] ?? 0),
    goal,
  );
  const goalAt = useTween(goal / top);
  const goalStyle = useAnimatedStyle(() => ({ bottom: LABEL_H + goalAt.value * PLOT_H - GOAL_ROW / 2 }));
  const lineWidth = Math.max(0, width - GUTTER);

  return (
    <View style={s.chart} onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}>
      <View style={s.baseline} pointerEvents="none" />
      <View style={s.slots}>
        {week.map((d) => {
          const v = counts?.[d];
          const on = d === selected;
          const label = d === today ? 'Today' : WEEKDAYS[(fromISODate(d) ?? new Date()).getDay()];
          return (
            <Pressable
              key={d}
              onPress={() => onSelect(d)}
              // One day read at a time, like a row of pills.
              accessibilityRole="radio"
              accessibilityState={{ selected: on, checked: on }}
              aria-checked={on} // RN-web reads this one, not accessibilityState.checked
              accessibilityLabel={`${dayTitle(d, today)}: ${v != null ? `${fmtSteps(v)} steps` : 'no count'}${v != null && v >= goal ? ', goal reached' : ''}`}
              style={s.slot}
            >
              <View style={s.barArea}>
                <Bar frac={v != null ? v / top : 0} known={v != null} color={on ? colors.accent : colors.muted} />
              </View>
              <Text style={[s.dayLabel, on && s.dayLabelOn]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {width > 0 ? (
        <Animated.View style={[s.goalRow, goalStyle]} pointerEvents="none">
          <Svg width={lineWidth} height={2}>
            <Line x1={0} x2={lineWidth} y1={1} y2={1} stroke={colors.muted} strokeWidth={1.5} strokeDasharray="5 4" />
          </Svg>
          <Text style={s.goalLabel} numberOfLines={1}>
            {fmtSteps(goal)}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const GOAL_ROW = 16;

/**
 * A day's bar: grows in when the sheet opens and glides as the count or the scale changes. The picked day is in the
 * accent color, the others in the theme's gray (≥ 4.5:1 on the sheet; a faded accent was under 2:1).
 */
function Bar({ frac, known, color }: { frac: number; known: boolean; color: string }) {
  const s = useStyles();
  const h = useTween(Math.min(1, Math.max(0, frac)));
  // A day with no steps keeps a sliver, so it reads as zero rather than missing.
  const min = known ? 2 : 0;
  const grow = useAnimatedStyle(() => ({ height: Math.max(min, h.value * PLOT_H) }));
  return <Animated.View style={[s.barFill, { backgroundColor: color }, grow]} />;
}

/** The daily goal in 500-step steps; screen readers adjust it with a swipe up or down. */
function GoalStepper({ goal, onChange }: { goal: number; onChange: (goal: number) => void }) {
  const s = useStyles();
  const step = STEP_GOAL.step;
  const less = () => onChange(goal - step);
  const more = () => onChange(goal + step);
  return (
    <View style={s.goalStepper}>
      <Text style={s.goalTitle}>Daily goal</Text>
      <IconButton
        icon="remove"
        variant="light"
        size={40}
        label={`${fmtSteps(step)} fewer steps`}
        onPress={less}
        disabled={goal <= STEP_GOAL.min}
      />
      <Text
        style={s.goalValue}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Daily step goal"
        accessibilityValue={{ min: STEP_GOAL.min, max: STEP_GOAL.max, now: goal, text: `${fmtSteps(goal)} steps` }}
        // RN-web reads these, not accessibilityValue.
        aria-valuemin={STEP_GOAL.min}
        aria-valuemax={STEP_GOAL.max}
        aria-valuenow={goal}
        aria-valuetext={`${fmtSteps(goal)} steps`}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'increment' ? more() : less())}
      >
        {fmtSteps(goal)}
      </Text>
      <IconButton
        icon="add"
        variant="light"
        size={40}
        label={`${fmtSteps(step)} more steps`}
        onPress={more}
        disabled={goal >= STEP_GOAL.max}
      />
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  readout: { alignItems: 'center', paddingBottom: space.md },
  readDay: { fontSize: 14, fontWeight: '600', color: colors.muted },
  readValue: { fontSize: 34, fontWeight: '800', color: colors.text, marginTop: 2, fontVariant: ['tabular-nums'] },
  readUnit: { fontSize: 17, fontWeight: '700', color: colors.muted },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  sub: { fontSize: 14, color: colors.muted },
  chart: { height: PLOT_H + LABEL_H, marginBottom: space.md },
  baseline: {
    position: 'absolute',
    left: 0,
    right: GUTTER,
    bottom: LABEL_H,
    height: 1,
    backgroundColor: colors.border,
  },
  slots: { flexDirection: 'row', marginRight: GUTTER, height: PLOT_H + LABEL_H },
  slot: { flex: 1, alignItems: 'center' },
  barArea: { height: PLOT_H, width: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  barFill: { width: '58%', maxWidth: 28, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  dayLabel: { height: LABEL_H, paddingTop: 6, fontSize: 12, color: colors.muted },
  dayLabelOn: { color: colors.text, fontWeight: '700' },
  goalRow: { position: 'absolute', left: 0, right: 0, height: GOAL_ROW, flexDirection: 'row', alignItems: 'center' },
  goalLabel: {
    width: GUTTER,
    paddingLeft: 4,
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
    fontVariant: ['tabular-nums'],
  },
  stats: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  stat: { flex: 1, backgroundColor: colors.bg, borderRadius: radius.md, paddingVertical: space.sm, paddingHorizontal: space.md },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 13, color: colors.muted, marginTop: 2 },
  goalStepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  goalTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  goalValue: {
    minWidth: 76,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  fine: { fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: space.md },
}));
