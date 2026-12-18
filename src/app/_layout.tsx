import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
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
import { AuthProvider, useAuth } from '@/providers/auth';
import { ThemeProvider, useTheme } from '@/providers/theme';
import { themes, type AppTheme, type ThemeName } from '@/lib/theme';
// Registers the foreground notification handler at startup.
import '@/lib/notifications';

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
  const { session, profile, loading } = useAuth();
  const { colors } = useTheme();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const group = segments[0];
    // The dev-only design preview opens signed out too, so the themes can be checked on web.
    if (__DEV__ && (group as string) === 'design-preview') return;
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
