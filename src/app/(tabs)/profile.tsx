import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Card, ErrorNote, Screen } from '@/components/kit';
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
        {__DEV__ ? (
          <View style={{ marginBottom: space.md }}>
            <Button title="Design preview (dev)" variant="secondary" onPress={() => router.push('/design-preview')} />
          </View>
        ) : null}
        <Button title="Sign out" variant="danger" onPress={signOut} />
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  h1: { fontSize: 28, fontWeight: '800', color: colors.text, marginBottom: space.md },
  label: { fontSize: 13, color: colors.muted },
  value: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 4 },
  sub: { fontSize: 14, color: colors.muted, marginTop: 6 },
}));
