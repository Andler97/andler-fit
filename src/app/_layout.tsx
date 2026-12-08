import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { DarkTheme, Stack, ThemeProvider, useRouter, useSegments, type Theme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/providers/auth';
import { colors } from '@/lib/theme';
// Registers the foreground notification handler at startup.
import '@/lib/notifications';

// Navigation chrome (tab bar, screen and modal backgrounds) from the theme tokens, so nothing flashes white.
const navTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primary,
    background: colors.bg,
    card: colors.bg,
    text: colors.text,
    border: colors.border,
    notification: colors.primary,
  },
};

function InitialLayout() {
  const { session, profile, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const group = segments[0];
    const inAuth = group === '(auth)';
    const inOnboarding = group === '(onboarding)';
    if (!session) {
      if (!inAuth) router.replace('/(auth)/sign-in');
    } else if (!profile?.onboarded_at) {
      if (!inOnboarding) router.replace('/(onboarding)/goal');
    } else if (inAuth || inOnboarding) {
      router.replace('/(tabs)');
    }
  }, [session, profile, loading, segments, router]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="add-food" options={{ presentation: 'modal' }} />
      <Stack.Screen name="scan" options={{ presentation: 'modal' }} />
      <Stack.Screen name="food/[id]" options={{ presentation: 'modal' }} />
      <Stack.Screen name="edit-goal" options={{ presentation: 'modal' }} />
      <Stack.Screen name="meal-quiz" options={{ presentation: 'modal' }} />
      <Stack.Screen name="shopping-list" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

export default function RootLayout() {
  // Gesture handler (swipe-to-delete in the diary) needs its root view above every gesture.
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <ThemeProvider value={navTheme}>
          <StatusBar style="light" />
          <AuthProvider>
            <InitialLayout />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
