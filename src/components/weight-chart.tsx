import { useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useTween } from '@/components/kit';
import { MONTHS, addDays, dayTitle } from '@/lib/dates';
import { daysBetween, fmtKg, type DayWeight } from '@/lib/weight';
import { makeStyles, useTheme } from '@/providers/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Plot height (the x-axis labels sit below it), the y-label gutter and the room kept above the top tick. */
const PLOT_H = 184;
const GUTTER = 38;
const PAD_TOP = 12;
const AXIS_H = 22;
/** Past this many days, raw weigh-ins shrink to small unringed dots: the trend line carries the story. */
const DENSE_DAYS = 120;

/** Clean y ticks (3–5) covering min..max, in 0.1–50 kg steps. */
function niceTicks(min: number, max: number) {
  if (max - min < 0.6) {
    const mid = (min + max) / 2;
    min = mid - 0.3;
    max = mid + 0.3;
  }
  const pad = (max - min) * 0.06;
  min -= pad;
  max += pad;
  const raw = (max - min) / 3;
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].find((st) => st >= raw) ?? 50;
  const lo = Math.floor(min / step) * step;
  const hi = Math.max(Math.ceil(max / step) * step, lo + step);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 10) / 10);
  return { lo, hi, ticks, decimals: step < 1 ? 1 : 0 };
}

function axisDate(day: string, longRange: boolean): string {
  const [y, m, d] = day.split('-').map(Number);
  return longRange ? `${MONTHS[m - 1].slice(0, 3)} \u2019${String(y).slice(2)}` : `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

/**
 * Weight over a date range: the smoothed trend as the line, each day's weigh-in as a muted dot, the target as a
 * dashed reference line. Drag across it to read a day (crosshair + tooltip); the list under it is its table view.
 * Remount it (a new `key`) to replay the draw-in when the range changes.
 */
export function WeightChart({
  daily,
  trend,
  from,
  to,
  target,
  width,
  accessibilityLabel,
}: {
  /** Weigh-ins inside the range, one per day, oldest first. */
  daily: DayWeight[];
  /** The trend at those days. */
  trend: DayWeight[];
  from: string;
  to: string;
  target: number | null;
  width: number;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [scrub, setScrub] = useState<number | null>(null);
  const draw = useTween(1);

  const plotW = Math.max(1, width - GUTTER - 8);
  const span = Math.max(1, daysBetween(from, to));
  const x = (day: string) => GUTTER + (daysBetween(from, day) / span) * plotW;

  const values = [...daily.map((p) => p.kg), ...trend.map((p) => p.kg)];
  let lo = values.length ? Math.min(...values) : 0;
  let hi = values.length ? Math.max(...values) : 1;
  // The target joins the scale when it's within one data span of the data; farther off, it would flatten the
  // line, so it shows as a note at the edge instead.
  const dataSpan = Math.max(hi - lo, 1);
  const targetIn = target != null && target >= lo - dataSpan && target <= hi + dataSpan;
  if (targetIn && target != null) {
    lo = Math.min(lo, target);
    hi = Math.max(hi, target);
  }
  const ticks = niceTicks(lo, hi);
  const y = (kg: number) => PAD_TOP + (1 - (kg - ticks.lo) / (ticks.hi - ticks.lo)) * (PLOT_H - PAD_TOP);

  const pts = trend.map((p) => [x(p.day), y(p.kg)] as const);
  const path = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const drawProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - draw.value) }));

  const dense = span > DENSE_DAYS;
  const longRange = span > 200;
  const lastTrend = pts.length ? pts[pts.length - 1] : null;
  const targetY = target != null && targetIn ? y(target) : null;
  // The target's label sits on the side of its line away from where the trend ends.
  const labelBelow = targetY != null && lastTrend != null && lastTrend[1] < targetY;

  const pick = (e: GestureResponderEvent) => {
    if (!daily.length) return;
    const px = e.nativeEvent.locationX;
    let best = 0;
    let bestD = Infinity;
    daily.forEach((p, i) => {
      const d = Math.abs(x(p.day) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    setScrub(best);
  };

  const sel = scrub != null ? daily[scrub] : null;
  const selTrend = sel ? trend.find((t) => t.day === sel.day) : null;
  const TIP_W = 132;
  const tipLeft = sel ? Math.min(Math.max(x(sel.day) - TIP_W / 2, 0), width - TIP_W) : 0;

  return (
    <View style={{ width, height: PLOT_H + AXIS_H }} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <Svg width={width} height={PLOT_H} style={StyleSheet.absoluteFill}>
        {ticks.ticks.map((t) => (
          <Line key={`g${t}`} x1={GUTTER} x2={GUTTER + plotW} y1={y(t)} y2={y(t)} stroke={colors.border} strokeWidth={1} />
        ))}
        {targetY != null ? (
          <Line
            x1={GUTTER}
            x2={GUTTER + plotW}
            y1={targetY}
            y2={targetY}
            stroke={colors.muted}
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
        ) : null}
        {daily.map((p) => (
          <Circle
            key={p.day}
            cx={x(p.day)}
            cy={y(p.kg)}
            r={dense ? 2 : 3.5}
            fill={colors.muted}
            fillOpacity={dense ? 0.7 : 1}
            stroke={dense ? undefined : colors.card}
            strokeWidth={dense ? 0 : 2}
          />
        ))}
        {pts.length > 1 ? (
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
        ) : null}
        {sel ? (
          <>
            <Line x1={x(sel.day)} x2={x(sel.day)} y1={PAD_TOP / 2} y2={PLOT_H} stroke={colors.muted} strokeWidth={1} />
            <Circle cx={x(sel.day)} cy={y(sel.kg)} r={5} fill={colors.accent} stroke={colors.card} strokeWidth={2} />
          </>
        ) : null}
      </Svg>

      {ticks.ticks.map((t) => (
        <Text key={`t${t}`} style={[s.yLabel, { top: y(t) - 8 }]}>
          {t.toFixed(ticks.decimals)}
        </Text>
      ))}
      {targetY != null && target != null ? (
        <Text style={[s.refLabel, { top: labelBelow ? targetY + 3 : targetY - 17 }]}>Target {fmtKg(target)}</Text>
      ) : target != null ? (
        <Text style={[s.refLabel, target < ticks.lo ? { top: PLOT_H - 16 } : { top: 0 }]}>
          {`Target ${fmtKg(target)} ${target < ticks.lo ? '\u2193' : '\u2191'}`}
        </Text>
      ) : null}

      <Text style={[s.xLabel, { left: GUTTER }]}>{axisDate(from, longRange)}</Text>
      {plotW > 220 ? (
        <Text style={[s.xLabel, { left: GUTTER + plotW / 2 - 40, width: 80, textAlign: 'center' }]}>
          {axisDate(addDays(from, Math.round(span / 2)), longRange)}
        </Text>
      ) : null}
      <Text style={[s.xLabel, { right: 8, textAlign: 'right' }]}>{axisDate(to, longRange)}</Text>

      {/* Drag to read a day. Holds the gesture so a horizontal drag doesn't scroll the page. */}
      <View
        style={{ position: 'absolute', left: 0, top: 0, width, height: PLOT_H }}
        onStartShouldSetResponder={() => daily.length > 0}
        onMoveShouldSetResponder={() => daily.length > 0}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={() => setScrub(null)}
        onResponderTerminate={() => setScrub(null)}
        onResponderTerminationRequest={() => false}
      />
      {sel ? (
        <View pointerEvents="none" style={[s.tip, { left: tipLeft, width: TIP_W }]}>
          <Text style={s.tipValue}>{fmtKg(sel.kg)} kg</Text>
          <Text style={s.tipSub}>{dayTitle(sel.day)}</Text>
          {selTrend ? <Text style={s.tipSub}>Trend {fmtKg(selTrend.kg)}</Text> : null}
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
  refLabel: { position: 'absolute', right: 8, fontSize: 11, lineHeight: 14, fontWeight: '600', color: colors.muted },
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
