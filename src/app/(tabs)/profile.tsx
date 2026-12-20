import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Card, ErrorNote, Screen, Sheet } from '@/components/kit';
import { StepsSettings } from '@/components/steps-settings';
import { TipsCard } from '@/components/tips-card';
import { deleteMyAccount, exportMyData } from '@/lib/account';
import { errorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import type { Goal } from '@/types/db';
import { space } from '@/lib/theme';
import { makeStyles } from '@/providers/theme';

export default function Profile() {
  const s = useStyles();
  const { session, profile, signOut } = useAuth();
  const router = useRouter();
  const [goal, setGoal] = useState<Goal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const uid = session?.user.id;
  const load = useCallback(async () => {
    if (!uid) return;
    const { data, error } = await supabase.from('goals').select('*').eq('user_id', uid).eq('is_active', true).maybeSingle();
    if (error) {
      setError(errorMessage(error, 'Could not load your goal.'));
      return;
    }
    setError(null);
    setGoal((data as Goal) ?? null);
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const download = async () => {
    if (!session || exporting) return;
    setExporting(true);
    setExportNote(null);
    try {
      const n = await exportMyData(session);
      setExportNote({ ok: true, text: `Exported ${n.toLocaleString('en-US')} records as JSON.` });
    } catch (e) {
      setExportNote({ ok: false, text: errorMessage(e, 'Could not export your data.') });
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteMyAccount(); // signs out: the gate takes over and this screen unmounts
    } catch (e) {
      setDeleting(false);
      setDeleteError(errorMessage(e, 'Your account could not be deleted. Please try again.'));
    }
  };

  const goalLabel =
    goal?.goal_type === 'lose_weight'
      ? 'Lose weight'
      : goal?.goal_type === 'gain_muscle'
        ? 'Gain muscle'
        : goal?.goal_type === 'recomp'
          ? 'Recomp'
          : '—';

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingVertical: space.lg }}>
        <Text style={s.h1}>Profile</Text>
        <Card style={{ marginBottom: space.md }}>
          <Text style={s.label}>Signed in as</Text>
          <Text style={s.value}>{session?.user.email ?? profile?.display_name ?? 'You'}</Text>
        </Card>
        <Card style={{ marginBottom: space.md }}>
          <Text style={s.label}>Goal</Text>
          {error ? <ErrorNote message={error} onRetry={load} style={{ marginTop: space.sm }} /> : null}
          <Text style={s.value}>{goalLabel}</Text>
          {goal?.daily_calorie_target ? (
            <Text style={s.sub}>
              {goal.daily_calorie_target} kcal · P {goal.protein_g} / C {goal.carbs_g} / F {goal.fat_g} g
            </Text>
          ) : null}
          <View style={{ height: space.md }} />
          <Button title="Edit goal" variant="secondary" onPress={() => router.push('/edit-goal')} />
          <View style={{ height: space.sm }} />
          <Button title="Weight log" variant="secondary" onPress={() => router.push('/weight')} />
        </Card>
        <StepsSettings />
        <TipsCard />
        <Card style={{ marginBottom: space.md }}>
          <Text style={s.label}>Your data</Text>
          <Text style={s.body}>
            Download a copy of everything you’ve logged here, or delete your account and all of it.
          </Text>
          <Button title="Download your data" variant="secondary" loading={exporting} onPress={download} />
          {exportNote ? (
            <Text style={[s.note, !exportNote.ok && s.noteError]} accessibilityLiveRegion="polite">
              {exportNote.text}
            </Text>
          ) : null}
          <Pressable
            onPress={() => {
              setDeleteError(null);
              setDeleteOpen(true);
            }}
            accessibilityRole="button"
            style={({ pressed }) => [s.deleteLink, pressed && { opacity: 0.6 }]}
          >
            <Text style={s.deleteText}>Delete account</Text>
          </Pressable>
        </Card>
        {__DEV__ ? (
          <View style={{ marginBottom: space.md }}>
            <Button title="Design preview (dev)" variant="secondary" onPress={() => router.push('/design-preview')} />
          </View>
        ) : null}
        <Button title="Sign out" variant="danger" onPress={signOut} />
      </ScrollView>
      <Sheet visible={deleteOpen} title="Delete your account?" onClose={() => !deleting && setDeleteOpen(false)}>
        <Text style={s.sheetText}>
          This deletes your account and everything in it: profile, goals, weigh-ins, food diary, favorites, fasting
          settings, meal plans and workouts. It can’t be undone.
        </Text>
        <Text style={s.sheetText}>
          Want a copy? Download your data first. Signing in again later starts a new, empty account.
        </Text>
        {deleteError ? <Text style={[s.note, s.noteError, { marginTop: 0, marginBottom: space.sm }]}>{deleteError}</Text> : null}
        <Button title="Delete my account" variant="danger" loading={deleting} onPress={deleteAccount} />
        <View style={{ height: space.sm }} />
        <Button title="Keep my account" variant="secondary" disabled={deleting} onPress={() => setDeleteOpen(false)} />
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  h1: { fontSize: 28, fontWeight: '800', color: colors.text, marginBottom: space.md },
  label: { fontSize: 13, color: colors.muted },
  value: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 4 },
  sub: { fontSize: 14, color: colors.muted, marginTop: 6 },
  body: { fontSize: 15, lineHeight: 21, color: colors.text, marginTop: 4, marginBottom: space.md },
  note: { fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: space.sm },
  noteError: { color: colors.danger },
  deleteLink: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: space.md, marginTop: space.sm },
  deleteText: { fontSize: 15, fontWeight: '700', color: colors.danger },
  sheetText: { fontSize: 15, lineHeight: 22, color: colors.text, marginBottom: space.md },
}));
