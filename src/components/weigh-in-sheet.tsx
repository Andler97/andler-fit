import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Button, ErrorNote, IconButton, Sheet, confirmAsync } from '@/components/kit';
import { addDays, dayLabel, dayTitle, todayLocalISO } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import {
  WEIGHT_MAX_KG,
  WEIGHT_MIN_KG,
  WEIGH_IN_PAST_DAYS,
  deleteWeightDay,
  fmtKg,
  logWeight,
  parseKg,
} from '@/lib/weight';
import { space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

/**
 * Log or edit one day's weigh-in: a day stepper (today back to a year ago), the weight with ±0.1 kg steppers, Save,
 * and Delete when the day already has one. Opens on `day`, prefilled with that day's weight or the last one.
 */
export function WeighInSheet({
  visible,
  uid,
  day: openDay,
  existing,
  lastKg,
  onClose,
  onSaved,
}: {
  visible: boolean;
  uid: string | undefined;
  day: string;
  /** The weight logged on each day that has one. */
  existing: Record<string, number>;
  /** Prefill for a day without a weigh-in. */
  lastKg: number | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const today = todayLocalISO();
  const min = addDays(today, -WEIGH_IN_PAST_DAYS);
  const [day, setDay] = useState(openDay);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = existing[day] as number | undefined;

  // Every opening starts over from its own day.
  useEffect(() => {
    if (!visible) return;
    setDay(openDay);
    const kg = existing[openDay] ?? lastKg;
    setText(kg != null ? fmtKg(kg) : '');
    setError(null);
    // `existing` and `lastKg` are read as they are when the sheet opens, not on every reload behind it.
  }, [visible, openDay]);

  const goTo = (d: string) => {
    setDay(d);
    const kg = existing[d];
    if (kg != null) setText(fmtKg(kg));
    setError(null);
  };

  const nudge = (delta: number) => {
    const n = parseKg(text) ?? lastKg ?? 70;
    setText(fmtKg(Math.min(WEIGHT_MAX_KG, Math.max(WEIGHT_MIN_KG, Math.round((n + delta) * 10) / 10))));
    setError(null);
  };

  const save = async () => {
    if (!uid) return;
    const kg = parseKg(text);
    if (kg == null) {
      setError(`Enter your weight in kg, from ${WEIGHT_MIN_KG} to ${WEIGHT_MAX_KG}.`);
      return;
    }
    try {
      setBusy(true);
      setError(null);
      await logWeight(uid, day, kg);
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e, 'Could not save the weigh-in.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!uid || current == null) return;
    const l = dayLabel(day, today);
    const which = l.relative ? `${l.rel.toLowerCase()}’s weigh-in` : `the weigh-in on ${l.date}`;
    const ok = await confirmAsync('Delete weigh-in?', `Remove ${which} (${fmtKg(current)} kg)?`);
    if (!ok) return;
    try {
      setBusy(true);
      setError(null);
      await deleteWeightDay(uid, day);
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e, 'Could not delete the weigh-in.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} title={current != null ? 'Edit weigh-in' : 'Log weight'} onClose={onClose}>
      <View style={s.dayRow}>
        <IconButton icon="chevron-back" variant="plain" label="Previous day" onPress={() => goTo(addDays(day, -1))} disabled={day <= min} />
        <Text style={s.day} accessibilityLiveRegion="polite">
          {dayTitle(day, today)}
        </Text>
        <IconButton icon="chevron-forward" variant="plain" label="Next day" onPress={() => goTo(addDays(day, 1))} disabled={day >= today} />
      </View>

      <View style={s.weightRow}>
        <IconButton icon="remove" variant="light" size={48} label="0.1 kg less" onPress={() => nudge(-0.1)} />
        <View style={s.inputWrap}>
          <TextInput
            value={text}
            onChangeText={(t) => {
              setText(t);
              setError(null);
            }}
            keyboardType="decimal-pad"
            inputMode="decimal"
            selectTextOnFocus
            maxLength={5}
            placeholder="0.0"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Weight in kilograms"
            style={s.input}
            onSubmitEditing={save}
          />
          <Text style={s.unit}>kg</Text>
        </View>
        <IconButton icon="add" variant="light" size={48} label="0.1 kg more" onPress={() => nudge(0.1)} />
      </View>

      {error ? <ErrorNote message={error} style={{ marginTop: space.sm }} /> : null}
      <View style={{ height: space.md }} />
      <Button title={current != null ? 'Update' : 'Save'} loading={busy} onPress={save} />
      {current != null ? (
        <>
          <View style={{ height: space.sm }} />
          <Button title="Delete weigh-in" variant="secondary" disabled={busy} onPress={remove} />
        </>
      ) : null}
    </Sheet>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  day: { fontSize: 16, fontWeight: '700', color: colors.text },
  weightRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' },
  input: {
    minWidth: 110,
    textAlign: 'center',
    fontSize: 44,
    fontWeight: '800',
    color: colors.text,
    paddingVertical: space.xs,
    borderBottomWidth: 2,
    borderBottomColor: colors.border,
  },
  unit: { fontSize: 18, fontWeight: '700', color: colors.muted, marginLeft: 6 },
}));
