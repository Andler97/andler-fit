import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Card, IconButton, Ionicons } from '@/components/kit';
import { addDays, dayTitle } from '@/lib/dates';
import {
  daysBetween,
  fmtKg,
  fmtSignedKg,
  paceOf,
  plannedRate,
  trendSeries,
  weeklyRate,
  type DayWeight,
  type Pace,
} from '@/lib/weight';
import type { Goal } from '@/types/db';
import { space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

const SPARK_H = 34;
/** Days of trend in the card's line. */
const SPARK_DAYS = 30;

const PACE_TEXT: Record<Pace, string> = {
  on: 'on pace',
  slow: 'slower than planned',
  fast: 'faster than planned',
  flat: 'flat',
  wrong: 'wrong way',
  steady: 'holding steady',
  drift: 'drifting',
};

/**
 * The diary's weight card (under a "Weight" section title): the viewed day's weigh-in or the last one before it,
 * and the weekly pace with a small trend line as of that day. Like a meal card, the whole card is a touch target
 * (it opens the weight screen) with no role of its own, so RN-web doesn't nest the + <button> in another <button>;
 * screen readers get the labelled summary and the +.
 */
export function WeightCard({
  weights,
  day,
  today,
  goal,
  onOpen,
  onLog,
}: {
  /** Daily weigh-ins, oldest first; null when they couldn't load. */
  weights: DayWeight[] | null;
  day: string;
  today: string;
  goal: Goal | null;
  onOpen: () => void;
  onLog: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [sparkWidth, setSparkWidth] = useState(0);

  const upTo = (weights ?? []).filter((p) => p.day <= day);
  const last = upTo.length ? upTo[upTo.length - 1] : null;
  const own = last?.day === day ? last : null;
  const rate = weeklyRate(upTo, day);
  const planned = plannedRate(goal);
  const pace = rate != null && planned != null ? paceOf(rate, planned) : null;
  const good = pace === 'on' || pace === 'steady';
  const trend = trendSeries(upTo).filter((p) => p.day >= addDays(day, -SPARK_DAYS));
  const isToday = day === today;

  const title = weights == null ? 'Weigh-ins unavailable' : own ? null : last ? `Not logged${isToday ? ' today' : ''}` : 'No weigh-ins yet';
  const sub =
    weights == null
      ? 'Pull down to try again.'
      : own
        ? isToday
          ? 'Today'
          : 'Logged this day'
        : last
          ? `Last: ${fmtKg(last.kg)} kg, ${dayTitle(last.day, today)}`
          : 'Log one to start your trend.';
  const paceLabel = rate != null ? `${fmtSignedKg(rate)} kilograms a week${pace ? `, ${PACE_TEXT[pace]}` : ''}` : '';

  return (
    <Pressable onPress={onOpen} accessible={false} style={({ pressed }) => [s.wrap, pressed && { opacity: 0.85 }]}>
      <Card>
        <View style={s.head}>
          <View
            style={{ flex: 1 }}
            accessible
            accessibilityLabel={[own ? `${fmtKg(own.kg)} kilograms` : title, sub, paceLabel].filter(Boolean).join('. ')}
          >
            {own ? (
              <Text style={s.value}>
                {fmtKg(own.kg)}
                <Text style={s.unit}> kg</Text>
              </Text>
            ) : (
              <Text style={s.title}>{title}</Text>
            )}
            <Text style={s.sub} numberOfLines={1}>
              {sub}
            </Text>
          </View>
          {weights != null ? (
            <IconButton
              icon={own ? 'create-outline' : 'add'}
              variant="filled"
              size={44}
              label={own ? `Edit the weigh-in for ${dayTitle(day, today)}` : `Log weight for ${dayTitle(day, today)}`}
              onPress={onLog}
            />
          ) : null}
        </View>
        {trend.length >= 2 || rate != null ? (
          <View style={s.trendRow}>
            <View style={{ flex: 1 }} onLayout={(e) => setSparkWidth(Math.floor(e.nativeEvent.layout.width))}>
              {trend.length >= 2 && sparkWidth > 0 ? <Spark points={trend} width={sparkWidth} /> : null}
            </View>
            {rate != null ? (
              <View style={s.pace}>
                <Text style={s.paceValue}>{fmtSignedKg(rate)} kg/wk</Text>
                {pace ? (
                  <View style={s.paceNote}>
                    {pace !== 'flat' && pace !== 'slow' && pace !== 'fast' ? (
                      <Ionicons
                        name={good ? 'checkmark-circle' : 'alert-circle'}
                        size={13}
                        color={good ? colors.green : colors.amber}
                      />
                    ) : null}
                    <Text style={s.paceText}>{PACE_TEXT[pace]}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
      </Card>
    </Pressable>
  );
}

/** The trend as a bare line with its newest point marked: shape only, the numbers sit beside it. */
function Spark({ points, width }: { points: DayWeight[]; width: number }) {
  const { colors } = useTheme();
  const first = points[0].day;
  const span = Math.max(1, daysBetween(first, points[points.length - 1].day));
  const kgs = points.map((p) => p.kg);
  let lo = Math.min(...kgs);
  let hi = Math.max(...kgs);
  // At least 1 kg of height, so a few hundred grams don't look like a cliff.
  if (hi - lo < 1) {
    const mid = (hi + lo) / 2;
    lo = mid - 0.5;
    hi = mid + 0.5;
  }
  const pad = 5;
  const xy = points.map((p) => ({
    x: pad + ((width - 2 * pad) * daysBetween(first, p.day)) / span,
    y: pad + ((SPARK_H - 2 * pad) * (hi - p.kg)) / (hi - lo),
  }));
  const d = xy.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ');
  const end = xy[xy.length - 1];
  return (
    <Svg width={width} height={SPARK_H}>
      <Path d={d} stroke={colors.accent} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={end.x} cy={end.y} r={4} fill={colors.accent} stroke={colors.card} strokeWidth={2} />
    </Svg>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  wrap: { marginBottom: space.sm },
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  value: { fontSize: 24, fontWeight: '800', color: colors.text },
  unit: { fontSize: 15, fontWeight: '700', color: colors.muted },
  sub: { fontSize: 14, color: colors.muted, marginTop: 4 },
  trendRow: { flexDirection: 'row', alignItems: 'center', marginTop: space.sm, gap: space.md },
  pace: { alignItems: 'flex-end' },
  paceValue: { fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  paceNote: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  paceText: { fontSize: 12, color: colors.muted },
}));
