import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, IconButton, Ionicons, Pill, ProgressBar, Screen, SectionTitle } from '@/components/kit';
import { useAuth } from '@/providers/auth';
import { errorMessage } from '@/lib/errors';
import {
  DISCLAIMER,
  generatePlan,
  loadMealPlanData,
  loadPlanFoods,
  quizFoods,
  targetsOutOfReach,
  type MealPlanAnswer,
} from '@/lib/meal-plans';
import {
  categoryLabel,
  DIETS,
  FREQUENCIES,
  pickBaseline,
  QUIZ_FOOD_GROUPS,
  type Diet,
  type FoodBook,
  type FoodGroupKey,
  type Frequency,
  type PlanCategory,
} from '@/lib/meal-plan-core';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

type Step = 'diet' | 'likes' | 'dislikes' | 'groups' | 'disclaimer';
/** `action`: what the result offers besides Close: change the answers, or send the same ones again. */
type Result = { title: string; message: string; action: 'edit' | 'retry' | null };

const DIET_OPTIONS: { key: Diet; label: string; hint: string }[] = [
  { key: 'omnivore', label: 'Omnivore', hint: 'Meat, fish, eggs and dairy' },
  { key: 'vegetarian', label: 'Vegetarian', hint: 'Eggs and dairy, no meat or fish' },
];

interface Loaded {
  book: FoodBook;
  category: PlanCategory;
  /** Diets a plan can be made for in this category (its own baseline or a stand-in). */
  diets: Diet[];
  /** No quiz yet: this is the first plan, so the disclaimer comes before it. */
  firstTime: boolean;
}

/** The meal-plan quiz (owner, 2026-12-08): diet, liked and disliked foods, how often food groups are eaten. */
export default function MealQuiz() {
  const { colors } = useTheme();
  const st = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session?.user.id;

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('diet');
  const [diet, setDiet] = useState<Diet>('omnivore');
  const [likes, setLikes] = useState<string[]>([]);
  const [dislikes, setDislikes] = useState<string[]>([]);
  const [groups, setGroups] = useState<Partial<Record<FoodGroupKey, Frequency>>>({});
  const [making, setMaking] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    (async () => {
      try {
        const [data, foods] = await Promise.all([loadMealPlanData(uid), loadPlanFoods()]);
        if (!live) return;
        const category = data.category;
        if (!category) {
          setLoadError('Set your goal first.');
          return;
        }
        const q = data.quiz;
        if (q) {
          // Saved picks the quiz no longer lists (a food taken out of the quiz) are dropped.
          const listed = new Set(quizFoods(foods.book, q.diet, category).flatMap((g) => g.foods.map((f) => f.id)));
          setDiet(q.diet);
          setLikes(q.go_to_foods.filter((id) => listed.has(id)));
          setDislikes(q.disliked_foods.filter((id) => listed.has(id)));
          setGroups(q.food_groups as Partial<Record<FoodGroupKey, Frequency>>);
        }
        setLoaded({
          book: foods.book,
          category,
          diets: DIETS.filter((d) => pickBaseline(data.baselines, category, d)),
          firstTime: !q,
        });
      } catch (e) {
        if (live) setLoadError(errorMessage(e, 'Could not load the quiz.'));
      }
    })();
    return () => {
      live = false;
    };
  }, [uid]);

  const steps: Step[] = ['diet', 'likes', 'dislikes', 'groups', ...(loaded?.firstTime ? (['disclaimer'] as Step[]) : [])];
  const index = steps.indexOf(step);
  const last = index === steps.length - 1;
  const groupList = QUIZ_FOOD_GROUPS.filter((g) => diet === 'omnivore' || !g.omnivoreOnly);

  const pickDiet = (next: Diet) => {
    setDiet(next);
    if (!loaded) return;
    // Meat and fish picks don't apply to a vegetarian week.
    const allowed = new Set(quizFoods(loaded.book, next, loaded.category).flatMap((g) => g.foods.map((f) => f.id)));
    setLikes((l) => l.filter((id) => allowed.has(id)));
    setDislikes((l) => l.filter((id) => allowed.has(id)));
  };

  const toggle = (list: 'likes' | 'dislikes', id: string) => {
    if (list === 'likes') {
      setLikes((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
      setDislikes((l) => l.filter((x) => x !== id));
    } else {
      setDislikes((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
      setLikes((l) => l.filter((x) => x !== id));
    }
  };

  const submit = async () => {
    if (!loaded) return;
    setMaking(true);
    setResult(null);
    const food_groups = Object.fromEntries(
      Object.entries(groups).filter(([k]) => groupList.some((g) => g.key === k)),
    ) as Partial<Record<FoodGroupKey, Frequency>>;
    let next: Result | null = null;
    try {
      const answer = await generatePlan({ diet, go_to_foods: likes, disliked_foods: dislikes, food_groups });
      if (answer.status === 'ok') {
        if (mounted.current) router.back();
        return;
      }
      next = resultFor(answer, diet);
    } catch (e) {
      // The daily limit (429) won't pass on a retry; anything else (network, server) might.
      const limited = (e as { status?: number }).status === 429;
      next = { title: "We couldn't make your plan", message: errorMessage(e), action: limited ? null : 'retry' };
    }
    if (!mounted.current) return;
    setMaking(false);
    setResult(next);
  };

  const next = () => (last ? submit() : setStep(steps[index + 1]));
  const back = () => (index > 0 ? setStep(steps[index - 1]) : router.back());

  const header = (
    <View style={st.header}>
      <IconButton icon="close" label="Close" onPress={() => router.back()} />
      <View style={{ alignItems: 'center' }}>
        <Text style={st.title}>Meal plan quiz</Text>
        {loaded && !making && !result ? (
          <Text style={st.subtitle}>
            Step {index + 1} of {steps.length}
          </Text>
        ) : null}
      </View>
      <View style={{ width: 40 }} />
    </View>
  );

  if (loadError || !loaded) {
    return (
      <Screen>
        {header}
        <View style={st.center}>
          {loadError ? <Text style={st.error}>{loadError}</Text> : <ActivityIndicator color={colors.muted} />}
        </View>
      </Screen>
    );
  }

  if (making) {
    return (
      <Screen>
        {header}
        <View style={st.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[st.h2, { marginTop: space.lg, textAlign: 'center' }]}>Making your plan</Text>
          <Text style={[st.lead, { textAlign: 'center' }]}>
            We're adapting the coach's week to your answers and targets. This can take up to two minutes.
          </Text>
        </View>
      </Screen>
    );
  }

  if (result) {
    return (
      <Screen>
        {header}
        <View style={st.center}>
          <Ionicons name={result.action ? 'alert-circle-outline' : 'time-outline'} size={44} color={colors.muted} />
          <Text style={[st.h2, { marginTop: space.md, textAlign: 'center' }]}>{result.title}</Text>
          <Text style={[st.lead, { textAlign: 'center' }]}>{result.message}</Text>
        </View>
        <View style={[st.footer, { paddingBottom: insets.bottom + space.md }]}>
          <View style={{ flex: 1 }}>
            <Button title="Close" variant={result.action ? 'secondary' : 'primary'} onPress={() => router.back()} />
          </View>
          {result.action === 'edit' ? (
            <View style={{ flex: 1 }}>
              {/* The plan couldn't fit the answers; the message suggests fewer dislikes. */}
              <Button
                title="Edit answers"
                onPress={() => {
                  setResult(null);
                  setStep('dislikes');
                }}
              />
            </View>
          ) : result.action === 'retry' ? (
            <View style={{ flex: 1 }}>
              <Button title="Try again" onPress={submit} />
            </View>
          ) : null}
        </View>
      </Screen>
    );
  }

  const label = categoryLabel(loaded.category);
  const foods = quizFoods(loaded.book, diet, loaded.category);

  return (
    <Screen>
      {header}
      <View style={{ marginTop: space.sm }}>
        <ProgressBar progress={(index + 1) / steps.length} />
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: space.lg }}
        showsVerticalScrollIndicator={false}
      >
        {step === 'diet' ? (
          <>
            <Text style={st.h2}>What do you eat?</Text>
            <Text style={st.lead}>Your {label.toLowerCase()} plan follows your goal. Tell us how you eat.</Text>
            {DIET_OPTIONS.map((o) => {
              const active = diet === o.key;
              return (
                <Pressable
                  key={o.key}
                  onPress={() => pickDiet(o.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  style={[st.option, active && { borderColor: colors.primary }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={st.optionLabel}>{o.label}</Text>
                    <Text style={st.muted}>{o.hint}</Text>
                  </View>
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={active ? colors.primary : colors.muted}
                  />
                </Pressable>
              );
            })}
            {!loaded.diets.includes(diet) ? (
              <Text style={[st.muted, { marginTop: space.sm }]}>
                {diet === 'vegetarian' ? 'Vegetarian' : 'These'} {label.toLowerCase()} plans are coming soon. You can
                still save your answers.
              </Text>
            ) : null}
          </>
        ) : null}

        {step === 'likes' || step === 'dislikes' ? (
          <>
            <Text style={st.h2}>{step === 'likes' ? 'Foods you like' : "Foods you don't eat"}</Text>
            <Text style={st.lead}>
              {step === 'likes'
                ? "Pick a few you'd happily eat often. We'll work them in where they fit."
                : "We'll replace these everywhere in your week."}
            </Text>
            {foods.map((g) => (
              <View key={g.role}>
                <SectionTitle>{g.title}</SectionTitle>
                <View style={st.wrap}>
                  {g.foods.map((f) => (
                    <Pill
                      key={f.id}
                      label={f.name}
                      active={(step === 'likes' ? likes : dislikes).includes(f.id)}
                      onPress={() => toggle(step, f.id)}
                    />
                  ))}
                </View>
              </View>
            ))}
          </>
        ) : null}

        {step === 'groups' ? (
          <>
            <Text style={st.h2}>How often do you eat these?</Text>
            <Text style={st.lead}>Whatever you eat rarely, your week will have more of.</Text>
            {groupList.map((g) => (
              <View key={g.key} style={{ marginTop: space.md }}>
                <Text style={st.optionLabel}>{g.label}</Text>
                <View style={[st.wrap, { marginTop: space.xs }]}>
                  {FREQUENCIES.map((f) => (
                    <Pill
                      key={f.key}
                      label={f.label}
                      active={groups[g.key] === f.key}
                      onPress={() => setGroups((x) => ({ ...x, [g.key]: f.key }))}
                    />
                  ))}
                </View>
              </View>
            ))}
          </>
        ) : null}

        {step === 'disclaimer' ? (
          <>
            <Text style={st.h2}>Before you start</Text>
            <Card style={{ marginTop: space.md }}>
              <Text style={st.body}>{DISCLAIMER}</Text>
            </Card>
          </>
        ) : null}
      </ScrollView>

      <View style={[st.footer, { paddingBottom: insets.bottom + space.md }]}>
        <View style={{ flex: 1 }}>
          <Button title={index === 0 ? 'Cancel' : 'Back'} variant="secondary" onPress={back} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title={step === 'disclaimer' ? 'I understand' : last ? 'Make my plan' : 'Next'} onPress={next} />
        </View>
      </View>
    </Screen>
  );
}

function resultFor(answer: Exclude<MealPlanAnswer, { status: 'ok' }>, diet: Diet): Result {
  const saved = 'We saved your answers.';
  if (answer.status === 'unsupported') {
    const label = categoryLabel(answer.category).toLowerCase();
    if (answer.reason === 'targets') {
      return {
        title: 'Coming soon',
        message: `${targetsOutOfReach(categoryLabel(answer.category), answer.kcal ?? 0, answer.protein_g)} ${saved}`,
        action: null,
      };
    }
    return {
      title: 'Coming soon',
      message: `${diet === 'vegetarian' ? 'Vegetarian' : 'These'} ${label} plans are coming soon. ${saved}`,
      action: null,
    };
  }
  if (answer.status === 'failed') return { title: "We couldn't make your plan", message: answer.error, action: 'edit' };
  return { title: "We couldn't make your plan", message: 'Please try again.', action: 'retry' };
}

const useStyles = makeStyles(({ colors }) => ({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.md },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.md },
  h2: { fontSize: 24, fontWeight: '800', color: colors.text },
  lead: { fontSize: 15, color: colors.muted, marginTop: space.xs, marginBottom: space.md, lineHeight: 21 },
  body: { fontSize: 15, color: colors.text, lineHeight: 22 },
  muted: { fontSize: 13, color: colors.muted, marginTop: 2 },
  error: { color: colors.danger, textAlign: 'center' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space.md,
    marginBottom: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  optionLabel: { fontSize: 16, fontWeight: '600', color: colors.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  footer: { flexDirection: 'row', gap: space.sm, paddingTop: space.sm },
}));
