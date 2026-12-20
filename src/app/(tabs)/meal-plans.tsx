import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Card, Ionicons, ProgressBar, Screen, SectionTitle, Sheet, type IconName } from '@/components/kit';
import { useAuth } from '@/providers/auth';
import { dayTitle, fromISODate, todayLocalISO } from '@/lib/dates';
import { diaryRange, mealLabel } from '@/lib/diary';
import { errorMessage } from '@/lib/errors';
import {
  baselineFits,
  DISCLAIMER,
  loadMealPlanData,
  loadPlanFoods,
  logPlanMeal,
  planAmount,
  planNote,
  rescalePlan,
  sameTargets,
  targetsOutOfReach,
  weekDays,
  type MealPlanData,
  type PlanFoods,
} from '@/lib/meal-plans';
import {
  categoryLabel,
  dayTotals,
  DIETS,
  fitNotes,
  foodName,
  gapNotes,
  gapRows,
  mealTotals,
  pickBaseline,
  planFoodIds,
  quizGaps,
  type FoodGroupKey,
  type PlanMeal,
} from '@/lib/meal-plan-core';
import type { UserMealPlanRow } from '@/types/db';
import { space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The "Take the quiz" pop-up shows once per app session, on the first visit without a quiz. */
let popupShown = false;

export default function MealPlans() {
  const { colors } = useTheme();
  const st = useStyles();
  const router = useRouter();
  const { session, profile } = useAuth();
  const uid = session?.user.id;
  const today = todayLocalISO();
  const { min: minDay } = diaryRange(profile?.created_at ?? session?.user.created_at, today);

  const [data, setData] = useState<MealPlanData | null>(null);
  const [foods, setFoods] = useState<PlanFoods | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [rescaling, setRescaling] = useState(false);
  const [rescaleError, setRescaleError] = useState<string | null>(null);
  /** The goal's new targets are past what the plan can be fitted to. */
  const [outOfReach, setOutOfReach] = useState<{ kcal: number; protein_g?: number } | null>(null);
  /** The baseline week can be scaled to the goal's targets (else a new plan is "coming soon"). */
  const [fits, setFits] = useState(true);
  const [picked, setPicked] = useState<number | null>(null);
  const [popup, setPopup] = useState(false);
  const [about, setAbout] = useState(false);
  const request = useRef(0);
  const rescaled = useRef<string | null>(null);

  const showPlan = useCallback(async (plan: UserMealPlanRow | null) => {
    const f = await loadPlanFoods(plan ? planFoodIds(plan.plan.days) : []);
    setFoods(f);
  }, []);

  const rescale = useCallback(async () => {
    const id = request.current;
    setRescaling(true);
    setRescaleError(null);
    try {
      const a = await rescalePlan();
      if (id !== request.current) return;
      if (a.status === 'ok') {
        await showPlan(a.plan);
        setData((d) => d && { ...d, plan: a.plan });
        setOutOfReach(null);
      } else if (a.status === 'unsupported' && a.reason === 'targets') {
        setOutOfReach({ kcal: a.kcal ?? 0, protein_g: a.protein_g });
      } else if (a.status === 'none') {
        setData((d) => d && { ...d, plan: null });
      }
      // category_changed: the screen already shows "your goal changed" from the goal it loaded.
    } catch (e) {
      if (id === request.current) setRescaleError(errorMessage(e, 'Could not update your plan to your new targets.'));
    } finally {
      setRescaling(false);
    }
  }, [showPlan]);

  const load = useCallback(async () => {
    if (!uid) return;
    const id = ++request.current;
    try {
      const d = await loadMealPlanData(uid);
      if (id !== request.current) return;
      const diet = d.quiz?.diet ?? 'omnivore';
      const days = d.baselineDays[diet];
      const f = await loadPlanFoods([...(d.plan ? planFoodIds(d.plan.plan.days) : []), ...(days ? planFoodIds(days) : [])]);
      if (id !== request.current) return;
      const ok = !days || !d.targets || !d.category || baselineFits(f.book, days, d.targets, d.category, diet);
      setFoods(f);
      setFits(ok);
      setData(d);
      setError(null);
      const ready = d.category != null && !!days && ok;
      if (!d.quiz && ready && !popupShown) {
        popupShown = true;
        setPopup(true);
      }
      // Goal or weight changed since the plan was made: rescale it in code (no AI), once per new set of targets.
      if (d.plan && d.targets && d.category === d.plan.category && !sameTargets(d.plan.targets, d.targets)) {
        const key = `${d.plan.id}:${JSON.stringify(d.targets)}`;
        if (rescaled.current !== key) {
          rescaled.current = key;
          rescale();
        }
      } else {
        setOutOfReach(null);
      }
    } catch (e) {
      if (id === request.current) setError(errorMessage(e, 'Could not load your meal plan.'));
    }
  }, [uid, rescale]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const takeQuiz = () => {
    setPopup(false);
    router.push('/meal-quiz');
  };

  const refresh = (
    <RefreshControl
      tintColor={colors.muted}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        rescaled.current = null;
        await load();
        setRefreshing(false);
      }}
    />
  );

  let body: ReactNode;
  if (!data || !foods) {
    body = error ? (
      <Notice icon="alert-circle-outline" title="Something went wrong" message={error} action={{ title: 'Try again', onPress: load }} />
    ) : (
      <ActivityIndicator color={colors.muted} style={{ marginTop: space.xl }} />
    );
  } else {
    const { category, plan, quiz, baselines } = data;
    const label = category ? categoryLabel(category) : '';
    if (!category) {
      body = (
        <Notice
          icon="flag-outline"
          title="Set your goal first"
          message="Your meal plan follows your goal and daily targets."
          action={{ title: 'Set goal', onPress: () => router.push('/edit-goal') }}
        />
      );
    } else if (!DIETS.some((d) => pickBaseline(baselines, category, d))) {
      body = (
        <Notice
          icon="time-outline"
          title="Coming soon"
          message={`${label} meal plans are coming soon. Your plan follows your goal, so it will show up here once it's ready.`}
        />
      );
    } else if (plan && plan.category !== category) {
      body = (
        <Notice
          icon="swap-horizontal-outline"
          title="Your goal changed"
          message={`Your plan was for ${categoryLabel(plan.category).toLowerCase()}. Retake the quiz to get a ${label.toLowerCase()} plan; your answers are filled in.`}
          action={{ title: 'Retake quiz', onPress: takeQuiz }}
        />
      );
    } else if (!plan && quiz && !pickBaseline(baselines, category, quiz.diet)) {
      body = (
        <Notice
          icon="time-outline"
          title="Coming soon"
          message={`Vegetarian ${label.toLowerCase()} plans are coming soon. We saved your answers.`}
          action={{ title: 'Retake quiz', onPress: takeQuiz, variant: 'secondary' }}
        />
      );
    } else if (!plan && !fits && data.targets) {
      body = (
        <Notice
          icon="time-outline"
          title="Coming soon"
          message={targetsOutOfReach(label, data.targets.kcal, data.targets.protein_g)}
        />
      );
    } else if (!plan) {
      body = (
        <Notice
          icon="restaurant-outline"
          title="Your 7-day meal plan"
          message={`Answer a few quick questions and we'll fit the coach's week to your ${label.toLowerCase()} targets and the foods you like.`}
          action={{ title: quiz ? 'Retake quiz' : 'Take the quiz', onPress: takeQuiz }}
        />
      );
    } else if (outOfReach) {
      body = (
        <Notice
          icon="time-outline"
          title="Coming soon"
          message={targetsOutOfReach(label, outOfReach.kcal, outOfReach.protein_g)}
        />
      );
    } else {
      body = (
        <PlanView
          uid={uid}
          minDay={minDay}
          plan={plan}
          foods={foods}
          gaps={quizGaps(quiz?.food_groups, plan.diet)}
          today={today}
          picked={picked}
          onPick={setPicked}
          onRetake={takeQuiz}
          onShop={() => router.push('/shopping-list')}
          onAbout={() => setAbout(true)}
        />
      );
    }
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: space.lg }} refreshControl={refresh}>
        <Text style={st.h1}>Meal plan</Text>
        {data?.plan && data.category === data.plan.category && !outOfReach ? (
          <Text style={st.subtitle}>
            {categoryLabel(data.plan.category)} · {data.plan.targets.kcal} kcal a day
          </Text>
        ) : null}
        {rescaling ? <Text style={st.note}>Updating portions to your new targets…</Text> : null}
        {rescaleError ? <Text style={st.error}>{rescaleError}</Text> : null}
        {error && data ? <Text style={st.error}>{error}</Text> : null}
        {body}
      </ScrollView>

      <Sheet visible={popup} title="Meal plans" onClose={() => setPopup(false)}>
        <Text style={st.body}>
          Get a 7-day meal plan built around your goal. A short quiz tells us what you eat, what you don't, and what
          your week is missing.
        </Text>
        <View style={{ gap: space.sm, marginTop: space.lg }}>
          <Button title="Take the quiz" onPress={takeQuiz} />
          <Button title="Not now" variant="secondary" onPress={() => setPopup(false)} />
        </View>
      </Sheet>

      <Sheet visible={about} title="About these plans" onClose={() => setAbout(false)}>
        <Text style={st.body}>{DISCLAIMER}</Text>
        <View style={{ marginTop: space.lg }}>
          <Button title="OK" variant="secondary" onPress={() => setAbout(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

type LogState = 'logging' | 'logged' | { error: string };

function PlanView({
  uid,
  minDay,
  plan,
  foods,
  gaps,
  today,
  picked,
  onPick,
  onRetake,
  onShop,
  onAbout,
}: {
  uid: string | undefined;
  /** The earliest day the diary accepts (sign-up day). */
  minDay: string;
  plan: UserMealPlanRow;
  foods: PlanFoods;
  /** The food groups the person eats rarely (their quiz), shown with how often the week has them. */
  gaps: FoodGroupKey[];
  today: string;
  picked: number | null;
  onPick: (i: number) => void;
  onRetake: () => void;
  onShop: () => void;
  onAbout: () => void;
}) {
  const { colors } = useTheme();
  const st = useStyles();
  const { book } = foods;
  // Per plan, day and meal, for this visit: the diary itself is where entries are checked and deleted.
  const [logs, setLogs] = useState<Record<string, LogState>>({});
  const week = weekDays(today);
  const index = picked ?? Math.max(0, week.indexOf(today));
  const date = week[index];
  const day = plan.plan.days.find((d) => d.day === index + 1);
  const targets = plan.targets;
  const canLog = date >= minDay;
  const notes = [...plan.notes, ...gapNotes(book, plan.plan.days), ...fitNotes(plan.plan.days)];
  const rarely = gapRows(book, plan.plan.days, gaps);

  const log = async (meal: PlanMeal, key: string) => {
    if (!uid || logs[key] === 'logging') return;
    setLogs((l) => ({ ...l, [key]: 'logging' }));
    try {
      await logPlanMeal(uid, foods, meal, date);
      setLogs((l) => ({ ...l, [key]: 'logged' }));
    } catch (e) {
      setLogs((l) => ({ ...l, [key]: { error: errorMessage(e, 'Could not log this meal.') } }));
    }
  };

  return (
    <>
      <View style={st.days}>
        {week.map((iso, i) => {
          const selected = i === index;
          const isToday = iso === today;
          return (
            <Pressable
              key={iso}
              onPress={() => onPick(i)}
              style={st.dayCol}
              accessibilityRole="button"
              accessibilityLabel={`Day ${i + 1}, ${dayTitle(iso, today)}`}
              accessibilityState={{ selected }}
            >
              <Text style={[st.dayWeek, selected && { color: colors.text }]}>{WEEKDAYS[i]}</Text>
              <View
                style={[
                  st.dayDot,
                  selected && { backgroundColor: colors.primaryDark },
                  isToday && !selected && { borderWidth: 1, borderColor: colors.primary },
                ]}
              >
                <Text style={[st.dayNum, selected && { color: colors.white, fontWeight: '700' }]}>
                  {fromISODate(iso)?.getDate()}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Text style={st.dayTitle}>
        Day {index + 1} · {dayTitle(date, today)}
      </Text>

      {day ? (
        <>
          <DayTotals totals={dayTotals(book, day)} targets={targets} />

          {day.tip?.en ? (
            <Card style={{ flexDirection: 'row', marginTop: space.md }}>
              <Ionicons name="bulb-outline" size={20} color={colors.primary} style={{ marginRight: space.sm }} />
              <Text style={[st.body, { flex: 1 }]}>{day.tip.en}</Text>
            </Card>
          ) : null}

          {day.meals.map((m, mi) => {
            const t = mealTotals(book, m);
            return (
              <View key={`${m.meal}-${mi}`}>
                <SectionTitle>
                  {mealLabel(m.meal)} · {Math.round(t.kcal)} kcal
                </SectionTitle>
                <Card>
                  <Text style={st.dish}>{m.name.en}</Text>
                  {m.items.map((it, i) => {
                    const note = planNote(it);
                    return (
                      <View key={`${it.food_id}-${i}`} style={st.itemRow}>
                        <View style={{ flex: 1, marginRight: space.sm }}>
                          <Text style={st.itemName}>{foodName(book, it.food_id)}</Text>
                          {note ? <Text style={st.muted}>{note}</Text> : null}
                        </View>
                        <Text style={st.amount}>{planAmount(book, it)}</Text>
                      </View>
                    );
                  })}
                  <Text style={st.macros}>
                    Protein {Math.round(t.protein)} g · Carbs {Math.round(t.carbs)} g · Fat {Math.round(t.fat)} g
                  </Text>
                  <LogButton
                    state={logs[`${plan.id}:${date}:${mi}`]}
                    disabled={!canLog}
                    label={`${mealLabel(m.meal)}, ${dayTitle(date, today)}`}
                    onPress={() => log(m, `${plan.id}:${date}:${mi}`)}
                  />
                </Card>
              </View>
            );
          })}
        </>
      ) : (
        <Text style={st.muted}>This day has no meals.</Text>
      )}

      {rarely.length ? (
        <>
          <SectionTitle>Foods you rarely eat</SectionTitle>
          <Card>
            <Text style={st.muted}>You said you rarely eat these. Here's how often this week has them.</Text>
            {rarely.map((g) => (
              <View
                key={g.group}
                style={st.itemRow}
                accessible
                accessibilityLabel={`${g.label}: ${g.value}${g.foods ? `. ${g.foods}` : ''}`}
              >
                <View style={{ flex: 1, marginRight: space.sm }}>
                  <Text style={st.itemName}>{g.label}</Text>
                  {g.foods ? <Text style={st.muted}>{g.foods}</Text> : null}
                </View>
                <Text style={st.amount}>{g.value}</Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {notes.length ? (
        <>
          <SectionTitle>What we changed</SectionTitle>
          <Card>
            {notes.map((n, i) => (
              <Text key={i} style={[st.body, i > 0 && { marginTop: space.xs }]}>
                • {n}
              </Text>
            ))}
          </Card>
        </>
      ) : null}

      {!canLog ? <Text style={[st.muted, { marginTop: space.md }]}>Days before you signed up can't be logged.</Text> : null}

      <View style={{ gap: space.sm, marginTop: space.lg }}>
        <Button title="Shopping list" onPress={onShop} />
        <Button title="Retake quiz" variant="secondary" onPress={onRetake} />
      </View>
      <Pressable onPress={onAbout} accessibilityRole="button" style={st.link} hitSlop={8}>
        <Text style={st.linkText}>About these plans</Text>
      </Pressable>
    </>
  );
}

function LogButton({
  state,
  disabled,
  label,
  onPress,
}: {
  state: LogState | undefined;
  disabled: boolean;
  /** "Lunch, Today, 8 Dec", for screen readers. */
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const st = useStyles();
  const logged = state === 'logged';
  const busy = state === 'logging';
  return (
    <View style={st.logRow}>
      {typeof state === 'object' ? <Text style={[st.error, { flex: 1, marginTop: 0 }]}>{state.error}</Text> : <View style={{ flex: 1 }} />}
      <Pressable
        onPress={onPress}
        disabled={disabled || busy || logged}
        accessibilityRole="button"
        accessibilityLabel={logged ? `${label} logged to the diary` : `Log ${label} to the diary`}
        accessibilityState={{ disabled: disabled || busy || logged }}
        hitSlop={8}
        style={({ pressed }) => [st.logBtn, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Ionicons name={logged ? 'checkmark-circle' : 'add-circle-outline'} size={20} color={logged ? colors.muted : colors.primary} />
        )}
        <Text style={[st.logText, logged && { color: colors.muted }]}>{logged ? 'Logged to diary' : 'Log meal'}</Text>
      </Pressable>
    </View>
  );
}

function DayTotals({
  totals,
  targets,
}: {
  totals: { kcal: number; protein: number; carbs: number; fat: number };
  targets: UserMealPlanRow['targets'];
}) {
  const { colors } = useTheme();
  const st = useStyles();
  const macros = [
    { label: 'Protein', value: totals.protein, target: targets.protein_g, color: colors.protein },
    { label: 'Carbs', value: totals.carbs, target: targets.carbs_g, color: colors.carbs },
    { label: 'Fat', value: totals.fat, target: targets.fat_g, color: colors.fat },
  ];
  return (
    <Card style={{ marginTop: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
        <Text style={st.big}>{Math.round(totals.kcal)}</Text>
        <Text style={[st.muted, { marginLeft: 6 }]}>of {targets.kcal} kcal</Text>
      </View>
      <View style={st.macroRow}>
        {macros.map((m) => (
          <View key={m.label} style={{ flex: 1 }}>
            <Text style={st.macroLabel}>{m.label}</Text>
            <Text style={st.macroValue}>
              {Math.round(m.value)} <Text style={st.muted}>/ {m.target} g</Text>
            </Text>
            <ProgressBar progress={m.target > 0 ? m.value / m.target : 0} color={m.color} />
          </View>
        ))}
      </View>
    </Card>
  );
}

function Notice({
  icon,
  title,
  message,
  action,
}: {
  icon: IconName;
  title: string;
  message: string;
  action?: { title: string; onPress: () => void; variant?: 'primary' | 'secondary' };
}) {
  const { colors } = useTheme();
  const st = useStyles();
  return (
    <Card style={{ marginTop: space.lg, alignItems: 'center', paddingVertical: space.xl }}>
      <Ionicons name={icon} size={40} color={colors.muted} />
      <Text style={[st.dish, { marginTop: space.md, textAlign: 'center' }]}>{title}</Text>
      <Text style={[st.body, { color: colors.muted, textAlign: 'center', marginTop: space.xs }]}>{message}</Text>
      {action ? (
        <View style={{ alignSelf: 'stretch', marginTop: space.lg }}>
          <Button title={action.title} variant={action.variant ?? 'primary'} onPress={action.onPress} />
        </View>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  h1: { fontSize: 28, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted, marginTop: 2 },
  note: { fontSize: 13, color: colors.muted, marginTop: space.sm },
  error: { fontSize: 13, color: colors.danger, marginTop: space.sm },
  body: { fontSize: 15, color: colors.text, lineHeight: 22 },
  muted: { fontSize: 13, color: colors.muted },
  days: { flexDirection: 'row', marginTop: space.lg },
  dayCol: { flex: 1, alignItems: 'center' },
  dayWeek: { fontSize: 12, fontWeight: '600', color: colors.muted, marginBottom: 4 },
  dayDot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayNum: { fontSize: 16, color: colors.text, fontVariant: ['tabular-nums'] },
  dayTitle: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: space.md },
  big: { fontSize: 28, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  macroRow: { flexDirection: 'row', gap: space.md, marginTop: space.sm },
  macroLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },
  macroValue: { fontSize: 15, fontWeight: '700', color: colors.text, marginVertical: 4, fontVariant: ['tabular-nums'] },
  dish: { fontSize: 17, fontWeight: '700', color: colors.text },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: space.sm },
  itemName: { fontSize: 15, color: colors.text },
  amount: { fontSize: 15, color: colors.text, fontVariant: ['tabular-nums'] },
  macros: { fontSize: 13, color: colors.muted, marginTop: space.md },
  logRow: { flexDirection: 'row', alignItems: 'center', marginTop: space.sm },
  logBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  logText: { fontSize: 15, fontWeight: '700', color: colors.primary },
  link: { alignSelf: 'center', marginTop: space.lg, padding: space.xs },
  linkText: { fontSize: 14, color: colors.muted, textDecorationLine: 'underline' },
}));
