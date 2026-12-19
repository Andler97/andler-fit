import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import {
  Button,
  Card,
  ErrorNote,
  IconButton,
  Ionicons,
  Pill,
  Screen,
  TimePickerSheet,
  Toggle,
  type IconName,
} from '@/components/kit';
import { errorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { CoachLines } from '@/components/coach';
import { Speedometer } from '@/components/speedometer';
import { fastingLines } from '@/lib/coach';
import {
  KETOSIS_AFTER_MINUTES,
  fastingNow,
  fastingTimes,
  fmtClock,
  fmtDuration,
  fmtHM,
  parseHHMM,
  type FastingPhase,
} from '@/lib/fasting';
import { scheduleFastingNotifications, type ScheduleResult } from '@/lib/notifications';
import type { FastingProtocol, FastingSettings } from '@/types/db';
import { space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

const SAVED_MESSAGE: Record<ScheduleResult, string> = {
  scheduled: 'Fasting reminders scheduled.',
  disabled: 'Fasting reminders turned off.',
  denied: 'Settings saved, but notifications are blocked. Allow them for andler-fit in system settings to get reminders.',
  unsupported: 'Settings saved. Reminders only work in the mobile app.',
};

const PROTOCOLS: { key: FastingProtocol; label: string; minutes: number | null }[] = [
  { key: '16_8', label: '16:8', minutes: 8 * 60 },
  { key: '18_6', label: '18:6', minutes: 6 * 60 },
  { key: '20_4', label: '20:4', minutes: 4 * 60 },
  { key: 'omad', label: 'OMAD', minutes: 60 },
  { key: 'custom', label: 'Custom', minutes: null },
];

/**
 * Custom eating windows, in whole hours: 1 h (23:1, like OMAD) to 12 h (12:12, where intermittent fasting starts).
 * The database allows 30 min to 23 h; these bounds are the app's.
 */
const CUSTOM_MIN_MINUTES = 60;
const CUSTOM_MAX_MINUTES = 12 * 60;
const toCustom = (minutes: number) =>
  Math.min(CUSTOM_MAX_MINUTES, Math.max(CUSTOM_MIN_MINUTES, Math.round(minutes / 60) * 60));
/** "14:10": fasting hours to eating hours. */
const ratio = (eatingMinutes: number) => `${(24 * 60 - eatingMinutes) / 60}:${eatingMinutes / 60}`;

/** The form's fields, to tell whether anything changed since the last load or save. */
type FormState = Pick<
  FastingSettings,
  'enabled' | 'protocol' | 'eating_window_minutes' | 'notify_start' | 'notify_end'
> & { start: string };
const sameForm = (a: FormState, b: FormState) =>
  (Object.keys(a) as (keyof FormState)[]).every((k) => a[k] === b[k]);

export default function Fasting() {
  const { colors } = useTheme();
  const s = useStyles();
  const { session } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [protocol, setProtocol] = useState<FastingProtocol>('16_8');
  const [windowMinutes, setWindowMinutes] = useState(8 * 60);
  const [start, setStart] = useState('12:00');
  const [notifyStart, setNotifyStart] = useState(true);
  const [notifyEnd, setNotifyEnd] = useState(true);
  const [saving, setSaving] = useState(false);
  const [timeSheet, setTimeSheet] = useState(false);
  // What's saved (null: nothing yet), so Save says "Saved" until something changes. Reminders follow Save only.
  const [saved, setSaved] = useState<FormState | null>(null);
  // The form shows once the saved settings are in, so nothing toggled before the load returns gets overwritten.
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const now = useNow(30_000);
  const startTime = parseHHMM(start);
  const at = startTime ? fastingNow(startTime, windowMinutes, now) : null;

  // Keyed on the user id, not the session object: a token refresh replaces the session and would reload the
  // saved settings over unsaved edits.
  const uid = session?.user.id;
  const load = useCallback(async () => {
    if (!uid) return;
    setStatus('loading');
    try {
      const { data, error } = await supabase.from('fasting_settings').select('*').eq('user_id', uid).maybeSingle();
      if (error) throw error;
      if (data) {
        const d = data as FastingSettings;
        setEnabled(d.enabled);
        setProtocol(d.protocol);
        setWindowMinutes(d.eating_window_minutes);
        setStart(d.eating_window_start.slice(0, 5));
        setNotifyStart(d.notify_start);
        setNotifyEnd(d.notify_end);
        setSaved({
          enabled: d.enabled,
          protocol: d.protocol,
          eating_window_minutes: d.eating_window_minutes,
          start: d.eating_window_start.slice(0, 5),
          notify_start: d.notify_start,
          notify_end: d.notify_end,
        });
      }
      setStatus('ready');
    } catch (e) {
      setLoadError(errorMessage(e, 'Could not load your fasting settings.'));
      setStatus('error');
    }
  }, [uid]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!uid) return;
    const startTime = parseHHMM(start);
    if (!startTime) {
      Alert.alert('Check the time', 'Pick when your eating window starts.');
      return;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    const row: FastingSettings = {
      user_id: uid,
      enabled,
      protocol,
      eating_window_start: `${pad(startTime.hour)}:${pad(startTime.minute)}:00`,
      eating_window_minutes: windowMinutes,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      notify_start: notifyStart,
      notify_end: notifyEnd,
    };
    try {
      setSaving(true);
      const { error } = await supabase.from('fasting_settings').upsert(row);
      if (error) throw error;
      setSaved({ ...form, start: fmtClock(startTime) });
      const result = await scheduleFastingNotifications(row);
      Alert.alert('Saved', SAVED_MESSAGE[result]);
    } catch (e) {
      Alert.alert('Could not save', errorMessage(e, 'Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const form: FormState = {
    enabled,
    protocol,
    eating_window_minutes: windowMinutes,
    start,
    notify_start: notifyStart,
    notify_end: notifyEnd,
  };
  const dirty = !saved || !sameForm(form, saved);

  const pickProtocol = (key: FastingProtocol, minutes: number | null) => {
    setProtocol(key);
    setWindowMinutes((m) => minutes ?? toCustom(m));
  };

  if (status !== 'ready') {
    return (
      <Screen>
        <View style={{ paddingVertical: space.lg }}>
          <Text style={s.h1}>Intermittent fasting</Text>
          {status === 'error' && loadError ? (
            <ErrorNote message={loadError} onRetry={load} />
          ) : (
            <ActivityIndicator color={colors.primary} style={{ marginTop: space.lg }} />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingVertical: space.lg }}>
        <Text style={s.h1}>Intermittent fasting</Text>
        <CoachLines style={{ marginBottom: space.md }} lines={fastingLines({ enabled, validStart: !!startTime, at })} />
        <Card style={{ marginBottom: space.md }}>
          <View style={s.rowBetween}>
            <Text style={s.label}>Enabled</Text>
            <Toggle value={enabled} onValueChange={setEnabled} label="Fasting enabled" />
          </View>
        </Card>

        {enabled && at ? <FastingGauge at={at} /> : null}

        <Text style={s.label}>Protocol</Text>
        <View style={s.row}>
          {PROTOCOLS.map((p) => (
            <Pill
              key={p.key}
              label={p.key === 'custom' && protocol === 'custom' ? `Custom ${ratio(windowMinutes)}` : p.label}
              active={protocol === p.key}
              onPress={() => pickProtocol(p.key, p.minutes)}
            />
          ))}
        </View>

        <Card>
          <Pressable
            onPress={() => setTimeSheet(true)}
            accessibilityRole="button"
            accessibilityLabel={`Eating window starts at ${start}`}
            accessibilityHint="Opens a time picker"
            style={({ pressed }) => [s.rowBetween, pressed && { opacity: 0.6 }]}
          >
            <Text style={s.label}>Eating window starts</Text>
            <View style={s.valueChip}>
              <Text style={s.value}>{start}</Text>
              <Ionicons name="chevron-down" size={16} color={colors.muted} />
            </View>
          </Pressable>
          {protocol === 'custom' ? (
            <View style={[s.rowBetween, s.divided]}>
              <View style={{ flex: 1, marginRight: space.sm }}>
                <Text style={s.label}>Eating window</Text>
                <Text style={[s.muted, { marginTop: 2 }]}>Fast {fmtDuration(24 * 60 - windowMinutes)}</Text>
              </View>
              <View style={s.stepper}>
                <IconButton
                  icon="remove"
                  variant="light"
                  size={40}
                  label="Eat one hour less"
                  onPress={() => setWindowMinutes((m) => toCustom(m - 60))}
                  disabled={windowMinutes <= CUSTOM_MIN_MINUTES}
                />
                <Text style={s.stepValue} accessibilityLiveRegion="polite">
                  {fmtDuration(windowMinutes)}
                </Text>
                <IconButton
                  icon="add"
                  variant="light"
                  size={40}
                  label="Eat one hour more"
                  onPress={() => setWindowMinutes((m) => toCustom(m + 60))}
                  disabled={windowMinutes >= CUSTOM_MAX_MINUTES}
                />
              </View>
            </View>
          ) : null}
        </Card>

        {enabled ? <Timeline start={start} windowMinutes={windowMinutes} /> : null}

        <Card style={{ marginTop: space.md }}>
          <View style={s.rowBetween}>
            <Text style={s.label}>Notify when window opens</Text>
            <Toggle value={notifyStart} onValueChange={setNotifyStart} label="Notify when window opens" />
          </View>
          <View style={[s.rowBetween, { marginTop: space.sm }]}>
            <View style={{ flex: 1, marginRight: space.sm }}>
              <Text style={s.label}>Notify when fasting starts</Text>
              <Text style={[s.muted, { marginTop: 2 }]}>Plus a fat-burning check-in at 12 h</Text>
            </View>
            <Toggle value={notifyEnd} onValueChange={setNotifyEnd} label="Notify when fasting starts" />
          </View>
        </Card>

        <View style={{ height: space.lg }} />
        <Button title={dirty ? 'Save' : 'Saved'} loading={saving} disabled={!dirty} onPress={save} />
        {dirty && saved ? <Text style={[s.muted, s.unsaved]}>Unsaved changes: reminders follow what you save.</Text> : null}
      </ScrollView>
      <TimePickerSheet
        visible={timeSheet}
        title="Eating window starts"
        hour={startTime?.hour ?? 12}
        minute={startTime?.minute ?? 0}
        onChange={(hour, minute) => setStart(fmtClock({ hour, minute }))}
        onClose={() => setTimeSheet(false)}
      />
    </Screen>
  );
}

/** The current time, refreshed every `ms`. */
function useNow(ms: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/**
 * Where today's fast stands, as a speedometer (board: "Fasting shown in a speedometer fashion"): hours into the
 * fast on a dial as long as the fast, with the fat-burning zone shaded. Live from the settings on screen, like
 * the timeline, so switching protocol swings the needle.
 */
function FastingGauge({ at }: { at: FastingPhase }) {
  const s = useStyles();
  const [width, setWidth] = useState(0);
  const fasting = at.phase === 'fasting';
  const maxHours = at.fastingMinutes / 60;
  const zoneFrom = at.fastingMinutes > KETOSIS_AFTER_MINUTES ? KETOSIS_AFTER_MINUTES / 60 : null;
  const size = Math.min(300, Math.floor(width));
  const left = Math.ceil(at.remainingMinutes);
  return (
    <Card style={{ marginBottom: space.md }}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {size > 0 ? (
          <Speedometer
            size={size}
            progress={fasting && at.fastingMinutes > 0 ? at.elapsedMinutes / at.fastingMinutes : 0}
            max={maxHours}
            zoneFrom={zoneFrom}
            accessibilityLabel={fasting ? 'Fasting progress' : 'Eating window'}
            accessibilityText={
              fasting
                ? `${fmtDuration(Math.floor(at.elapsedMinutes))} of ${fmtDuration(at.fastingMinutes)}, ${fmtDuration(left)} to go`
                : `Eating window open, ${fmtDuration(left)} left, fast starts at ${fmtClock(at.endsAt)}`
            }
          >
            <Text style={s.gaugeCaption}>{fasting ? 'Fasting' : 'Eating window'}</Text>
            <Text style={s.gaugeValue}>{fasting ? fmtHM(at.elapsedMinutes) : fmtHM(left)}</Text>
            <Text style={s.gaugeSub}>{fasting ? `${fmtDuration(left)} to go` : `left · fast starts at ${fmtClock(at.endsAt)}`}</Text>
          </Speedometer>
        ) : null}
      </View>
      {zoneFrom != null ? (
        <Text style={[s.muted, { textAlign: 'center' }]}>Shaded: the fat-burning zone, from about {zoneFrom} h</Text>
      ) : null}
    </Card>
  );
}

/** The daily cycle for the settings on screen (unsaved edits included): eat, fast, and the ~12 h checkpoint. */
function Timeline({ start, windowMinutes }: { start: string; windowMinutes: number }) {
  const { colors } = useTheme();
  const s = useStyles();
  const startTime = parseHHMM(start);
  if (!startTime) {
    return (
      <Card style={{ marginTop: space.md }}>
        <Text style={s.muted}>Enter the start as HH:MM to see your daily windows.</Text>
      </Card>
    );
  }
  const t = fastingTimes(startTime, windowMinutes);
  const steps: { icon: IconName; color: string; title: string; sub: string; time: string; label: string }[] = [
    {
      icon: 'restaurant',
      color: colors.primary,
      title: 'Eating window',
      sub: fmtDuration(t.eatingMinutes),
      time: `${fmtClock(t.eatingStart)} – ${fmtClock(t.eatingEnd)}`,
      label: `from ${fmtClock(t.eatingStart)} to ${fmtClock(t.eatingEnd)}`,
    },
    {
      icon: 'moon',
      color: colors.muted,
      title: 'Fasting window',
      sub: fmtDuration(t.fastingMinutes),
      time: `${fmtClock(t.eatingEnd)} → ${fmtClock(t.eatingStart)}`,
      label: `from ${fmtClock(t.eatingEnd)} until ${fmtClock(t.eatingStart)} the next day`,
    },
  ];
  if (t.ketosis) {
    steps.push({
      icon: 'flame',
      color: colors.primary,
      title: 'Ketosis checkpoint',
      sub: 'About 12 h into your fast',
      time: fmtClock(t.ketosis),
      label: `at about ${fmtClock(t.ketosis)}`,
    });
  }
  return (
    <Card style={{ marginTop: space.md }}>
      <Text style={[s.label, { marginBottom: space.sm }]}>Your day</Text>
      {steps.map((step, i) => (
        <View key={step.title} style={s.step} accessible accessibilityLabel={`${step.title}, ${step.label}`}>
          <View style={s.rail}>
            <View style={s.dot}>
              <Ionicons name={step.icon} size={16} color={step.color} />
            </View>
            {i < steps.length - 1 ? <View style={s.line} /> : null}
          </View>
          <View style={s.stepBody}>
            <View style={{ flex: 1, marginRight: space.sm }}>
              <Text style={s.label}>{step.title}</Text>
              <Text style={[s.muted, { marginTop: 2 }]}>{step.sub}</Text>
            </View>
            <Text style={s.time}>{step.time}</Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  gaugeCaption: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4, color: colors.muted, textTransform: 'uppercase' },
  gaugeValue: { fontSize: 40, lineHeight: 46, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  gaugeSub: { fontSize: 13, fontWeight: '600', color: colors.muted, textAlign: 'center' },
  h1: { fontSize: 28, fontWeight: '800', color: colors.text, marginBottom: space.md },
  step: { flexDirection: 'row' },
  rail: { width: 32, alignItems: 'center' },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  line: { flex: 1, width: 2, minHeight: 12, backgroundColor: colors.border },
  stepBody: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', marginLeft: space.sm, paddingTop: 6, paddingBottom: space.md },
  time: { fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  row: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, marginBottom: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  divided: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  valueChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.bg },
  value: { fontSize: 17, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  stepValue: { minWidth: 48, textAlign: 'center', fontSize: 17, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  unsaved: { textAlign: 'center', marginTop: space.sm },
}));
