import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Card, IconButton, ProgressBar, Ring, Screen, SectionTitle, confirmAsync } from '@/components/kit';
import { useAuth } from '@/providers/auth';
import { todayLocalISO } from '@/lib/dates';
import { MEALS, deleteEntry, loadDay, mealRange, sumEntries } from '@/lib/diary';
import { errorMessage } from '@/lib/errors';
import { fmtNum } from '@/lib/food';
import type { FoodLogEntry, Goal, MealType } from '@/types/db';
import { colors, space } from '@/lib/theme';

export default function Today() {
  const { session } = useAuth();
  const router = useRouter();
  const uid = session?.user.id;
  const [entries, setEntries] = useState<FoodLogEntry[]>([]);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
    try {
      const day = await loadDay(uid, todayLocalISO());
      setEntries(day.entries);
      setGoal(day.goal);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, 'Could not load your diary.'));
    }
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const remove = async (entry: FoodLogEntry) => {
    const ok = await confirmAsync('Delete entry?', `Remove ${entry.food_name} from today?`);
    if (!ok) return;
    try {
      await deleteEntry(entry.id);
    } catch (e) {
      setError(errorMessage(e, 'Could not delete the entry.'));
    }
    load();
  };

  const totals = sumEntries(entries);
  const target = goal?.daily_calorie_target ?? null;
  const remaining = target != null ? Math.round(target - totals.kcal) : null;
  const dateLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: space.xl }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={st.header}>
          <Text style={st.h1}>Today</Text>
          <Text style={st.date}>{dateLabel}</Text>
        </View>

        {error ? <Text style={st.error}>{error}</Text> : null}

        <Card>
          <View style={st.summary}>
            <Stat label="Eaten" value={String(Math.round(totals.kcal))} />
            <Ring size={148} stroke={10} progress={target ? totals.kcal / target : 0}>
              <Text style={st.ringLabel}>{remaining != null && remaining < 0 ? 'Over' : 'Remaining'}</Text>
              <Text style={st.ringValue}>{remaining != null ? Math.abs(remaining) : '—'}</Text>
              <Text style={st.ringLabel}>kcal</Text>
            </Ring>
            <Stat label="Goal" value={target != null ? String(target) : '—'} />
          </View>
          <View style={st.macros}>
            <MacroBar label="Carbs" value={totals.carbs} target={goal?.carbs_g} color={colors.carbs} />
            <MacroBar label="Protein" value={totals.protein} target={goal?.protein_g} color={colors.protein} />
            <MacroBar label="Fat" value={totals.fat} target={goal?.fat_g} color={colors.fat} />
          </View>
        </Card>

        <SectionTitle>Meals</SectionTitle>
        {MEALS.map((m) => (
          <MealCard
            key={m.key}
            meal={m.key}
            label={m.label}
            entries={entries.filter((e) => e.meal_type === m.key)}
            dailyKcal={target}
            onAdd={() => router.push({ pathname: '/add-food', params: { meal: m.key } })}
            onDelete={remove}
          />
        ))}
      </ScrollView>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.stat}>
      <Text style={st.statLabel}>{label}</Text>
      <Text style={st.statValue}>{value}</Text>
    </View>
  );
}

function MacroBar({
  label,
  value,
  target,
  color,
}: {
  label: string;
  value: number;
  target?: number | null;
  color: string;
}) {
  return (
    <View style={st.macro}>
      <Text style={st.macroLabel}>{label}</Text>
      <Text style={st.macroValue}>
        {Math.round(value)}
        {target ? `/${target}` : ''} g
      </Text>
      <ProgressBar progress={target ? value / target : 0} color={color} />
    </View>
  );
}

function entryAmount(e: FoodLogEntry): string {
  if (e.servings != null && e.serving_label) return `${fmtNum(Number(e.servings))} ${e.serving_label}`;
  return `${fmtNum(Number(e.quantity_g))} g`;
}

function MealCard({
  meal,
  label,
  entries,
  dailyKcal,
  onAdd,
  onDelete,
}: {
  meal: MealType;
  label: string;
  entries: FoodLogEntry[];
  dailyKcal: number | null;
  onAdd: () => void;
  onDelete: (e: FoodLogEntry) => void;
}) {
  const kcal = Math.round(sumEntries(entries).kcal);
  const range = dailyKcal ? mealRange(dailyKcal, meal) : null;
  // The whole card opens add-food for this meal (owner, 2026-11-21), entries included; long-press an entry
  // to delete it. The card is only a touch target: no button role (RN-web would render a <button> around the
  // + <button>) and not grouped for screen readers, which use the labelled + instead.
  return (
    <Pressable
      onPress={onAdd}
      accessible={false}
      style={({ pressed }) => [st.meal, pressed && { opacity: 0.85 }]}
    >
    <Card>
      <View style={st.mealHead}>
        <View style={{ flex: 1 }}>
          <Text style={st.mealTitle}>{label}</Text>
          <Text
            style={st.mealSub}
            accessibilityLabel={
              range ? `${kcal} kcal eaten, recommended ${range.low} to ${range.high} kcal` : `${kcal} kcal eaten`
            }
          >
            <Text style={st.mealKcal}>{kcal}</Text>
            {range ? ` / ${range.low}–${range.high} kcal` : ' kcal'}
          </Text>
        </View>
        <IconButton icon="add" variant="filled" size={44} label={`Add food to ${label}`} onPress={onAdd} />
      </View>
      {entries.length > 0 ? (
        <View style={st.entries}>
          {entries.map((e) => (
            <Pressable
              key={e.id}
              onPress={onAdd}
              onLongPress={() => onDelete(e)}
              accessibilityHint="Long-press to delete"
              style={({ pressed }) => [st.entry, pressed && { opacity: 0.6 }]}
            >
              <View style={{ flex: 1, marginRight: space.sm }}>
                <Text style={st.entryName} numberOfLines={1}>
                  {e.food_name}
                </Text>
                <Text style={st.entrySub}>{entryAmount(e)}</Text>
              </View>
              <Text style={st.entryKcal}>{Math.round(Number(e.kcal))} kcal</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </Card>
    </Pressable>
  );
}

const st = StyleSheet.create({
  header: { paddingTop: space.md, paddingBottom: space.md },
  h1: { fontSize: 28, fontWeight: '800', color: colors.text },
  date: { fontSize: 14, color: colors.muted, marginTop: 2 },
  error: { color: colors.danger, marginBottom: space.sm },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stat: { width: 70, alignItems: 'center' },
  statLabel: { fontSize: 13, color: colors.muted },
  statValue: { fontSize: 20, fontWeight: '700', color: colors.text, marginTop: 2 },
  ringLabel: { fontSize: 12, color: colors.muted },
  ringValue: { fontSize: 32, fontWeight: '800', color: colors.text },
  macros: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  macro: { flex: 1 },
  macroLabel: { fontSize: 13, fontWeight: '600', color: colors.text },
  macroValue: { fontSize: 13, color: colors.muted, marginTop: 2, marginBottom: 6 },
  meal: { marginBottom: space.sm },
  mealHead: { flexDirection: 'row', alignItems: 'center' },
  mealTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  mealSub: { fontSize: 14, color: colors.muted, marginTop: 4 },
  mealKcal: { fontWeight: '700', color: colors.text },
  entries: { marginTop: space.sm, borderTopWidth: 1, borderTopColor: colors.border },
  entry: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  entryName: { fontSize: 15, fontWeight: '600', color: colors.text },
  entrySub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  entryKcal: { fontSize: 14, fontWeight: '700', color: colors.text },
});
