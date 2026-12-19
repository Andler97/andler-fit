import type { ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons, type IconName } from '@/components/kit';
import { useTheme } from '@/providers/theme';

/** Filled when the tab is selected, outline otherwise. */
const ICONS = {
  index: ['today', 'today-outline'],
  training: ['barbell', 'barbell-outline'],
  'meal-plans': ['nutrition', 'nutrition-outline'],
  fasting: ['speedometer', 'speedometer-outline'],
  profile: ['person', 'person-outline'],
} satisfies Record<string, [IconName, IconName]>;

function tabIcon(tab: keyof typeof ICONS) {
  return ({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) => (
    <Ionicons name={ICONS[tab][focused ? 0 : 1]} size={size} color={typeof color === 'string' ? color : undefined} />
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: tabIcon('index') }} />
      <Tabs.Screen name="training" options={{ title: 'Training', tabBarIcon: tabIcon('training') }} />
      <Tabs.Screen name="meal-plans" options={{ title: 'Meal plans', tabBarIcon: tabIcon('meal-plans') }} />
      <Tabs.Screen name="fasting" options={{ title: 'Fasting', tabBarIcon: tabIcon('fasting') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: tabIcon('profile') }} />
    </Tabs>
  );
}
