import type { ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons, type IconName } from '@/components/kit';
import { colors } from '@/lib/theme';

// Filled glyph on the focused tab, outline elsewhere; color and size come from the navigator's tints. The color goes
// through `style` because the navigator types it as RN's ColorValue, which Ionicons' `color` prop doesn't accept.
const tabIcon =
  (filled: IconName, outline: IconName) =>
  ({ focused, color, size }: { focused: boolean; color: ColorValue; size: number }) => (
    <Ionicons name={focused ? filled : outline} size={size} style={{ color }} />
  );

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: tabIcon('today', 'today-outline') }} />
      <Tabs.Screen
        name="meal-plans"
        options={{ title: 'Meal plans', tabBarIcon: tabIcon('restaurant', 'restaurant-outline') }}
      />
      <Tabs.Screen name="fasting" options={{ title: 'Fasting', tabBarIcon: tabIcon('timer', 'timer-outline') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: tabIcon('person', 'person-outline') }} />
    </Tabs>
  );
}
