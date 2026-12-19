import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, ErrorNote, Ionicons, Pill } from '@/components/kit';
import type { PlanChoice } from '@/lib/training';
import {
  FOCUS_INFO,
  FULL_GYM,
  GEAR_OPTIONS,
  LEVEL_INFO,
  LEVELS,
  MAX_DAYS,
  MIN_DAYS,
  type Gear,
  type Level,
  type TrainingFocus,
} from '@/lib/training-core';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

/** Gear that gives real pulling work (rows, pull-ups, pulldowns); without it, back work is floor raises. */
const PULL_GEAR: Gear[] = ['dumbbells', 'pullup_bar', 'cable', 'barbell'];
const DAYS = Array.from({ length: MAX_DAYS - MIN_DAYS + 1 }, (_, i) => MIN_DAYS + i);

/** "No equipment", "Full gym" or "Dumbbells, Bench". */
export function gearSummary(gear: Gear[]): string {
  const own = GEAR_OPTIONS.filter((g) => gear.includes(g.key));
  if (!own.length) return 'No equipment';
  if (FULL_GYM.every((g) => gear.includes(g))) return 'Full gym';
  return own.map((g) => g.label).join(', ');
}

/** The plan's settings: workouts a week, gear and level. The focus comes from the goal and is shown, not picked. */
export function TrainingSetup({
  initial,
  focus,
  saving,
  error,
  onSave,
  onCancel,
  onChangeGoal,
}: {
  initial: PlanChoice | null;
  focus: TrainingFocus;
  saving: boolean;
  error: string | null;
  onSave: (choice: PlanChoice) => void;
  onCancel?: () => void;
  onChangeGoal: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [days, setDays] = useState(initial?.days ?? 3);
  const [gear, setGear] = useState<Gear[]>(initial?.gear.filter((g) => g !== 'chair') ?? []);
  const [level, setLevel] = useState<Level>(initial?.level ?? 'beginner');
  const fullGym = FULL_GYM.every((g) => gear.includes(g));
  const toggle = (g: Gear) => setGear((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]));
  const changed =
    !initial ||
    days !== initial.days ||
    level !== initial.level ||
    gear.length !== initial.gear.filter((g) => g !== 'chair').length ||
    gear.some((g) => !initial.gear.includes(g));

  return (
    <Card>
      <Text style={s.title}>{initial ? 'Edit your plan' : 'Build your week'}</Text>
      <View style={s.focusRow}>
        <Ionicons name="flag-outline" size={18} color={colors.primary} style={{ marginTop: 1 }} />
        <Text style={s.focusText}>
          <Text style={s.strong}>{FOCUS_INFO[focus].goal}:</Text> {FOCUS_INFO[focus].mix}.{' '}
          <Text style={s.link} onPress={onChangeGoal} accessibilityRole="link">
            Change goal
          </Text>
        </Text>
      </View>

      <Text style={s.label}>Workouts a week</Text>
      <View style={s.row} accessibilityRole="radiogroup">
        {DAYS.map((d) => (
          <Pill key={d} label={String(d)} active={days === d} onPress={() => setDays(d)} />
        ))}
      </View>
      <Text style={s.hint}>Full-body workouts. Take a rest day between them when you can.</Text>

      <Text style={s.label}>What you have</Text>
      <Text style={[s.hint, { marginTop: 0, marginBottom: space.sm }]}>
        A sturdy chair is all you need to start. Add what you can use:
      </Text>
      <View style={s.row}>
        {GEAR_OPTIONS.map((g) => (
          <Chip key={g.key} label={g.label} on={gear.includes(g.key)} onPress={() => toggle(g.key)} />
        ))}
        <Chip label="Full gym" icon="business-outline" on={fullGym} onPress={() => setGear(fullGym ? [] : FULL_GYM)} />
      </View>
      {!gear.some((g) => PULL_GEAR.includes(g)) ? (
        <Text style={s.hint}>
          Without dumbbells, a pull-up bar or cables, back work is floor raises only. A pull-up bar or a pair of dumbbells
          makes a big difference.
        </Text>
      ) : null}

      <Text style={s.label}>Your level</Text>
      <View accessibilityRole="radiogroup">
        {LEVELS.map((l) => {
          const active = l === level;
          return (
            <Pressable
              key={l}
              onPress={() => setLevel(l)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, checked: active }}
              style={[s.level, { borderColor: active ? colors.primary : colors.border }]}
            >
              <Ionicons
                name={active ? 'radio-button-on' : 'radio-button-off'}
                size={22}
                color={active ? colors.primary : colors.muted}
              />
              <View style={{ flex: 1 }}>
                <Text style={s.levelTitle}>{LEVEL_INFO[l].label}</Text>
                <Text style={s.levelHint}>{LEVEL_INFO[l].hint}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {error ? <ErrorNote message={error} style={{ marginTop: space.md }} /> : null}
      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          title={initial ? 'Save changes' : 'Build my plan'}
          onPress={() => onSave({ days, gear, level })}
          loading={saving}
          disabled={!changed}
        />
        {onCancel ? <Button title="Cancel" variant="secondary" onPress={onCancel} /> : null}
      </View>
    </Card>
  );
}

/** A multi-select chip (Pill is single-choice). */
function Chip({
  label,
  on,
  onPress,
  icon,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  icon?: 'business-outline';
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      aria-checked={on}
      style={[s.chip, { backgroundColor: on ? colors.primaryDark : colors.card, borderColor: on ? colors.primaryDark : colors.border }]}
    >
      <Ionicons name={on ? 'checkmark' : (icon ?? 'add')} size={16} color={on ? colors.white : colors.muted} />
      <Text style={{ color: on ? colors.white : colors.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  focusRow: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  focusText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  strong: { fontWeight: '700' },
  link: { color: colors.primary, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '700', letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase', marginTop: space.lg, marginBottom: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  hint: { fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: space.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 12,
    paddingRight: 16,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    marginRight: 8,
    marginBottom: 8,
  },
  level: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    marginBottom: space.sm,
  },
  levelTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  levelHint: { fontSize: 13, color: colors.muted, marginTop: 1 },
}));
