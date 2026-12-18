import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Appearance, Platform, StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import { useAuth } from '@/providers/auth';
import { themeNameFor, themes, type AppTheme, type ThemeName } from '@/lib/theme';
import type { Sex } from '@/types/db';

type ThemeContextValue = {
  theme: AppTheme;
  /**
   * Shows the theme for `sex` before it's saved (the Sex pills in the goal form); `undefined` goes back to the
   * profile's. The form clears it when it closes, so a cancelled edit never sticks.
   */
  previewSex: (sex: Sex | null | undefined) => void;
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

/** Picks the theme from the signed-in profile's sex (owner, 2026-12-18). Must sit inside `AuthProvider`. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [preview, setPreview] = useState<Sex | null | undefined>(undefined);
  const theme = themes[themeNameFor(preview !== undefined ? preview : profile?.sex)];

  // Native controls (alerts, the keyboard, pickers) follow the theme: app.json starts the app dark.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    Appearance.setColorScheme?.(theme.dark ? 'dark' : 'light');
  }, [theme.dark]);

  return <ThemeContext.Provider value={{ theme, previewSex: setPreview }}>{children}</ThemeContext.Provider>;
}

export function useTheme(): AppTheme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider');
  return ctx.theme;
}

export function useThemePreview(): ThemeContextValue['previewSex'] {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useThemePreview must be used within a ThemeProvider');
  return ctx.previewSex;
}

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * Themed StyleSheet: builds the sheet once per theme at import, and the returned hook hands out the active one.
 *
 *   const useStyles = makeStyles((t) => ({ title: { color: t.colors.text } }));
 *   function Screen() { const s = useStyles(); ... }
 */
export function makeStyles<T extends NamedStyles<T> | NamedStyles<any>>(
  factory: (theme: AppTheme) => T | NamedStyles<T>,
): () => T {
  const sheets = {} as Record<ThemeName, T>;
  for (const name of Object.keys(themes) as ThemeName[]) sheets[name] = StyleSheet.create(factory(themes[name]) as T);
  return function useStyles() {
    return sheets[useTheme().name];
  };
}
