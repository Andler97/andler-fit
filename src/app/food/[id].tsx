import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, IconButton, Ionicons, Ring, Screen, SelectSheet } from '@/components/kit';
import { useAuth } from '@/providers/auth';
import { dayTitle, isISODate, mealForNow, todayLocalISO } from '@/lib/dates';
import { MEALS, isMealType, mealLabel } from '@/lib/diary';
import { errorMessage } from '@/lib/errors';
import {
  GRAMS,
  defaultPortion,
  energySplit,
  fmtNum,
  getFood,
  gramsFor,
  isFavorite,
  macrosFor,
  portionOptions,
  setFavorite,
  trackFood,
  type FoodItem,
  type PortionOption,
} from '@/lib/food';
import type { MealType } from '@/types/db';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

const MEAL_OPTIONS = MEALS.map((m) => ({ key: m.key, label: m.label }));

export default function FoodDetail() {
  const { colors } = useTheme();
  const st = useStyles();
  const params = useLocalSearchParams<{ id: string; meal?: string; date?: string }>();
  const id = String(params.id ?? '');
  // The diary day being viewed (from add-food / scan); Track logs to it.
  const today = todayLocalISO();
  const day = isISODate(params.date) ? params.date : today;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session?.user.id;

  const [item, setItem] = useState<FoodItem | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [option, setOption] = useState<PortionOption>(GRAMS);
  // Empty means 0: the Grams field starts blank (placeholder "0") so the user types their own amount.
  const [qty, setQty] = useState('');
  const [meal, setMeal] = useState<MealType>(isMealType(params.meal) ? params.meal : mealForNow());
  const [favorite, setFavoriteState] = useState(false);
  const [sheet, setSheet] = useState<'portion' | 'meal' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getFood(id)
      .then((f) => {
        if (!active) return;
        if (!f) {
          setLoadError('This food is not available any more. Search for it again.');
          return;
        }
        const d = defaultPortion(f);
        setItem(f);
        setOption(d.option);
        setQty(d.quantity > 0 ? fmtNum(d.quantity) : '');
      })
      .catch((e: unknown) => active && setLoadError(errorMessage(e, 'Could not load this food.')));
    return () => {
      active = false;
    };
  }, [id]);

  const foodId = item?.foodId ?? null;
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

  if (loadError || !item) {
    return (
      <Screen>
        <View style={st.header}>
          <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        </View>
        {loadError ? (
          <Text style={st.error}>{loadError}</Text>
        ) : (
          <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} />
        )}
      </Screen>
    );
  }

  const options = portionOptions(item);
  const quantity = parseFloat(qty.replace(',', '.'));
  const valid = Number.isFinite(quantity) && quantity > 0;
  const grams = valid ? gramsFor(option, quantity) : 0;
  const macros = macrosFor(item, grams);
  const split = energySplit(macros);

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

  const track = async () => {
    if (!uid || !valid) return;
    setSaving(true);
    try {
      await trackFood(uid, item, meal, option, quantity, day);
      router.dismissTo('/(tabs)');
    } catch (e) {
      setSaving(false);
      Alert.alert('Could not track', errorMessage(e));
    }
  };

  return (
    <Screen>
      <View style={st.header}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <IconButton
          icon={favorite ? 'heart' : 'heart-outline'}
          color={colors.primary}
          label={favorite ? 'Remove from favorites' : 'Add to favorites'}
          onPress={toggleFavorite}
          disabled={!foodId}
        />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: space.lg }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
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
        <Text style={st.name}>{item.name}</Text>
        {item.brand ? <Text style={st.brand}>{item.brand}</Text> : null}

        <View style={st.amountRow}>
          <TextInput
            value={qty}
            onChangeText={setQty}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.muted}
            autoFocus={option.grams == null}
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
            <Text style={st.dayText}>Logging to {dayTitle(day, today)}</Text>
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

      <View style={{ paddingTop: space.sm, paddingBottom: insets.bottom + space.sm }}>
        <Button title="Track" onPress={track} loading={saving} disabled={!valid || !uid} />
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
  error: { color: colors.danger, marginTop: space.lg },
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
}));
