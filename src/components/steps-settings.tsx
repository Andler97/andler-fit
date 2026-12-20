import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { Card, Toggle } from '@/components/kit';
import { useSteps } from '@/components/steps-card';
import { space } from '@/lib/theme';
import { useAuth } from '@/providers/auth';
import { makeStyles } from '@/providers/theme';

/**
 * Profile → Steps (iPhone only): show or hide the step count on Today, which is also how steps come back after
 * "Not now" or "Hide" there. Switching it on asks iOS for motion access if it never has; when access is off, the
 * card says so and opens Settings. The choice is kept on this phone.
 */
export function StepsSettings() {
  const s = useStyles();
  const { session } = useAuth();
  const steps = useSteps(session?.user.id, { live: false });
  const [busy, setBusy] = useState(false);
  if (!steps.available) return null;
  const on = !steps.hidden;

  const toggle = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await steps.setHidden(!next);
      if (next && steps.access === 'ask') await steps.ask();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ marginBottom: space.md }}>
      <Text style={s.label}>Steps</Text>
      <View style={s.row}>
        <Text style={[s.body, { flex: 1, marginRight: space.sm }]}>
          Your iPhone’s step count on Today, with a daily goal.
        </Text>
        <Toggle value={on} onValueChange={toggle} label="Steps on Today" disabled={busy} />
      </View>
      {on && steps.access === 'blocked' ? (
        <View style={s.blocked}>
          <Text style={[s.note, s.noteError, { flex: 1 }]}>Motion & Fitness is off for this app.</Text>
          <Pressable
            onPress={() => Linking.openSettings().catch(() => undefined)}
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => pressed && { opacity: 0.6 }}
          >
            <Text style={s.link}>Open Settings</Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={s.fine}>Counted by your iPhone while you carry it. Steps stay on this phone.</Text>
    </Card>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  label: { fontSize: 13, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  body: { fontSize: 15, lineHeight: 21, color: colors.text },
  blocked: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  note: { fontSize: 13, lineHeight: 18, color: colors.muted },
  noteError: { color: colors.danger },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
  fine: { fontSize: 12, lineHeight: 16, color: colors.muted, marginTop: space.sm },
}));
