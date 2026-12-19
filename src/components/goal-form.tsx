import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { CoachLines } from '@/components/coach';
import { Button, Card, IconButton, Ionicons, Pill, Screen } from '@/components/kit';
import { goalLines } from '@/lib/coach';
import { goalRate, loadGoalContext, saveGoal } from '@/lib/goals';
import {
  KCAL_PER_KG,
  PROTEIN_OVERRIDE_PER_KG,
  PROTEIN_RECOMMENDED_PER_KG,
  bmr,
  defaultProteinPerKg,
  kcalFloor,
  macroTargets,
  tdee,
} from '@/lib/nutrition';
import {
  DIRTY_BULK_RATE_KG_PER_WEEK,
  LEAN_BULK_RATE_KG_PER_WEEK,
  goalCategory,
} from '@/lib/meal-plan-core';
import { useAuth } from '@/providers/auth';
import type { ActivityLevel, GoalType, Sex } from '@/types/db';
import { space } from '@/lib/theme';
import { makeStyles, useTheme, useThemePreview } from '@/providers/theme';

const GOALS: { key: GoalType; label: string }[] = [
  { key: 'lose_weight', label: 'Lose weight' },
  { key: 'gain_muscle', label: 'Gain muscle' },
  { key: 'recomp', label: 'Recomp' },
];
/** Gain goals pick a pace (owner, 2026-12-08); it decides the surplus and the meal-plan category. */
const BULKS: { rate: number; label: string }[] = [
  { rate: LEAN_BULK_RATE_KG_PER_WEEK, label: 'Lean bulk' },
  { rate: DIRTY_BULK_RATE_KG_PER_WEEK, label: 'Dirty bulk' },
];
/** Male or Female only (owner, 2026-12-18: no "Other"). */
const SEXES: { key: Sex; label: string }[] = [
  { key: 'male', label: 'Male' },
  { key: 'female', label: 'Female' },
];
const ACTIVITIES: { key: ActivityLevel; label: string }[] = [
  { key: 'sedentary', label: 'Sedentary' },
  { key: 'light', label: 'Light' },
  { key: 'moderate', label: 'Moderate' },
  { key: 'active', label: 'Active' },
  { key: 'very_active', label: 'Very active' },
];

/**
 * Goal + body-metrics form. `onboarding` starts from defaults and the root redirect gate moves the
 * user on once `onboarded_at` is set; `edit` prefills from the saved profile, active goal and latest
 * weigh-in, and calls `onDone` after saving.
 */
export function GoalForm({ mode, onDone }: { mode: 'onboarding' | 'edit'; onDone?: () => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  const { session, profile, refreshProfile } = useAuth();
  // Tapping Male/Female shows that theme right away; leaving the form (saved or not) goes back to the profile's.
  const previewSex = useThemePreview();
  useEffect(() => () => previewSex(undefined), [previewSex]);
  const [goalType, setGoalType] = useState<GoalType>('lose_weight');
  const [bulkRate, setBulkRate] = useState(LEAN_BULK_RATE_KG_PER_WEEK);
  // Onboarding starts on Male, like the theme. Edit starts empty until the profile loads, so a profile without a
  // sex keeps both pills off and Save asks for one instead of guessing.
  const [sex, setSex] = useState<Sex | null>(mode === 'onboarding' ? 'male' : null);
  const [activity, setActivity] = useState<ActivityLevel>('moderate');
  const [age, setAge] = useState('30');
  const [height, setHeight] = useState('175');
  const [weight, setWeight] = useState('80');
  const [targetWeight, setTargetWeight] = useState('');
  const [lastWeightKg, setLastWeightKg] = useState<number | null>(null);
  // Protein in g/kg when the user overrides the goal's default; null follows the goal (and changes with it).
  const [proteinPerKg, setProteinPerKg] = useState<number | null>(null);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);

  const uid = session?.user.id;
  useEffect(() => {
    if (mode !== 'edit' || !uid) return;
    let active = true;
    loadGoalContext(uid, profile)
      .then(({ draft, lastWeightKg: last }) => {
        if (!active) return;
        if (draft.goalType) setGoalType(draft.goalType);
        if (draft.goalType === 'gain_muscle') {
          const lean = goalCategory({ goal_type: 'gain_muscle', rate_kg_per_week: draft.rateKgPerWeek }) === 'lean_bulk';
          setBulkRate(lean ? LEAN_BULK_RATE_KG_PER_WEEK : DIRTY_BULK_RATE_KG_PER_WEEK);
        }
        if (draft.sex) setSex(draft.sex);
        if (draft.activity) setActivity(draft.activity);
        if (draft.age != null) setAge(String(draft.age));
        if (draft.heightCm != null) setHeight(String(draft.heightCm));
        if (draft.weightKg != null) setWeight(String(draft.weightKg));
        setTargetWeight(draft.targetWeightKg != null ? String(draft.targetWeightKg) : '');
        setProteinPerKg(draft.proteinPerKg ?? null);
        setLastWeightKg(last);
      })
      .catch((e: unknown) =>
        Alert.alert('Could not load your goal', e instanceof Error ? e.message : 'Please try again.'),
      )
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
    // Load once per screen (not on `profile` changes), so refreshing after a save doesn't reset the form.
  }, [mode, uid]);

  const save = async () => {
    if (!uid) return;
    const ageN = parseInt(age, 10);
    const heightN = parseFloat(height);
    const weightN = parseFloat(weight);
    const targetN = targetWeight.trim() ? parseFloat(targetWeight) : null;
    if (!sex) {
      Alert.alert('Missing info', 'Please pick Male or Female.');
      return;
    }
    if (!ageN || !heightN || !weightN || (targetN != null && !targetN)) {
      Alert.alert('Missing info', 'Please fill age, height and weight with numbers.');
      return;
    }
    try {
      setSaving(true);
      await saveGoal(
        uid,
        {
          goalType,
          sex,
          activity,
          age: ageN,
          heightCm: heightN,
          weightKg: weightN,
          targetWeightKg: targetN,
          rateKgPerWeek: goalType === 'gain_muscle' ? bulkRate : null,
          proteinPerKg,
        },
        { profile, lastWeightKg },
      );
      await refreshProfile();
      onDone?.();
    } catch (e: unknown) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Screen style={{ justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: space.lg }}>
        <Text style={s.h1}>{mode === 'edit' ? 'Edit goal' : 'Set your goal'}</Text>
        <CoachLines style={{ marginBottom: space.md }} lines={goalLines(mode)} />

        <Text style={s.label}>Goal</Text>
        <View style={s.row}>
          {GOALS.map((g) => (
            <Pill key={g.key} label={g.label} active={goalType === g.key} onPress={() => setGoalType(g.key)} />
          ))}
        </View>

        {goalType === 'gain_muscle' ? (
          <>
            <Text style={s.label}>Pace</Text>
            <View style={s.row}>
              {BULKS.map((b) => (
                <Pill key={b.label} label={b.label} active={bulkRate === b.rate} onPress={() => setBulkRate(b.rate)} />
              ))}
            </View>
            <Text style={s.hint}>
              {`About +${bulkRate} kg a week (+${Math.round((bulkRate * KCAL_PER_KG) / 7)} kcal a day).`}
            </Text>
          </>
        ) : null}

        <Text style={s.label}>Sex</Text>
        <View style={s.row}>
          {SEXES.map((x) => (
            <Pill
              key={x.key}
              label={x.label}
              active={sex === x.key}
              onPress={() => {
                setSex(x.key);
                previewSex(x.key);
              }}
            />
          ))}
        </View>

        <View style={s.grid}>
          <Field label="Age" value={age} onChange={setAge} />
          <Field label="Height (cm)" value={height} onChange={setHeight} />
          <Field label="Weight (kg)" value={weight} onChange={setWeight} />
          <Field label="Target kg (optional)" value={targetWeight} onChange={setTargetWeight} />
        </View>

        <Text style={s.label}>Activity</Text>
        <View style={s.row}>
          {ACTIVITIES.map((a) => (
            <Pill key={a.key} label={a.label} active={activity === a.key} onPress={() => setActivity(a.key)} />
          ))}
        </View>

        <TargetsCard
          goalType={goalType}
          rate={goalRate(goalType, goalType === 'gain_muscle' ? bulkRate : null)}
          sex={sex}
          activity={activity}
          age={parseInt(age, 10)}
          heightCm={parseFloat(height)}
          weightKg={parseFloat(weight)}
          proteinPerKg={proteinPerKg}
          onProteinPerKg={setProteinPerKg}
        />

        <View style={{ height: space.lg }} />
        <Button title={mode === 'edit' ? 'Save' : 'Save and continue'} loading={saving} onPress={save} />
        {mode === 'edit' && onDone ? (
          <>
            <View style={{ height: space.sm }} />
            <Button title="Cancel" variant="secondary" disabled={saving} onPress={onDone} />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const fmtKcal = (n: number) => Math.round(n).toLocaleString('en-US');
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The targets the form will save, live as it's filled in: kcal (and how it was worked out), protein, carbs and
 * fat, and the protein override (board: "protein 1.6–2.2 g/kg, user can override"). Raising protein takes the
 * calories from carbs; the + stops where carbs would reach zero.
 */
function TargetsCard({
  goalType,
  rate,
  sex,
  activity,
  age,
  heightCm,
  weightKg,
  proteinPerKg,
  onProteinPerKg,
}: {
  goalType: GoalType;
  rate: number | null;
  sex: Sex | null;
  activity: ActivityLevel;
  age: number;
  heightCm: number;
  weightKg: number;
  proteinPerKg: number | null;
  onProteinPerKg: (perKg: number | null) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const valid = sex != null && age >= 10 && age <= 120 && heightCm >= 100 && heightCm <= 250 && weightKg >= 25 && weightKg <= 350;
  if (!valid) {
    return (
      <>
        <Text style={s.label}>Your daily targets</Text>
        <Card>
          <Text style={s.hint}>Fill in sex, age, height and weight to see your targets.</Text>
        </Card>
      </>
    );
  }
  const maintenance = tdee(bmr({ sex, weightKg, heightCm, age }), activity);
  const fallback = defaultProteinPerKg(goalType);
  const perKg = proteinPerKg ?? fallback;
  // An override that matches the goal's default (after switching goals) reads as the default.
  const overridden = proteinPerKg != null && proteinPerKg !== fallback;
  const t = macroTargets({ goalType, tdee: maintenance, weightKg, sex, rateKgPerWeek: rate ?? undefined, proteinPerKg: perKg });
  const floored = t.kcal === kcalFloor(sex) && Math.round(maintenance) !== t.kcal && goalType !== 'gain_muscle';
  const delta = Math.round(Math.abs(t.kcal - maintenance));
  const sign = goalType === 'lose_weight' ? '−' : '+';
  const basis = floored
    ? `Maintenance ${fmtKcal(maintenance)} kcal\n${fmtKcal(t.kcal)} is the lowest target the app sets`
    : goalType === 'recomp'
      ? `Maintenance: recomp keeps calories level and builds with protein`
      : `Maintenance ${fmtKcal(maintenance)} kcal\n${sign} ${fmtKcal(delta)} kcal for about ${sign}${rate} kg a week`;
  // Raising protein takes calories from carbs; stop before carbs reach zero.
  const roomPerKg = Math.floor(((t.kcal - t.fat_g * 9) / 4 / weightKg) * 10) / 10;
  const maxPerKg = Math.min(PROTEIN_OVERRIDE_PER_KG.max, Math.max(roomPerKg, fallback));
  const set = (next: number) => {
    const v = round1(Math.min(maxPerKg, Math.max(PROTEIN_OVERRIDE_PER_KG.min, next)));
    onProteinPerKg(v === fallback ? null : v);
  };
  const outside = perKg < PROTEIN_RECOMMENDED_PER_KG.min || perKg > PROTEIN_RECOMMENDED_PER_KG.max;
  return (
    <>
      <Text style={s.label}>Your daily targets</Text>
      <Card>
        <Text style={s.kcal} accessibilityLabel={`${t.kcal} kilocalories a day`}>
          {fmtKcal(t.kcal)}
          <Text style={s.kcalUnit}> kcal a day</Text>
        </Text>
        <Text style={[s.hint, { marginTop: 2 }]}>{basis}</Text>
        <View style={s.macros}>
          {(
            [
              ['Protein', t.protein_g, colors.protein],
              ['Carbs', t.carbs_g, colors.carbs],
              ['Fat', t.fat_g, colors.fat],
            ] as const
          ).map(([label, grams, color]) => (
            <View key={label} style={s.macro} accessible accessibilityLabel={`${label} ${grams} grams`}>
              <View style={[s.macroDot, { backgroundColor: color }]} />
              <View>
                <Text style={s.macroValue}>{grams} g</Text>
                <Text style={s.macroLabel}>{label}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={s.divider} />
        <View style={s.proteinRow}>
          <View style={{ flex: 1, marginRight: space.sm }}>
            <Text style={s.itemTitle}>Protein per kg</Text>
            <Text style={[s.hint, { marginTop: 2 }]}>
              {overridden ? 'Your choice' : 'Set for your goal'}
              {'\n'}Usual range {PROTEIN_RECOMMENDED_PER_KG.min}–{PROTEIN_RECOMMENDED_PER_KG.max}
            </Text>
          </View>
          <IconButton
            icon="remove"
            variant="light"
            size={40}
            label="Less protein"
            onPress={() => set(perKg - 0.1)}
            disabled={perKg <= PROTEIN_OVERRIDE_PER_KG.min}
          />
          <Text style={s.stepValue} accessibilityLiveRegion="polite" accessibilityLabel={`${perKg.toFixed(1)} grams per kilogram`}>
            {perKg.toFixed(1)}
          </Text>
          <IconButton
            icon="add"
            variant="light"
            size={40}
            label="More protein"
            onPress={() => set(perKg + 0.1)}
            disabled={perKg >= maxPerKg}
          />
        </View>
        {outside ? (
          <View style={s.note}>
            <Ionicons name="alert-circle" size={15} color={colors.amber} />
            <Text style={[s.hint, { flex: 1 }]}>
              {perKg > PROTEIN_RECOMMENDED_PER_KG.max
                ? 'Above the usual range: fine if you like it, the extra comes out of carbs.'
                : goalType === 'lose_weight'
                  ? 'Below the usual range: muscle is harder to keep while you lose weight.'
                  : goalType === 'gain_muscle'
                    ? 'Below the usual range: muscle grows slower on less protein.'
                    : 'Below the usual range: recomp leans on protein to build muscle.'}
            </Text>
          </View>
        ) : null}
        {overridden ? (
          <Pressable onPress={() => onProteinPerKg(null)} accessibilityRole="button" style={s.reset}>
            <Text style={s.resetText}>Reset to {fallback.toFixed(1)} g/kg</Text>
          </Pressable>
        ) : null}
      </Card>
    </>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={{ width: '48%', marginBottom: space.md }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="numeric"
        style={s.input}
        placeholderTextColor={colors.muted}
      />
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  h1: { fontSize: 28, fontWeight: '800', color: colors.text, marginBottom: space.lg },
  label: { fontSize: 14, fontWeight: '600', color: colors.muted, marginBottom: 8, marginTop: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  hint: { fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 4 },
  kcal: { fontSize: 32, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  kcalUnit: { fontSize: 15, fontWeight: '700', color: colors.muted },
  macros: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.md },
  macro: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  macroDot: { width: 10, height: 10, borderRadius: 5 },
  macroValue: { fontSize: 17, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  macroLabel: { fontSize: 12, color: colors.muted },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: space.md },
  proteinRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  itemTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  stepValue: { minWidth: 40, textAlign: 'center', fontSize: 17, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: space.sm },
  reset: { alignSelf: 'flex-start', paddingVertical: 8, marginTop: 2 },
  resetText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: space.md },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, fontSize: 16, color: colors.text, backgroundColor: colors.card },
}));
