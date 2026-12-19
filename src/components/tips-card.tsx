import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Card, Ionicons, TimePickerSheet, Toggle, type IconName } from '@/components/kit';
import { todayLocalISO } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { radius, space } from '@/lib/theme';
import {
  allowTipNotifications,
  loadTips,
  saveTipSettings,
  syncTipNotifications,
  tipPermission,
  type TipSettings,
  type TipsResult,
} from '@/lib/tips';
import {
  dayNumber,
  fmtTipTime,
  parseTipTime,
  TIP_LABEL,
  tipSlots,
  tipsForDays,
  type Tip,
  type TipCategory,
} from '@/lib/tips-core';
import { useAuth } from '@/providers/auth';
import { makeStyles, useTheme } from '@/providers/theme';

const ICON: Record<TipCategory, IconName> = {
  hydration: 'water',
  sleep: 'moon',
  recovery: 'battery-charging',
  sauna: 'thermometer',
};

const DEFAULT_TIME = '10:00:00';

type Note = { ok: boolean; text: string } | null;

const BLOCKED =
  'Notifications are off for andler-fit. Allow them in your phone’s settings and your tips start the next time you open the app.';

function noteFor(result: TipsResult, settings: TipSettings, now = new Date()): Note {
  if (!settings.enabled) return null; // the switch says it
  if (result === 'scheduled') {
    const next = tipSlots(now, settings.time, 1)[0];
    if (!next) return { ok: true, text: 'Tips are on.' };
    const when = next.day === todayLocalISO(now) ? 'today' : 'tomorrow';
    return { ok: true, text: `Tips are on. The next one arrives ${when} at ${fmtTipTime(parseTipTime(settings.time)!)}.` };
  }
  if (result === 'denied') return { ok: false, text: BLOCKED };
  if (result === 'unsupported') return { ok: true, text: 'Saved. Tips arrive as notifications in the mobile app.' };
  if (result === 'unavailable') {
    return { ok: false, text: 'Saved, but the tips didn’t load. They’re set up the next time you open the app online.' };
  }
  return null;
}

/**
 * Profile → Daily tips (board pillar 7, "Tips push with random advice"): switch the daily tip on or off, pick when
 * it arrives, and read today's tip. Changes apply at once (no Save): the choice is saved on the profile, so it
 * follows the user to a new phone, and this phone's notifications are rebuilt from it.
 */
export function TipsCard() {
  const s = useStyles();
  const { colors } = useTheme();
  const { session, profile, refreshProfile } = useAuth();
  const uid = session?.user.id;

  const saved: TipSettings = { enabled: profile?.tips_enabled === true, time: profile?.tips_time ?? DEFAULT_TIME };
  const savedKey = `${saved.enabled}|${saved.time.slice(0, 5)}`;
  // What was just chosen, shown until the profile catches up (and kept if reloading the profile fails); a profile
  // that changes from elsewhere wins.
  const [override, setOverride] = useState<{ base: string; settings: TipSettings } | null>(null);
  const current = override && override.base === savedKey ? override.settings : saved;
  const time = parseTipTime(current.time) ?? { hour: 10, minute: 0 };

  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [picking, setPicking] = useState<{ hour: number; minute: number } | null>(null);
  const [tips, setTips] = useState<Tip[] | null>(null);

  const enabled = current.enabled;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadTips().then(
        (t) => active && setTips(t),
        () => active && setTips([]),
      );
      // Notifications can be switched off in the phone's settings at any time.
      if (enabled) {
        tipPermission().then((p) => {
          if (active && p === 'blocked') setNote({ ok: false, text: BLOCKED });
        });
      }
      return () => {
        active = false;
      };
    }, [enabled]),
  );

  const apply = async (next: TipSettings) => {
    if (!uid || busy) return;
    setBusy(true);
    setNote(null);
    setOverride({ base: savedKey, settings: next });
    try {
      // Asked only when switching on; a "no" still saves the choice, and the note says how to allow them later.
      if (next.enabled && !current.enabled) await allowTipNotifications().catch(() => false);
      await saveTipSettings(uid, next);
      setNote(noteFor(await syncTipNotifications(uid, next), next));
      refreshProfile().catch(() => undefined);
    } catch (e) {
      setOverride(null);
      setNote({ ok: false, text: errorMessage(e, 'Your tip settings weren’t saved. Please try again.') });
    } finally {
      setBusy(false);
    }
  };

  const closePicker = () => {
    const chosen = picking;
    setPicking(null);
    if (chosen && (chosen.hour !== time.hour || chosen.minute !== time.minute)) {
      apply({ enabled: current.enabled, time: `${fmtTipTime(chosen)}:00` });
    }
  };

  const today = todayLocalISO();
  const tip = uid && tips?.length ? tipsForDays(tips, uid, [dayNumber(today)])[0] : null;
  const shownTime = fmtTipTime(picking ?? time);

  return (
    <Card style={{ marginBottom: space.md }}>
      <Text style={s.label}>Daily tips</Text>
      <View style={s.row}>
        <Text style={[s.body, { flex: 1, marginRight: space.sm }]}>
          One short tip a day on hydration, sleep, recovery or sauna.
        </Text>
        <Toggle
          value={enabled}
          onValueChange={(on) => apply({ enabled: on, time: current.time })}
          label="Daily tips"
          disabled={busy || !uid}
        />
      </View>
      {enabled ? (
        <Pressable
          onPress={() => setPicking(time)}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`Tip time: every day at ${shownTime}. Change`}
          style={({ pressed }) => [s.timeRow, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="time-outline" size={18} color={colors.muted} />
          <Text style={s.timeText}>
            Every day at <Text style={s.timeValue}>{shownTime}</Text>
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>
      ) : null}
      {note ? (
        <Text style={[s.note, !note.ok && s.noteError]} accessibilityLiveRegion="polite">
          {note.text}
        </Text>
      ) : null}
      {tip ? (
        <View
          style={s.tip}
          accessible
          accessibilityLabel={`Today’s tip, ${TIP_LABEL[tip.category]}: ${tip.title}. ${tip.body}`}
        >
          <View style={s.tipHead}>
            <Ionicons name={ICON[tip.category]} size={14} color={colors.primary} />
            <Text style={s.tipKicker}>Today’s tip · {TIP_LABEL[tip.category]}</Text>
          </View>
          <Text style={s.tipTitle}>{tip.title}</Text>
          <Text style={s.tipBody}>{tip.body}</Text>
        </View>
      ) : null}
      <Text style={s.fine}>General wellness tips, not medical advice.</Text>
      <TimePickerSheet
        visible={picking != null}
        title="Daily tip at"
        hour={picking?.hour ?? time.hour}
        minute={picking?.minute ?? time.minute}
        onChange={(hour, minute) => setPicking({ hour, minute })}
        onClose={closePicker}
      />
    </Card>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  label: { fontSize: 13, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  body: { fontSize: 15, lineHeight: 21, color: colors.text },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.md,
    paddingVertical: 12,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  timeText: { flex: 1, fontSize: 15, color: colors.text },
  timeValue: { fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: space.sm },
  noteError: { color: colors.danger },
  tip: { marginTop: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.bg },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tipKicker: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase', color: colors.muted },
  tipTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 6 },
  tipBody: { fontSize: 15, lineHeight: 21, color: colors.text, marginTop: 4 },
  fine: { fontSize: 12, lineHeight: 16, color: colors.muted, marginTop: space.sm },
}));
