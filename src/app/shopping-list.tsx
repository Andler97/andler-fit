import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, IconButton, Ionicons, Screen, SectionTitle } from '@/components/kit';
import { useAuth } from '@/providers/auth';
import { MONTHS, fromISODate, todayLocalISO } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import {
  loadChecked,
  loadMealPlanData,
  loadPlanFoods,
  saveChecked,
  shoppingList,
  weekDays,
  type ShoppingLine,
} from '@/lib/meal-plans';
import { planFoodIds } from '@/lib/meal-plan-core';
import { space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

type Groups = { key: string; title: string; lines: ShoppingLine[] }[];

/** The week's shopping list for the active meal plan; ticks are kept on this device. */
export default function ShoppingList() {
  const { colors } = useTheme();
  const st = useStyles();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session?.user.id;
  const week = weekDays(todayLocalISO());
  const monday = week[0];

  const [groups, setGroups] = useState<Groups | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    (async () => {
      try {
        const data = await loadMealPlanData(uid);
        if (!data.plan) {
          if (live) setError('You have no meal plan yet.');
          return;
        }
        const foods = await loadPlanFoods(planFoodIds(data.plan.plan.days));
        const ticks = await loadChecked(data.plan.id, monday);
        if (!live) return;
        setPlanId(data.plan.id);
        setChecked(ticks);
        setGroups(shoppingList(foods.book, data.plan.plan.days));
      } catch (e) {
        if (live) setError(errorMessage(e, 'Could not load the shopping list.'));
      }
    })();
    return () => {
      live = false;
    };
  }, [uid, monday]);

  const toggle = (id: string) => {
    if (!planId) return;
    const next = checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id];
    setChecked(next);
    saveChecked(planId, monday, next);
  };

  const first = fromISODate(week[0]);
  const last = fromISODate(week[6]);
  const range =
    first && last
      ? first.getMonth() === last.getMonth()
        ? `${first.getDate()}–${last.getDate()} ${MONTHS[last.getMonth()].slice(0, 3)}`
        : `${first.getDate()} ${MONTHS[first.getMonth()].slice(0, 3)} – ${last.getDate()} ${MONTHS[last.getMonth()].slice(0, 3)}`
      : '';
  const total = groups?.reduce((a, g) => a + g.lines.length, 0) ?? 0;

  return (
    <Screen>
      <View style={st.header}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <View style={{ alignItems: 'center' }}>
          <Text style={st.title}>Shopping list</Text>
          <Text style={st.subtitle}>This week, {range}</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {error ? (
        <Text style={st.error}>{error}</Text>
      ) : !groups ? (
        <ActivityIndicator color={colors.muted} style={{ marginTop: space.xl }} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.xl }}>
          <Text style={st.note}>
            Amounts are for the whole week: meat and fish raw, rice and potatoes cooked, pasta and oats dry.
            {checked.length ? ` ${checked.length} of ${total} ticked.` : ''}
          </Text>
          {groups.map((g) => (
            <View key={g.key}>
              <SectionTitle>{g.title}</SectionTitle>
              <Card style={{ paddingVertical: space.xs }}>
                {g.lines.map((l, i) => {
                  const done = checked.includes(l.foodId);
                  return (
                    <Pressable
                      key={l.foodId}
                      onPress={() => toggle(l.foodId)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: done }}
                      aria-checked={done}
                      accessibilityLabel={`${l.name}, ${l.amount}`}
                      style={[st.line, i > 0 && st.divider]}
                    >
                      <Ionicons
                        name={done ? 'checkmark-circle' : 'ellipse-outline'}
                        size={22}
                        color={done ? colors.primary : colors.muted}
                      />
                      <Text style={[st.name, done && st.done]}>{l.name}</Text>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[st.amount, done && st.done]}>{l.amount}</Text>
                        {l.detail ? <Text style={st.detail}>{l.detail}</Text> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </Card>
            </View>
          ))}
          {checked.length ? (
            <Pressable
              onPress={() => {
                setChecked([]);
                if (planId) saveChecked(planId, monday, []);
              }}
              accessibilityRole="button"
              style={st.link}
              hitSlop={8}
            >
              <Text style={st.linkText}>Untick all</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.md },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
  note: { fontSize: 13, color: colors.muted, marginTop: space.md, lineHeight: 19 },
  error: { color: colors.danger, marginTop: space.lg, textAlign: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  name: { flex: 1, fontSize: 15, color: colors.text },
  amount: { fontSize: 15, color: colors.text, fontVariant: ['tabular-nums'] },
  detail: { fontSize: 12, color: colors.muted, marginTop: 2 },
  done: { color: colors.muted, textDecorationLine: 'line-through' },
  link: { alignSelf: 'center', marginTop: space.lg, padding: space.xs },
  linkText: { fontSize: 14, color: colors.muted, textDecorationLine: 'underline' },
}));
