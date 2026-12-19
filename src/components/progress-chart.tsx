import { useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useTween } from '@/components/kit';
import { MONTHS, dayTitle } from '@/lib/dates';
import { daysBetween } from '@/lib/weight';
import { makeStyles, useTheme } from '@/providers/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Plot height (the date labels sit below it), the y-label gutter and the room kept above the top tick. */
const PLOT_H = 132;
const GUTTER = 38;
const PAD_TOP = 10;
const AXIS_H = 22;

/** Clean y ticks (3–4) covering min..max, never finer than `unit` (0.5 kg, 1 rep, 1 s), never below 0. */
function niceTicks(min: number, max: number, unit: number) {
  if (max - min < unit * 2) {
    const mid = (min + max) / 2;
    min = mid - unit;
    max = mid + unit;
  }
  const pad = (max - min) * 0.08;
  min -= pad;
  max += pad;
  const raw = (max - min) / 3;
  const step = [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200].filter((st) => st >= unit).find((st) => st >= raw) ?? 200;
  const lo = Math.max(0, Math.floor(min / step) * step);
  const hi = Math.max(Math.ceil(max / step) * step, lo + step);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 10) / 10);
  return { lo, hi, ticks, decimals: step % 1 ? 1 : 0 };
}

const axisDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
};

/**
 * One exercise's progress: a value per workout (heaviest weight, most reps or longest hold), oldest first, on a time
 * axis, with the line drawing in like the weight chart. Drag across it to read a workout; the list under it in the
 * history sheet is its table view.
 */
export function ProgressChart({
  points,
  unit,
  format,
  width,
  accessibilityLabel,
}: {
  /** Two or more, oldest first. */
  points: { on: string; value: number }[];
  /** The finest y step: 0.5 for kilograms, 1 for reps and seconds. */
  unit: number;
  format: (v: number) => string;
  width: number;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [scrub, setScrub] = useState<number | null>(null);
  const draw = useTween(1);

  const plotW = Math.max(1, width - GUTTER - 10);
  const first = points[0]?.on ?? '';
  const last = points[points.length - 1]?.on ?? first;
  const span = daysBetween(first, last);
  // On a time axis; workouts all on one day spread out evenly instead.
  const x = (i: number) =>
    GUTTER + (span > 0 ? daysBetween(first, points[i].on) / span : points.length > 1 ? i / (points.length - 1) : 0.5) * plotW;
  const values = points.map((p) => p.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values), unit);
  const y = (v: number) => PAD_TOP + (1 - (v - ticks.lo) / (ticks.hi - ticks.lo)) * (PLOT_H - PAD_TOP);

  const pts = points.map((p, i) => [x(i), y(p.value)] as const);
  const path = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const drawProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - draw.value) }));

  const pick = (e: GestureResponderEvent) => {
    const px = e.nativeEvent.locationX;
    let best = 0;
    let bestD = Infinity;
    pts.forEach(([qx], i) => {
      const d = Math.abs(qx - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    setScrub(best);
  };

  const sel = scrub != null ? points[scrub] : null;
  const TIP_W = 124;
  const tipLeft = sel && scrub != null ? Math.min(Math.max(x(scrub) - TIP_W / 2, 0), width - TIP_W) : 0;

  return (
    <View style={{ width, height: PLOT_H + AXIS_H }} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <Svg width={width} height={PLOT_H} style={StyleSheet.absoluteFill}>
        {ticks.ticks.map((t) => (
          <Line key={`g${t}`} x1={GUTTER} x2={GUTTER + plotW} y1={y(t)} y2={y(t)} stroke={colors.border} strokeWidth={1} />
        ))}
        <AnimatedPath
          d={path}
          stroke={colors.accent}
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={`${length} ${length}`}
          animatedProps={drawProps}
        />
        {pts.map(([px, py], i) => (
          <Circle key={i} cx={px} cy={py} r={4} fill={colors.accent} stroke={colors.card} strokeWidth={2} />
        ))}
        {sel && scrub != null ? (
          <>
            <Line x1={x(scrub)} x2={x(scrub)} y1={PAD_TOP / 2} y2={PLOT_H} stroke={colors.muted} strokeWidth={1} />
            <Circle cx={x(scrub)} cy={y(sel.value)} r={6} fill={colors.accent} stroke={colors.card} strokeWidth={2} />
          </>
        ) : null}
      </Svg>

      {ticks.ticks.map((t) => (
        <Text key={`t${t}`} style={[s.yLabel, { top: y(t) - 8 }]}>
          {t.toFixed(ticks.decimals)}
        </Text>
      ))}
      <Text style={[s.xLabel, { left: GUTTER }]}>{axisDate(first)}</Text>
      {last !== first ? <Text style={[s.xLabel, { right: 10, textAlign: 'right' }]}>{axisDate(last)}</Text> : null}

      {/* Drag to read a workout. Holds the gesture so a horizontal drag doesn't scroll the sheet. */}
      <View
        style={{ position: 'absolute', left: 0, top: 0, width, height: PLOT_H }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={() => setScrub(null)}
        onResponderTerminate={() => setScrub(null)}
        onResponderTerminationRequest={() => false}
      />
      {sel ? (
        <View pointerEvents="none" style={[s.tip, { left: tipLeft, width: TIP_W }]}>
          <Text style={s.tipValue}>{format(sel.value)}</Text>
          <Text style={s.tipSub}>{dayTitle(sel.on)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  yLabel: {
    position: 'absolute',
    left: 0,
    width: GUTTER - 8,
    textAlign: 'right',
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    fontVariant: ['tabular-nums'],
  },
  xLabel: { position: 'absolute', top: PLOT_H + 4, fontSize: 11, lineHeight: 16, color: colors.muted },
  tip: {
    position: 'absolute',
    top: 0,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  tipValue: { fontSize: 16, fontWeight: '800', color: colors.text },
  tipSub: { fontSize: 12, color: colors.muted, marginTop: 1 },
}));
