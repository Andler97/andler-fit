import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, IconButton, Pill, ProgressBar, Ring, SectionTitle, Toggle } from '@/components/kit';
import { Coach } from '@/components/coach';
import { Mascot, type Pose } from '@/components/mascot';
import { Speedometer } from '@/components/speedometer';
import { StepsAskCard, StepsCountCard, StepsFailedCard, StepsOffCard } from '@/components/steps-card';
import { StepsSheet } from '@/components/steps-sheet';
import { todayLocalISO } from '@/lib/dates';
import { STEP_GOAL, stepWeek } from '@/lib/steps-core';
import { space, type Palette } from '@/lib/theme';
import { makeStyles, useTheme, useThemePreview } from '@/providers/theme';
import { SafeAreaView } from 'react-native-safe-area-context';

/**
 * Dev-only showcase of the two themes (owner, 2026-12-18): palettes, the trackers with their sparks/bubbles,
 * the fasting dial and the kit. Linked from Profile in development builds; the root gate lets it open signed
 * out in development so it can be checked on web.
 */
export default function DesignPreview() {
  const theme = useTheme();
  const s = useStyles();
  const previewSex = useThemePreview();
  useEffect(() => () => previewSex(undefined), [previewSex]);
  const [seed, setSeed] = useState(0);
  const [on, setOn] = useState(true);
  const [pose, setPose] = useState<Pose>('idle');
  // Steps: a sample week (the phone's sensor isn't on web); "Walk" adds to today, as live updates do.
  const today = todayLocalISO();
  const [walked, setWalked] = useState(0);
  const [stepGoal, setStepGoal] = useState<number>(STEP_GOAL.fallback);
  const [stepsOpen, setStepsOpen] = useState(false);
  const stepCounts = Object.fromEntries(
    stepWeek(today).map((d, i) => [d, [6400, 11200, 8900, 0, 10050, 7600, 4200 + walked][i]]),
  );
  const yesterday = stepWeek(today)[5];
  // Values that jump on every "Move" so the trackers swing and throw particles.
  const at = (k: number) => (Math.sin(seed * 2.3 + k * 1.7) + 1) / 2;
  const hours = 16 * (seed === 0 ? 0.62 : at(5));

  return (
    <SafeAreaView style={s.root} edges={['top', 'left', 'right']}>
      <View style={s.header}>
        <Text style={s.h1}>Design preview</Text>
        <IconButton icon="close" variant="plain" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl }}>
        <View style={s.row}>
          <Pill label="Male" active={theme.name === 'male'} onPress={() => previewSex('male')} />
          <Pill label="Female" active={theme.name === 'female'} onPress={() => previewSex('female')} />
        </View>

        <SectionTitle>Mascots</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
            <Mascot kind="biker" size={150} pose={pose} onPress={() => {}} />
            <Mascot kind="bikeress" size={150} pose={pose} onPress={() => {}} />
          </View>
          <View style={[s.row, { justifyContent: 'center' }]}>
            {(['idle', 'wave', 'cheer', 'point'] as const).map((p) => (
              <Pill key={p} label={p[0].toUpperCase() + p.slice(1)} active={pose === p} onPress={() => setPose(p)} />
            ))}
          </View>
        </Card>
        <Coach
          style={{ marginTop: space.md }}
          pose={pose}
          text="Right on target. That's a clean ride. Tap me for another tip."
        />

        <SectionTitle>Trackers</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ring size={132} stroke={11} progress={seed === 0 ? 0.68 : at(1)}>
              <Text style={s.big}>{Math.round(2150 * (seed === 0 ? 0.68 : at(1)))}</Text>
              <Text style={s.muted}>kcal</Text>
            </Ring>
            <View style={{ flex: 1, marginLeft: space.md, gap: space.md }}>
              {(['carbs', 'protein', 'fat'] as const).map((k, i) => (
                <View key={k}>
                  <Text style={s.label}>{k[0].toUpperCase() + k.slice(1)}</Text>
                  <ProgressBar progress={seed === 0 ? [0.45, 0.8, 0.3][i] : at(i + 2)} color={theme.colors[k]} />
                </View>
              ))}
            </View>
          </View>
          <View style={{ height: space.md }} />
          <Button title="Move" onPress={() => setSeed((n) => n + 1)} />
        </Card>

        <SectionTitle>Steps</SectionTitle>
        <StepsCountCard
          steps={stepCounts[today]}
          goal={stepGoal}
          day={today}
          today={today}
          counts={stepCounts}
          onOpen={() => setStepsOpen(true)}
        />
        <StepsCountCard
          steps={stepCounts[stepWeek(today)[1]]}
          goal={stepGoal}
          day={stepWeek(today)[1]}
          today={today}
          counts={stepCounts}
          onOpen={() => setStepsOpen(true)}
        />
        <StepsCountCard
          steps={stepCounts[yesterday]}
          goal={stepGoal}
          day={yesterday}
          today={today}
          counts={stepCounts}
          onOpen={() => setStepsOpen(true)}
        />
        <StepsCountCard steps={null} goal={stepGoal} day={today} today={today} counts={null} onOpen={() => {}} />
        <StepsAskCard onAsk={() => new Promise((r) => setTimeout(r, 1200))} onHide={() => {}} />
        <StepsOffCard onHide={() => {}} />
        <StepsFailedCard />
        <View style={[s.row, { gap: space.sm }]}>
          <View style={{ flex: 1 }}>
            <Button title="Walk" variant="secondary" onPress={() => setWalked((n) => n + 700)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Week sheet" variant="secondary" onPress={() => setStepsOpen(true)} />
          </View>
        </View>
        <StepsSheet
          visible={stepsOpen}
          onClose={() => setStepsOpen(false)}
          counts={stepCounts}
          today={today}
          day={today}
          goal={stepGoal}
          onGoal={(g) => setStepGoal(Math.min(STEP_GOAL.max, Math.max(STEP_GOAL.min, g)))}
        />

        <SectionTitle>Fasting dial</SectionTitle>
        <Card>
          <Speedometer
            size={280}
            progress={hours / 16}
            max={16}
            zoneFrom={12}
            accessibilityLabel="Fasting progress"
            accessibilityText={`${hours.toFixed(1)} h of 16 h`}
          >
            <Text style={s.caption}>Fasting</Text>
            <Text style={s.value}>
              {Math.floor(hours)}:{String(Math.floor((hours % 1) * 60)).padStart(2, '0')}
            </Text>
            <Text style={s.muted}>{(16 - hours).toFixed(1)} h to go</Text>
          </Speedometer>
        </Card>

        <SectionTitle>Kit</SectionTitle>
        <Card style={{ gap: space.sm }}>
          <Button title="Primary" onPress={() => {}} />
          <Button title="Secondary" variant="secondary" onPress={() => {}} />
          <View style={[s.row, { alignItems: 'center', justifyContent: 'space-between' }]}>
            <Text style={s.label}>Toggle</Text>
            <Toggle value={on} onValueChange={setOn} label="Example toggle" />
            <IconButton icon="add" variant="filled" label="Add" onPress={() => {}} />
          </View>
        </Card>

        <SectionTitle>Palette</SectionTitle>
        <View style={s.swatches}>
          {(Object.keys(theme.colors) as (keyof Palette)[]).map((k) => (
            <View key={k} style={s.swatch}>
              <View style={[s.chip, { backgroundColor: theme.colors[k] }]} />
              <Text style={s.swatchName}>{k}</Text>
              <Text style={s.swatchHex}>{theme.colors[k]}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingTop: space.md },
  h1: { fontSize: 28, fontWeight: '800', color: colors.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.sm },
  big: { fontSize: 26, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6 },
  muted: { fontSize: 13, color: colors.muted },
  caption: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4, color: colors.muted, textTransform: 'uppercase' },
  value: { fontSize: 40, lineHeight: 46, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  swatch: { width: '30%', marginBottom: space.sm },
  chip: { height: 36, borderRadius: 10, borderWidth: 1, borderColor: colors.border },
  swatchName: { fontSize: 12, fontWeight: '700', color: colors.text, marginTop: 4 },
  swatchHex: { fontSize: 11, color: colors.muted },
}));
