import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, IconButton, Ionicons, Ring, Screen, SelectSheet, confirmAsync } from '@/components/kit';
import { useAuth } from '@/providers/auth';
import { dayPhrase, dayTitle, todayLocalISO } from '@/lib/dates';
import { MEALS, isMealType, mealLabel } from '@/lib/diary';
import { errorMessage } from '@/lib/errors';
import {
  energySplit,
  fmtNum,
  gramsFor,
  isFavorite,
  macrosFor,
  portionOptions,
  setFavorite,
  type FoodItem,
  type PortionOption,
} from '@/lib/food';
import type { MealType } from '@/types/db';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

const MEAL_OPTIONS = MEALS.map((m) => ({ key: m.key, label: m.label }));

/**
 * A food with its amount, portion and meal, macros and energy split: the food detail screen (mode "track", logs a
 * new entry) and a logged entry's edit screen (mode "edit", saves changes or deletes it). Rendered once the food
 * has loaded; the screens show `FoodFormMessage` until then.
 */
export function FoodForm({
  item,
  initial,
  day,
  mode,
  onSubmit,
  onDelete,
}: {
  item: FoodItem;
  /** Quantity 0 leaves the field empty (placeholder "0"), for Grams on a new entry (owner, 2026-11-21). */
  initial: { option: PortionOption; quantity: number; meal: MealType };
  /** The diary day ('YYYY-MM-DD', local) the entry is or will be on. */
  day: string;
  mode: 'track' | 'edit';
  /** Saves; throws to show an error. The screen navigates away on success. */
  onSubmit: (meal: MealType, option: PortionOption, quantity: number) => Promise<void>;
  /** Edit mode: deletes the entry (after this form's confirm); throws to show an error. */
  onDelete?: () => Promise<void>;
}) {
  const { colors } = useTheme();
  const st = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session?.user.id;
  const today = todayLocalISO();

  const initialQty = initial.quantity > 0 ? fmtNum(initial.quantity) : '';
  const [option, setOption] = useState<PortionOption>(initial.option);
  const [qty, setQty] = useState(initialQty);
  const [meal, setMeal] = useState<MealType>(initial.meal);
  const [favorite, setFavoriteState] = useState(false);
  const [sheet, setSheet] = useState<'portion' | 'meal' | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const foodId = item.foodId;
  useEffect(() => {
    if (!uid || !foodId) return;
    let active = true;
    isFavorite(uid, foodId)
      .then((v) => active && setFavoriteState(v))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [uid, foodId]);

  const options = portionOptions(item);
  const quantity = parseFloat(qty.replace(',', '.'));
  const valid = Number.isFinite(quantity) && quantity > 0;
  const grams = valid ? gramsFor(option, quantity) : 0;
  const macros = macrosFor(item, grams);
  const split = energySplit(macros);
  // The field shows one decimal; an untouched amount saves exactly as it was logged.
  const amountChanged = option.key !== initial.option.key || qty !== initialQty;
  const changed = amountChanged || meal !== initial.meal;

  const pickPortion = (key: string) => {
    const next = options.find((o) => o.key === key);
    if (!next || next.key === option.key) return;
    // Grams always starts at 0 (empty) for the user to type; a named portion starts at one of it.
    setQty(next.grams == null ? '' : '1');
    setOption(next);
  };

  const toggleFavorite = async () => {
    if (!uid || !foodId) return;
    const next = !favorite;
    setFavoriteState(next);
    try {
      await setFavorite(uid, foodId, next);
    } catch (e) {
      setFavoriteState(!next);
      Alert.alert('Could not update favorites', errorMessage(e));
    }
  };

  const submit = async () => {
    if (!valid || busy) return;
    setBusy('save');
    setError(null);
    try {
      await onSubmit(meal, option, amountChanged ? quantity : initial.quantity);
    } catch (e) {
      setBusy(null);
      setError(errorMessage(e, mode === 'track' ? 'Could not track this food.' : 'Could not save your changes.'));
    }
  };

  const remove = async () => {
    if (!onDelete || busy) return;
    const ok = await confirmAsync('Delete entry?', `Remove ${item.name} from ${dayPhrase(day, today)}?`);
    if (!ok) return;
    setBusy('delete');
    setError(null);
    try {
      await onDelete();
    } catch (e) {
      setBusy(null);
      setError(errorMessage(e, 'Could not delete the entry.'));
    }
  };

  return (
    <Screen>
      <View style={st.header}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        {mode === 'edit' ? (
          <Text style={st.headerTitle} accessibilityRole="header">
            Edit entry
          </Text>
        ) : null}
        {foodId ? (
          <IconButton
            icon={favorite ? 'heart' : 'heart-outline'}
            color={colors.primary}
            label={favorite ? 'Remove from favorites' : 'Add to favorites'}
            onPress={toggleFavorite}
          />
        ) : (
          <View style={st.headerSpacer} />
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: space.lg }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {mode === 'edit' && !foodId ? null : (
          // An entry whose food row is gone is edited from its own snapshot: no source to show.
          <View style={st.badge}>
            {item.verified ? (
              <>
                <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                <Text style={st.badgeText}>Verified · USDA</Text>
              </>
            ) : (
              <Text style={st.badgeMuted}>{item.source === 'off' ? 'Open Food Facts' : 'Custom food'}</Text>
            )}
          </View>
        )}
        <Text style={st.name}>{item.name}</Text>
        {item.brand ? <Text style={st.brand}>{item.brand}</Text> : null}

        <View style={st.amountRow}>
          <TextInput
            value={qty}
            onChangeText={setQty}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.muted}
            autoFocus={mode === 'track' && option.grams == null}
            selectTextOnFocus
            style={[st.field, st.qty]}
            accessibilityLabel="Quantity"
          />
          <Pressable
            style={[st.field, st.select, { flex: 1 }]}
            onPress={() => setSheet('portion')}
            accessibilityRole="button"
            accessibilityLabel={`Portion: ${option.label}`}
          >
            <Text style={st.selectText} numberOfLines={1}>
              {option.label}
            </Text>
            <Ionicons name="chevron-down" size={18} color={colors.muted} />
          </Pressable>
        </View>
        <Pressable
          style={[st.field, st.select, { marginTop: space.sm }]}
          onPress={() => setSheet('meal')}
          accessibilityRole="button"
          accessibilityLabel={`Meal: ${mealLabel(meal)}`}
        >
          <Text style={st.selectText}>{mealLabel(meal)}</Text>
          <Ionicons name="chevron-down" size={18} color={colors.muted} />
        </Pressable>
        {day !== today ? (
          <View style={st.dayRow}>
            <Ionicons name="calendar-outline" size={15} color={colors.muted} />
            <Text style={st.dayText}>
              {mode === 'track' ? 'Logging to' : 'Logged for'} {dayTitle(day, today)}
            </Text>
          </View>
        ) : null}

        <View style={st.kcalRow}>
          <Ionicons name="flame" size={20} color={colors.primary} />
          <Text style={st.kcal}>{macros.kcal} kcal</Text>
          {option.grams != null && valid ? <Text style={st.grams}>· {fmtNum(grams)} g</Text> : null}
        </View>

        <Card style={st.rings}>
          <MacroRing label="Carbs" pct={split.carbs} grams={macros.carbs_g} color={colors.carbs} />
          <MacroRing label="Protein" pct={split.protein} grams={macros.protein_g} color={colors.protein} />
          <MacroRing label="Fat" pct={split.fat} grams={macros.fat_g} color={colors.fat} />
        </Card>
      </ScrollView>

      <View style={{ paddingTop: space.sm, paddingBottom: insets.bottom + (onDelete ? 0 : space.sm) }}>
        {error ? (
          <Text style={st.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <Button
          title={mode === 'track' ? 'Track' : 'Save'}
          onPress={submit}
          loading={busy === 'save'}
          disabled={!valid || !uid || (mode === 'edit' && !changed) || busy === 'delete'}
        />
        {onDelete ? (
          <Pressable
            onPress={remove}
            disabled={busy != null}
            accessibilityRole="button"
            style={({ pressed }) => [st.delete, (pressed || busy != null) && { opacity: 0.6 }]}
          >
            {busy === 'delete' ? (
              <ActivityIndicator color={colors.danger} />
            ) : (
              <Text style={st.deleteText}>Delete entry</Text>
            )}
          </Pressable>
        ) : null}
      </View>

      <SelectSheet
        visible={sheet === 'portion'}
        title="How much?"
        options={options}
        selected={option.key}
        onSelect={pickPortion}
        onClose={() => setSheet(null)}
      />
      <SelectSheet
        visible={sheet === 'meal'}
        title="Meal"
        options={MEAL_OPTIONS}
        selected={meal}
        onSelect={(k) => isMealType(k) && setMeal(k)}
        onClose={() => setSheet(null)}
      />
    </Screen>
  );
}

/** The food (or entry) screens before the form: a spinner while loading, or why it can't show. */
export function FoodFormMessage({ error }: { error: string | null }) {
  const { colors } = useTheme();
  const st = useStyles();
  const router = useRouter();
  return (
    <Screen>
      <View style={st.header}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
      </View>
      {error ? (
        <Text style={[st.error, { marginTop: space.lg }]}>{error}</Text>
      ) : (
        <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} />
      )}
    </Screen>
  );
}

function MacroRing({ label, pct, grams, color }: { label: string; pct: number; grams: number; color: string }) {
  const st = useStyles();
  return (
    <View style={st.ringCol} accessibilityLabel={`${label}: ${fmtNum(grams)} grams, ${pct}% of calories`}>
      <Ring size={76} stroke={7} progress={pct / 100} color={color}>
        <Text style={st.pct}>{pct}%</Text>
      </Ring>
      <Text style={st.ringLabel}>{label}</Text>
      <Text style={st.ringGrams}>{fmtNum(grams)} g</Text>
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.md },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.text },
  headerSpacer: { width: 40 }, // IconButton's size, so the title stays centered
  error: { color: colors.danger, marginBottom: space.sm },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.md },
  badgeText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  badgeMuted: { fontSize: 14, color: colors.muted },
  name: { fontSize: 24, fontWeight: '800', color: colors.text, marginTop: space.xs },
  brand: { fontSize: 15, color: colors.muted, marginTop: 2 },
  amountRow: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
  field: {
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
  },
  qty: { width: 76, fontSize: 17, color: colors.text, textAlign: 'center' },
  // No flex here: the meal picker sits in a column, where flex: 1 squashes its height (flexBasis 0).
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectText: { fontSize: 17, color: colors.text, flex: 1, marginRight: space.xs },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  dayText: { fontSize: 14, color: colors.muted },
  kcalRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.lg },
  kcal: { fontSize: 22, fontWeight: '700', color: colors.text },
  grams: { fontSize: 15, color: colors.muted },
  rings: { flexDirection: 'row', justifyContent: 'space-around', marginTop: space.lg, paddingVertical: space.lg },
  ringCol: { alignItems: 'center' },
  pct: { fontSize: 16, fontWeight: '700', color: colors.text },
  ringLabel: { fontSize: 14, color: colors.text, marginTop: space.sm },
  ringGrams: { fontSize: 14, color: colors.muted, marginTop: 2 },
  delete: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: space.xs },
  deleteText: { fontSize: 16, fontWeight: '700', color: colors.danger },
}));
