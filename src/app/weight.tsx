import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, ErrorNote, IconButton, Ionicons, Pill, ProgressBar, Screen, SectionTitle } from '@/components/kit';
import { CoachLines } from '@/components/coach';
import { WeighInSheet } from '@/components/weigh-in-sheet';
import { WeightChart } from '@/components/weight-chart';
import { weightLines } from '@/lib/coach';
import { addDays, dayTitle, todayLocalISO } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { loadActiveGoal } from '@/lib/goals';
import {
  RANGES,
  dailyWeights,
  daysBetween,
  fmtKg,
  fmtSignedKg,
  fmtWeeks,
  loadWeights,
  plannedRate,
  targetReached,
  trendSeries,
  weeklyRate,
  weeksToTarget,
  type RangeKey,
} from '@/lib/weight';
import type { Goal, WeightLog } from '@/types/db';
import { space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';
import { useAuth } from '@/providers/auth';

/** Weigh-ins listed at a time; "Show more" adds this many. */
const PAGE = 60;

/**
 * Weight log and trend (board MVP): the latest weigh-in, change, weekly pace and distance to the target, a chart
 * over a chosen range, and the weigh-ins in that range (tap one to edit or delete it).
 */
export default function WeightScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session?.user.id;
  const today = todayLocalISO();
  const [data, setData] = useState<{ rows: WeightLog[]; goal: Goal | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<RangeKey>('3m');
  const [sheetDay, setSheetDay] = useState<string | null>(null);
  const [chartWidth, setChartWidth] = useState(0);
  const [shown, setShown] = useState(PAGE);

  const load = useCallback(async () => {
    if (!uid) return;
    try {
      const [rows, goal] = await Promise.all([loadWeights(uid), loadActiveGoal(uid)]);
      setData({ rows, goal });
      setError(null);
    } catch (e) {
      setError(errorMessage(e, 'Could not load your weigh-ins.'));
    }
  }, [uid]);

  useEffect(() => {
    load();
  }, [load]);

  const daily = useMemo(() => dailyWeights(data?.rows ?? []), [data]);
  const trend = useMemo(() => trendSeries(daily), [daily]);
  const byDay = useMemo(() => Object.fromEntries(daily.map((p) => [p.day, p.kg])), [daily]);

  const goal = data?.goal ?? null;
  const latest = daily.length ? daily[daily.length - 1] : null;
  const now = trend.length ? trend[trend.length - 1].kg : null;
  const target = goal?.target_weight_kg != null ? Number(goal.target_weight_kg) : null;
  const start = goal?.start_weight_kg != null ? Number(goal.start_weight_kg) : null;
  const planned = plannedRate(goal);
  const rate = weeklyRate(daily, today);
  const reached = now != null && targetReached(goal, now);
  const weeks = target != null && now != null ? weeksToTarget(now, target, rate) : null;

  const rangeDef = RANGES.find((r) => r.key === range) ?? RANGES[1];
  const from = rangeDef.days != null ? addDays(today, -rangeDef.days) : (daily[0]?.day ?? addDays(today, -30));
  const chartFrom = from < today ? from : addDays(today, -7);
  const inRange = daily.filter((p) => p.day >= chartFrom);
  const trendInRange = trend.filter((p) => p.day >= chartFrom);
  const change = trendInRange.length >= 2 ? trendInRange[trendInRange.length - 1].kg - trendInRange[0].kg : null;

  // Progress from the goal's start weight toward its target, along the goal's direction.
  const total = target != null && start != null ? Math.abs(start - target) : 0;
  const moved = target != null && start != null && now != null && total > 0 ? (start - now) * Math.sign(start - target) : 0;
  // Targets come from the weight the goal was set at; a few kilos later they're stale.
  const staleTargets = start != null && now != null && Math.abs(now - start) >= 2;

  const good = (delta: number | null): 'good' | 'bad' | 'neutral' => {
    if (delta == null || Math.abs(delta) < 0.05 || planned == null || planned === 0) return 'neutral';
    return Math.sign(delta) === Math.sign(planned) ? 'good' : 'bad';
  };

  const list = [...inRange].reverse();
  const summary = latest
    ? `Weight chart, ${rangeDef.name}: ${inRange.length} weigh-ins` +
      (trendInRange.length ? `, trend from ${fmtKg(trendInRange[0].kg)} to ${fmtKg(trendInRange[trendInRange.length - 1].kg)} kg` : '') +
      (target != null ? `, target ${fmtKg(target)} kg` : '') +
      '. The list below has every weigh-in.'
    : 'No weigh-ins yet.';

  return (
    <Screen>
      <View style={s.header}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <Text style={s.title}>Weight</Text>
        <View style={{ width: 40 }} />
      </View>

      {!data && !error ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: space.md }}>
          {error ? <ErrorNote message={error} onRetry={load} /> : null}

          {data ? (
            <>
              <CoachLines
                style={{ marginBottom: space.md }}
                lines={weightLines({
                  count: daily.length,
                  daysSinceLast: latest ? daysBetween(latest.day, today) : null,
                  rate,
                  planned,
                  reached,
                })}
              />

              <Card style={{ marginBottom: space.md }}>
                <Text style={s.caption}>Latest weigh-in</Text>
                {latest ? (
                  <>
                    <Text style={s.hero}>
                      {fmtKg(latest.kg)}
                      <Text style={s.heroUnit}> kg</Text>
                    </Text>
                    <Text style={s.sub}>{dayTitle(latest.day, today)}</Text>
                  </>
                ) : (
                  <Text style={[s.sub, { marginTop: space.xs }]}>No weigh-ins yet.</Text>
                )}
                <View style={{ height: space.md }} />
                <Button title="Log weight" onPress={() => setSheetDay(today)} />
              </Card>

              {latest ? (
                <View style={s.tiles}>
                  <Tile
                    label="Change"
                    value={change != null ? `${fmtSignedKg(change)} kg` : '—'}
                    sub={rangeDef.name}
                    mood={good(change)}
                  />
                  <Tile
                    label="Weekly pace"
                    value={rate != null ? `${fmtSignedKg(rate)} kg` : '—'}
                    sub={
                      rate == null
                        ? 'needs a week'
                        : planned == null
                          ? ''
                          : planned === 0
                            ? 'plan: hold steady'
                            : `plan ${fmtSignedKg(planned)} kg`
                    }
                    mood={good(rate)}
                  />
                  <Tile
                    label="To target"
                    value={target != null && now != null ? `${fmtKg(Math.abs(target - now))} kg` : '—'}
                    sub={
                      target == null
                        ? 'no target set'
                        : reached
                          ? 'reached'
                          : weeks != null
                            ? fmtWeeks(weeks)
                            : 'not at this pace'
                    }
                  />
                </View>
              ) : null}

              {target != null && start != null && total > 0 && now != null ? (
                <Card style={{ marginBottom: space.md }}>
                  <View style={s.rowBetween}>
                    <Text style={s.label}>Progress to target</Text>
                    <Text style={s.value}>
                      {fmtKg(Math.max(0, Math.min(moved, total)))} of {fmtKg(total)} kg
                    </Text>
                  </View>
                  <View style={{ height: space.sm }} />
                  <ProgressBar progress={moved / total} />
                  <Text style={[s.sub, { marginTop: space.sm }]}>
                    From {fmtKg(start)} kg when you set the goal to {fmtKg(target)} kg.
                  </Text>
                </Card>
              ) : null}

              {daily.length ? (
                <>
                  <View style={s.pills}>
                    {RANGES.map((r) => (
                      <Pill
                        key={r.key}
                        label={r.label}
                        active={range === r.key}
                        onPress={() => {
                          setRange(r.key);
                          setShown(PAGE);
                        }}
                      />
                    ))}
                  </View>
                  <Card style={{ marginBottom: space.md }}>
                    <View onLayout={(e) => setChartWidth(Math.floor(e.nativeEvent.layout.width))}>
                      {chartWidth > 0 ? (
                        inRange.length ? (
                          <WeightChart
                            key={`${range}-${daily.length}-${latest?.kg}`}
                            daily={inRange}
                            trend={trendInRange}
                            from={chartFrom}
                            to={today}
                            target={target}
                            width={chartWidth}
                            accessibilityLabel={summary}
                          />
                        ) : (
                          <Text style={[s.sub, { paddingVertical: space.lg, textAlign: 'center' }]}>
                            No weigh-ins in the {rangeDef.name}.
                          </Text>
                        )
                      ) : null}
                    </View>
                    {inRange.length ? (
                      <Text style={[s.sub, { marginTop: space.xs }]}>
                        Line: your trend, which smooths out daily ups and downs. Dots: your weigh-ins. Drag across the
                        chart to read a day.
                      </Text>
                    ) : null}
                  </Card>
                </>
              ) : null}

              {staleTargets && start != null && now != null ? (
                <Card style={{ marginBottom: space.md }}>
                  <View style={s.noticeRow}>
                    <Ionicons name="refresh-circle" size={22} color={colors.primary} />
                    <Text style={[s.body, { flex: 1 }]}>
                      Your targets were worked out at {fmtKg(start)} kg and your trend is {fmtKg(now)} kg now. Update
                      them so your calories keep fitting.
                    </Text>
                  </View>
                  <View style={{ height: space.sm }} />
                  <Button title="Update targets" variant="secondary" onPress={() => router.push('/edit-goal')} />
                </Card>
              ) : null}

              {list.length ? (
                <>
                  <SectionTitle>Weigh-ins</SectionTitle>
                  <Card style={{ paddingVertical: 0 }}>
                    {list.slice(0, shown).map((p, i) => {
                      const prev = list[i + 1];
                      const delta = prev ? p.kg - prev.kg : null;
                      return (
                        <Pressable
                          key={p.day}
                          onPress={() => setSheetDay(p.day)}
                          accessibilityRole="button"
                          accessibilityLabel={`${dayTitle(p.day, today)}, ${fmtKg(p.kg)} kilograms`}
                          accessibilityHint="Edit or delete this weigh-in"
                          style={({ pressed }) => [s.row, i > 0 && s.rowDivider, pressed && { opacity: 0.6 }]}
                        >
                          <Text style={s.rowDay}>{dayTitle(p.day, today)}</Text>
                          <Text style={s.rowDelta}>{delta != null ? fmtSignedKg(delta) : ''}</Text>
                          <Text style={s.rowKg}>{fmtKg(p.kg)} kg</Text>
                        </Pressable>
                      );
                    })}
                  </Card>
                  {list.length > shown ? (
                    <Pressable onPress={() => setShown((n) => n + PAGE)} accessibilityRole="button" style={s.more}>
                      <Text style={s.moreText}>Show more ({list.length - shown})</Text>
                    </Pressable>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}

      <WeighInSheet
        visible={sheetDay != null}
        uid={uid}
        day={sheetDay ?? today}
        existing={byDay}
        lastKg={latest?.kg ?? start}
        onClose={() => setSheetDay(null)}
        onSaved={load}
      />
    </Screen>
  );
}

/** A small stat: label, value and a note; `mood` colors the arrow (whether the change helps the goal). */
function Tile({ label, value, sub, mood }: { label: string; value: string; sub: string; mood?: 'good' | 'bad' | 'neutral' }) {
  const { colors } = useTheme();
  const s = useStyles();
  const icon = mood === 'good' ? 'checkmark-circle' : mood === 'bad' ? 'alert-circle' : null;
  return (
    <View style={s.tile} accessible accessibilityLabel={`${label}: ${value}${sub ? `, ${sub}` : ''}${mood === 'good' ? ', on track' : mood === 'bad' ? ', off track' : ''}`}>
      <Text style={s.tileLabel}>{label}</Text>
      <View style={s.tileValueRow}>
        <Text style={s.tileValue} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        {icon ? <Ionicons name={icon} size={15} color={mood === 'good' ? colors.green : colors.amber} /> : null}
      </View>
      {sub ? (
        <Text style={s.tileSub} numberOfLines={2}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(({ colors, cardShadow }) => ({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.md },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  caption: { fontSize: 12, fontWeight: '800', letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  hero: { fontSize: 48, lineHeight: 56, fontWeight: '800', color: colors.text, marginTop: space.xs },
  heroUnit: { fontSize: 20, fontWeight: '700', color: colors.muted },
  sub: { fontSize: 13, lineHeight: 18, color: colors.muted },
  body: { fontSize: 14, lineHeight: 20, color: colors.text },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  value: { fontSize: 15, fontWeight: '700', color: colors.text },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tiles: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  tile: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.sm,
    ...(cardShadow ? { boxShadow: cardShadow } : null),
  },
  tileLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },
  tileValueRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  tileValue: { flexShrink: 1, fontSize: 17, fontWeight: '800', color: colors.text },
  tileSub: { fontSize: 11, lineHeight: 15, color: colors.muted, marginTop: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.xs },
  noticeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, gap: space.sm },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowDay: { flex: 1, fontSize: 15, color: colors.text },
  rowDelta: { fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] },
  rowKg: { width: 76, textAlign: 'right', fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  more: { alignSelf: 'center', padding: space.sm, marginTop: space.xs },
  moreText: { fontSize: 14, fontWeight: '700', color: colors.primary },
}));
