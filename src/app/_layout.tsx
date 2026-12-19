import { useEffect } from 'react';
import { ActivityIndicator, AppState, Pressable, Text, View } from 'react-native';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
  useRouter,
  useSegments,
  type Theme,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorNote } from '@/components/kit';
import { AuthProvider, useAuth } from '@/providers/auth';
import { ThemeProvider, useTheme } from '@/providers/theme';
import { themes, type AppTheme, type ThemeName } from '@/lib/theme';
// Importing it registers the foreground notification handler at startup.
import { cancelWorkoutAlert, syncFastingNotifications } from '@/lib/notifications';
import { syncTipNotifications } from '@/lib/tips';

// Navigation chrome (tab bar, screen and modal backgrounds) from the theme tokens, so nothing flashes.
function navTheme(t: AppTheme): Theme {
  const base = t.dark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    dark: t.dark,
    colors: {
      ...base.colors,
      primary: t.colors.primary,
      background: t.colors.bg,
      card: t.colors.bg,
      text: t.colors.text,
      border: t.colors.border,
      notification: t.colors.primary,
    },
  };
}
const NAV_THEMES = Object.fromEntries(
  (Object.keys(themes) as ThemeName[]).map((name) => [name, navTheme(themes[name])]),
) as Record<ThemeName, Theme>;

function InitialLayout() {
  const { session, profile, loading, profileError, retryProfile, signOut } = useAuth();
  const { colors } = useTheme();
  const segments = useSegments();
  const router = useRouter();
  const uid = session?.user.id ?? null;

  // Fasting reminders follow whoever is signed in (and stop on sign-out), and an open workout's rest ping goes with
  // the user who started it.
  useEffect(() => {
    if (loading) return;
    syncFastingNotifications(uid).catch(() => undefined);
    if (!uid) cancelWorkoutAlert();
  }, [uid, loading]);

  // Daily tips too, and the queue is topped up each time the app comes back (it holds a few weeks). A profile that
  // couldn't load says nothing about the choice, so what's queued stays.
  const profileKnown = profile != null;
  const tipsOn = profile?.tips_enabled === true;
  const tipsTime = profile?.tips_time ?? null;
  useEffect(() => {
    if (loading || (uid && !profileKnown)) return;
    const sync = () =>
      syncTipNotifications(uid, uid && tipsTime ? { enabled: tipsOn, time: tipsTime } : null).catch(() => undefined);
    sync();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    return () => sub.remove();
  }, [uid, loading, profileKnown, tipsOn, tipsTime]);

  useEffect(() => {
    if (loading || profileError) return;
    const group = segments[0];
    // The dev-only design preview opens signed out too, so the themes can be checked on web.
    if (__DEV__ && (group as string) === 'design-preview') return;
    const inAuth = group === '(auth)';
    const inOnboarding = group === '(onboarding)';
    // `/` is a placeholder spinner (src/app/index.tsx): every launch starts there and is sent on from here.
    const atRoot = (segments as string[]).length === 0; // runtime [] (typed routes leave it out)
    if (!session) {
      if (!inAuth) router.replace('/(auth)/sign-in');
    } else if (!profile?.onboarded_at) {
      if (!inOnboarding) router.replace('/(onboarding)/goal');
    } else if (inAuth || inOnboarding || atRoot) {
      router.replace('/(tabs)');
    }
  }, [session, profile, loading, profileError, segments, router]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (profileError) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>Can’t reach your profile</Text>
        <ErrorNote message={`${profileError.replace(/[.!]?\s*$/, '.')} Check your connection and try again.`} onRetry={retryProfile} />
        <Pressable onPress={signOut} accessibilityRole="button" style={{ alignSelf: 'flex-start', paddingVertical: 8 }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: colors.muted }}>Sign out</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="add-food" options={{ presentation: 'modal' }} />
      <Stack.Screen name="scan" options={{ presentation: 'modal' }} />
      <Stack.Screen name="food/[id]" options={{ presentation: 'modal' }} />
      <Stack.Screen name="entry/[id]" options={{ presentation: 'modal' }} />
      <Stack.Screen name="edit-goal" options={{ presentation: 'modal' }} />
      <Stack.Screen name="meal-quiz" options={{ presentation: 'modal' }} />
      <Stack.Screen name="shopping-list" options={{ presentation: 'modal' }} />
      <Stack.Screen name="weight" options={{ presentation: 'modal' }} />
      {/* No swipe-down mid-workout: closing is a button, and the workout stays open on the phone. */}
      <Stack.Screen name="workout" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
      <Stack.Screen name="design-preview" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

/** Everything below the theme: navigation colors, status bar and page background follow the active theme. */
function ThemedApp() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavigationThemeProvider value={NAV_THEMES[theme.name]}>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <InitialLayout />
      </NavigationThemeProvider>
    </View>
  );
}

export default function RootLayout() {
  // Gesture handler (swipe-to-delete in the diary) needs its root view above every gesture. The theme follows
  // the profile's sex, so it sits inside AuthProvider.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <ThemeProvider>
            <ThemedApp />
          </ThemeProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
