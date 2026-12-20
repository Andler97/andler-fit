import { useCallback, useRef, useState, type RefObject } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Card,
  DatePickerSheet,
  IconButton,
  Ionicons,
  ProgressBar,
  Ring,
  Screen,
  SectionTitle,
  confirmAsync,
} from '@/components/kit';
import { CoachLines } from '@/components/coach';
import { StepsSection, useSteps } from '@/components/steps-card';
import { WeighInSheet } from '@/components/weigh-in-sheet';
import { WeightCard } from '@/components/weight-card';
import { useAuth } from '@/providers/auth';
import { todayLines } from '@/lib/coach';
import { addDays, dayLabel, dayPhrase, dayTitle, todayLocalISO } from '@/lib/dates';
import { MEALS, deleteEntry, diaryRange, loadDay, mealRange, sumEntries } from '@/lib/diary';
import { errorMessage } from '@/lib/errors';
import { fmtNum } from '@/lib/food';
import { goalCategory, type PlanCategory } from '@/lib/meal-plan-core';
import { dailyWeights, loadWeights, type DayWeight } from '@/lib/weight';
import type { FoodLogEntry, Goal, MealType } from '@/types/db';
import { space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

export default function Today() {
  const { colors } = useTheme();
  const st = useStyles();
  const { session, profile } = useAuth();
  const router = useRouter();
  const uid = session?.user.id;
  const today = todayLocalISO();
  const { min: minDay, max: maxDay } = diaryRange(profile?.created_at ?? session?.user.created_at, today);
  const [picked, setPicked] = useState(today);
  // Derived, so the day stays in range when "today" rolls over or the profile loads.
  const day = picked < minDay ? minDay : picked > maxDay ? maxDay : picked;
  const [picker, setPicker] = useState(false);

  // Entries are kept with the day they belong to, so another day's entries never show while one loads.
  const [loaded, setLoaded] = useState<{ day: string; entries: FoodLogEntry[]; weights: DayWeight[] | null } | null>(
    null,
  );
  const entries = loaded?.day === day ? loaded.entries : [];
  const [weighIn, setWeighIn] = useState(false);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);
  // The iPhone's steps (none on Android or web): read on focus, live while Today is open.
  const steps = useSteps(uid, { live: true });
  const stepsToday =
    steps.available && !steps.hidden && steps.access === 'granted' && !steps.failed ? steps.counts?.[today] : undefined;

  const load = useCallback(async () => {
    if (!uid) return;
    const id = ++request.current; // flipping days quickly: only the latest response counts
    try {
      // Weigh-ins from two months before the day (the card's pace needs four weeks); their failure doesn't block
      // the diary, the card says so instead.
      const [data, weights] = await Promise.all([
        loadDay(uid, day),
        loadWeights(uid, addDays(day, -60)).then(dailyWeights, () => null),
      ]);
      if (id !== request.current) return;
      setLoaded({ day, entries: data.entries, weights });
      setGoal(data.goal);
      setError(null);
    } catch (e) {
      if (id !== request.current) return;
      setError(errorMessage(e, 'Could not load your diary.'));
    }
  }, [uid, day]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const swipes = useRef<SwipeTracker>({ open: null, at: 0 });

  /**
   * A tap on a meal card, its + or one of its entries. The release of a swipe isn't a tap (it lands on the card
   * once the row is open, and web sends a click anyway), and while a Delete is showing a tap just hides it.
   */
  const tap = (action: () => void) => {
    const s = swipes.current;
    if (Date.now() - s.at < SWIPE_RELEASE_MS) return;
    if (s.open) {
      s.open.close();
      return;
    }
    action();
  };
  const pressMeal = (meal: MealType) => tap(() => router.push({ pathname: '/add-food', params: { meal, date: day } }));
  const edit = (entry: FoodLogEntry) => router.push({ pathname: '/entry/[id]', params: { id: entry.id } });

  /** Confirms, then deletes. Resolves true when the entry was deleted. */
  const remove = async (entry: FoodLogEntry): Promise<boolean> => {
    const ok = await confirmAsync('Delete entry?', `Remove ${entry.food_name} from ${dayPhrase(entry.logged_on)}?`);
    if (!ok) return false;
    try {
      await deleteEntry(entry.id);
    } catch (e) {
      setError(errorMessage(e, 'Could not delete the entry.'));
      return false;
    }
    setLoaded((l) => l && { ...l, entries: l.entries.filter((x) => x.id !== entry.id) });
    load();
    return true;
  };

  const goTo = (next: string) => {
    swipes.current.open = null; // the open row unmounts with the old day
    setPicked(next);
  };

  const totals = sumEntries(entries);
  const target = goal?.daily_calorie_target ?? null;
  const category = goal ? goalCategory(goal) : 'weight_loss';
  const remaining = target != null ? Math.round(target - totals.kcal) : null;
  const label = dayLabel(day, today);

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: space.xl }}
        refreshControl={
          <RefreshControl
            tintColor={colors.muted}
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([load(), steps.refresh()]);
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={st.dayNav}>
          <IconButton
            icon="chevron-back"
            variant="plain"
            label="Previous day"
            onPress={() => goTo(addDays(day, -1))}
            disabled={day <= minDay}
          />
          <Pressable
            onPress={() => goTo(today)}
            onLongPress={() => setPicker(true)}
            accessibilityRole="button"
            accessibilityLabel={dayTitle(day, today)}
            accessibilityHint="Tap to go to today. Long-press to pick a date."
            style={({ pressed }) => [st.dayButton, pressed && { opacity: 0.6 }]}
          >
            <Ionicons name="calendar-outline" size={18} color={colors.text} />
            <Text style={st.dayText} numberOfLines={1}>
              {`${label.rel}, ${label.date}`.toUpperCase()}
            </Text>
          </Pressable>
          <IconButton
            icon="chevron-forward"
            variant="plain"
            label="Next day"
            onPress={() => goTo(addDays(day, 1))}
            disabled={day >= maxDay}
          />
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

        {day === today && loaded?.day === day ? (
          <CoachLines
            style={{ marginTop: space.md }}
            lines={todayLines({
              kcal: totals.kcal,
              target,
              protein: totals.protein,
              proteinTarget: goal?.protein_g ?? null,
              entries: entries.length,
              hour: new Date().getHours(),
              tipsOn: profile?.tips_enabled === true,
              steps: stepsToday != null ? { count: stepsToday, goal: steps.goal } : null,
            })}
          />
        ) : null}

        <SectionTitle>Meals</SectionTitle>
        {MEALS.map((m) => (
          <MealCard
            key={m.key}
            meal={m.key}
            label={m.label}
            entries={entries.filter((e) => e.meal_type === m.key)}
            dailyKcal={target}
            category={category}
            onAdd={() => pressMeal(m.key)}
            onEdit={edit}
            onDelete={remove}
            swipes={swipes}
          />
        ))}

        <StepsSection steps={steps} day={day} today={today} guard={tap} />

        {day <= today && loaded?.day === day ? (
          <>
            <SectionTitle>Weight</SectionTitle>
            <WeightCard
              weights={loaded.weights}
              day={day}
              today={today}
              goal={goal}
              onOpen={() => tap(() => router.push('/weight'))}
              onLog={() => tap(() => setWeighIn(true))}
            />
          </>
        ) : null}
      </ScrollView>
      {uid && loaded?.weights ? (
        <WeighInSheet
          visible={weighIn}
          uid={uid}
          day={day}
          existing={Object.fromEntries(loaded.weights.map((p) => [p.day, p.kg]))}
          lastKg={loaded.weights.filter((p) => p.day <= day).at(-1)?.kg ?? (goal?.start_weight_kg != null ? Number(goal.start_weight_kg) : null)}
          onClose={() => setWeighIn(false)}
          onSaved={load}
        />
      ) : null}
      {picker ? (
        <DatePickerSheet value={day} min={minDay} max={maxDay} onSelect={goTo} onClose={() => setPicker(false)} />
      ) : null}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const st = useStyles();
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
  const st = useStyles();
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
  category,
  onAdd,
  onEdit,
  onDelete,
  swipes,
}: {
  meal: MealType;
  label: string;
  entries: FoodLogEntry[];
  dailyKcal: number | null;
  category: PlanCategory;
  onAdd: () => void;
  onEdit: (e: FoodLogEntry) => void;
  onDelete: (e: FoodLogEntry) => Promise<boolean>;
  swipes: RefObject<SwipeTracker>;
}) {
  const st = useStyles();
  const kcal = Math.round(sumEntries(entries).kcal);
  const range = dailyKcal ? mealRange(dailyKcal, meal, category) : null;
  // The whole card opens add-food for this meal (owner, 2026-11-21), entries included; swipe an entry left for
  // Edit and Delete (long-press also deletes). The card is only a touch target: no button role (RN-web would render a
  // <button> around the + <button>) and not grouped for screen readers, which use the labelled + instead.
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
            <EntryRow key={e.id} entry={e} onPress={onAdd} onEdit={onEdit} onDelete={onDelete} swipes={swipes} />
          ))}
        </View>
      ) : null}
    </Card>
    </Pressable>
  );
}

/** Diary-wide swipe state: the one row showing Delete (opening another closes it) and the last swipe's time. */
type SwipeTracker = { open: SwipeableMethods | null; at: number };
/** A press this soon after swipe activity is the swipe's release, not a tap. */
const SWIPE_RELEASE_MS = 500;

/**
 * A diary entry: swipe left to reveal Edit and a red Delete; long-press also deletes, and screen readers get both
 * as actions.
 */
function EntryRow({
  entry,
  onPress,
  onEdit,
  onDelete,
  swipes,
}: {
  entry: FoodLogEntry;
  onPress: () => void;
  onEdit: (e: FoodLogEntry) => void;
  onDelete: (e: FoodLogEntry) => Promise<boolean>;
  swipes: RefObject<SwipeTracker>;
}) {
  const { colors } = useTheme();
  const st = useStyles();
  const swipe = useRef<SwipeableMethods | null>(null);
  const mark = () => {
    swipes.current.at = Date.now();
  };
  const del = async () => {
    const deleted = await onDelete(entry);
    if (deleted) {
      if (swipes.current.open === swipe.current) swipes.current.open = null;
    } else {
      swipe.current?.close();
    }
  };
  const edit = () => {
    swipe.current?.close();
    onEdit(entry);
  };
  return (
    <Swipeable
      ref={swipe}
      overshootRight={false}
      rightThreshold={ACTION_WIDTH / 2}
      containerStyle={st.swipe}
      onSwipeableOpenStartDrag={mark}
      onSwipeableCloseStartDrag={mark}
      onSwipeableWillClose={mark}
      onSwipeableWillOpen={() => {
        mark();
        const s = swipes.current;
        if (s.open && s.open !== swipe.current) s.open.close();
        s.open = swipe.current;
      }}
      onSwipeableClose={() => {
        if (swipes.current.open === swipe.current) swipes.current.open = null;
      }}
      renderRightActions={() => (
        <View style={st.actions}>
          <Pressable
            onPress={edit}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${entry.food_name}`}
            style={({ pressed }) => [st.action, st.editAction, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="create-outline" size={20} color={colors.text} />
            <Text style={st.editText}>Edit</Text>
          </Pressable>
          <Pressable
            onPress={del}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${entry.food_name}`}
            style={({ pressed }) => [st.action, st.deleteAction, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="trash-outline" size={20} color={colors.white} />
            <Text style={st.deleteText}>Delete</Text>
          </Pressable>
        </View>
      )}
    >
      <Pressable
        onPress={onPress}
        onLongPress={() => Date.now() - swipes.current.at >= SWIPE_RELEASE_MS && del()}
        accessibilityHint="Swipe left to edit or delete"
        accessibilityActions={[
          { name: 'edit', label: 'Edit' },
          { name: 'delete', label: 'Delete' },
        ]}
        onAccessibilityAction={(ev) =>
          ev.nativeEvent.actionName === 'edit' ? edit() : ev.nativeEvent.actionName === 'delete' && del()
        }
        style={({ pressed }) => [st.entry, pressed && { opacity: 0.6 }]}
      >
        <View style={{ flex: 1, marginRight: space.sm }}>
          <Text style={st.entryName} numberOfLines={1}>
            {entry.food_name}
          </Text>
          <Text style={st.entrySub}>{entryAmount(entry)}</Text>
        </View>
        <Text style={st.entryKcal}>{Math.round(Number(entry.kcal))} kcal</Text>
      </Pressable>
    </Swipeable>
  );
}

/** Each swipe action (Edit, Delete). */
const ACTION_WIDTH = 80;

const useStyles = makeStyles(({ colors }) => ({
  dayNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  dayButton: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 4 },
  dayText: { fontSize: 16, fontWeight: '800', letterSpacing: 1.2, color: colors.text },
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
  // Rows run edge to edge inside the card so the Delete action meets the card's border. The row needs an
  // opaque background: the action sits behind it until the row slides.
  swipe: { marginHorizontal: -space.md },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: space.md,
    backgroundColor: colors.card,
  },
  actions: { flexDirection: 'row' },
  action: { width: ACTION_WIDTH, alignItems: 'center', justifyContent: 'center', gap: 2 },
  editAction: { backgroundColor: colors.border }, // a neutral step off the card; text on it is ≥ 12:1
  editText: { fontSize: 13, fontWeight: '700', color: colors.text },
  deleteAction: { backgroundColor: colors.primaryDark }, // under white text, like every red fill (see theme.ts)
  deleteText: { fontSize: 13, fontWeight: '700', color: colors.white },
  entryName: { fontSize: 15, fontWeight: '600', color: colors.text },
  entrySub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  entryKcal: { fontSize: 14, fontWeight: '700', color: colors.text },
}));
