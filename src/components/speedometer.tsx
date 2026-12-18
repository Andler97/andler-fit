import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Line, Path, Polygon } from 'react-native-svg';
import { useTween } from '@/components/kit';
import { Particles } from '@/components/fx/particles';
import { makeStyles, useTheme } from '@/providers/theme';

/**
 * A speedometer-style gauge (the board's "Fasting shown in a speedometer fashion"): a 240° dial from lower left
 * to lower right with hour ticks, an optional shaded "redline" zone, a progress arc and a floating pointer that
 * swing to new values with the theme's sparks or bubbles, and free space in the middle for a digital readout.
 */

/** Dial angles, in degrees clockwise from 3 o'clock (the particle layer's convention). */
const START = 150;
const SWEEP = 240;
const TRACK = 12;

const AnimatedPath = Animated.createAnimatedComponent(Path);

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** SVG arc from `from` to `to` (degrees, clockwise). */
function arcPath(cx: number, cy: number, r: number, from: number, to: number) {
  const a = polar(cx, cy, r, from);
  const b = polar(cx, cy, r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

/** The height the dial needs for a given width: the arc's open bottom needs no room. */
export function speedometerHeight(size: number) {
  const r = size / 2 - TRACK;
  return Math.ceil(size / 2 + r * Math.sin((30 * Math.PI) / 180) + TRACK);
}

export function Speedometer({
  size,
  progress,
  max,
  step = 1,
  labelEvery = 4,
  zoneFrom,
  children,
  accessibilityLabel,
  accessibilityText,
}: {
  size: number;
  /** 0..1 of the dial. */
  progress: number;
  /** Scale maximum, in the dial's units (e.g. 16 for a 16-hour fast). */
  max: number;
  /** Tick spacing in units; a shorter tick marks each half step. */
  step?: number;
  /** A number every this many units (and at the end of the scale). */
  labelEvery?: number;
  /** Where the shaded zone starts, in units (e.g. the fat-burning checkpoint at 12 h). */
  zoneFrom?: number | null;
  /** The readout in the middle of the dial. */
  children?: ReactNode;
  accessibilityLabel: string;
  /** What the dial reads, for screen readers ("13 h 42 min of 16 h"). */
  accessibilityText: string;
}) {
  const theme = useTheme();
  const { colors } = theme;
  const s = useStyles();
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const value = useTween(p);

  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - TRACK; // the track's center line
  const height = speedometerHeight(size);
  const length = (r * SWEEP * Math.PI) / 180;
  const angleOf = (units: number) => START + (SWEEP * Math.max(0, Math.min(max, units))) / max;
  const zone = zoneFrom != null && zoneFrom > 0 && zoneFrom < max ? angleOf(zoneFrom) : null;

  const arc = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - value.value),
    strokeOpacity: value.value > 0.002 ? 1 : 0,
  }));
  const pointer = useAnimatedStyle(() => ({ transform: [{ rotate: `${START + SWEEP * value.value}deg` }] }));

  // Ticks every half step, longer on whole steps; numbers every `labelEvery` and at the end of the scale (the
  // last multiple is dropped when it would crowd the end).
  const ticks: { at: number; long: boolean }[] = [];
  for (let u = 0; u <= max + 1e-6; u += step / 2) ticks.push({ at: u, long: Math.abs(u / step - Math.round(u / step)) < 1e-6 });
  const labels: number[] = [];
  for (let u = 0; u <= max + 1e-6; u += labelEvery) labels.push(Math.round(u * 100) / 100);
  if (max - labels[labels.length - 1] > 1e-6) {
    if (max - labels[labels.length - 1] < labelEvery / 2) labels.pop();
    labels.push(max);
  }
  const inZone = (u: number) => zoneFrom != null && zone != null && u >= zoneFrom - 1e-6;
  const tickIn = r - TRACK / 2 - 4;
  const labelR = r - TRACK / 2 - 24;

  return (
    <View
      style={{ width: size, height, alignSelf: 'center' }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: accessibilityText }}
    >
      <Svg width={size} height={height} style={{ position: 'absolute' }}>
        <Path d={arcPath(cx, cy, r, START, START + SWEEP)} stroke={colors.border} strokeWidth={TRACK} strokeLinecap="round" fill="none" />
        {zone != null ? (
          <Path d={arcPath(cx, cy, r, zone, START + SWEEP)} stroke={colors.accent} strokeOpacity={0.3} strokeWidth={TRACK} strokeLinecap="round" fill="none" />
        ) : null}
        <AnimatedPath
          d={arcPath(cx, cy, r, START, START + SWEEP)}
          stroke={colors.accent}
          strokeWidth={TRACK}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${length} ${length}`}
          animatedProps={arc}
        />
        {ticks.map(({ at, long }) => {
          const a = angleOf(at);
          const p1 = polar(cx, cy, tickIn, a);
          const p2 = polar(cx, cy, tickIn - (long ? 9 : 5), a);
          return (
            <Line
              key={at}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={inZone(at) ? colors.accent : colors.muted}
              strokeOpacity={long ? 1 : 0.6}
              strokeWidth={long ? 2 : 1.2}
              strokeLinecap="round"
            />
          );
        })}
      </Svg>
      {labels.map((u) => {
        const at = polar(cx, cy, labelR, angleOf(u));
        return (
          <Text key={u} style={[s.tickLabel, { left: at.x - 16, top: at.y - 8 }, inZone(u) && { color: colors.primary }]}>
            {u}
          </Text>
        );
      })}
      <View style={[s.readout, { top: cy - 44, left: cx - r * 0.55, width: r * 1.1 }]}>{children}</View>
      {/* The pointer: a floating needle across the track, rotated about the dial's center. */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, pointer]}>
        <Svg width={size} height={size}>
          <Polygon
            points={`${cx + r - 24},${cy - 1.5} ${cx + r + TRACK / 2 + 4},${cy - 2.5} ${cx + r + TRACK / 2 + 7},${cy} ${cx + r + TRACK / 2 + 4},${cy + 2.5} ${cx + r - 24},${cy + 1.5}`}
            fill={colors.text}
          />
        </Svg>
      </Animated.View>
      <Particles
        fx={theme.fx}
        progress={value}
        path={{ type: 'arc', cx, cy, r, start: START, sweep: SWEEP }}
        moving={Math.round(p * 200)}
      />
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  tickLabel: {
    position: 'absolute',
    width: 32,
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
    color: colors.muted,
    fontVariant: ['tabular-nums'],
  },
  readout: { position: 'absolute', alignItems: 'center' },
}));
