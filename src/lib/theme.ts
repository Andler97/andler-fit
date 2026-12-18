// Two themes picked by the profile's sex (owner, 2026-12-18): men get black, dark gray and red (the dark theme
// the app has had since 2026-11-21), women get pink and white (a light theme). The visual direction is still
// owned by the Azi Checklist, so every color lives here and screens never hard-code one: they read the active
// palette through `useTheme()` / `makeStyles()` (src/providers/theme.tsx).
//
// Both palettes have the same keys and the same jobs:
// - `primary`: red/pink text and icons on the page and on cards (≥ 4.5:1 on both).
// - `primaryDark`: red/pink fills under white text or icons (buttons, + buttons, active pills, Delete).
// - `accent`: rings, bars, gauges and particles. The male accent is `primary`; the female one is Andler Riders'
//   neon pink (#FF1B8D, andler-riders.com), which is 3.6:1 on white: fine for graphics, too light for text.

export type ThemeName = 'male' | 'female';

export type Palette = {
  /** Red/pink text and icons on `bg` and `card` (≥ 4.5:1). */
  primary: string;
  /** Red/pink fills under white text or icons (white is ≥ 5:1 on it). */
  primaryDark: string;
  primarySoft: string;
  /** Rings, progress bars, gauges and particles (graphics, ≥ 3:1 on `card`). */
  accent: string;
  bg: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  green: string;
  amber: string;
  danger: string;
  black: string;
  white: string;
  overlay: string;
  // Macro series (rings, bars), kept in each theme's own family so no third hue is introduced.
  carbs: string;
  protein: string;
  fat: string;
};

/**
 * Motion effects for progress bars, rings and gauges while they move (owner, 2026-12-18): yellow metal-scraping
 * sparks for men, bubbles for women.
 */
export type Fx =
  | {
      kind: 'sparks';
      /** Hot to cold over a spark's life: white-hot, yellow, orange, ember red. */
      ramp: [string, string, string, string];
      glow: string;
    }
  | {
      kind: 'bubbles';
      /** Rim colors, picked at random per bubble. */
      rims: string[];
      fill: string;
      shine: string;
    };

export type Mascot = 'biker' | 'bikeress';

export type AppTheme = {
  name: ThemeName;
  /** Dark surfaces: light status bar, dark native controls. */
  dark: boolean;
  colors: Palette;
  fx: Fx;
  mascot: Mascot;
  /** Lifts cards and bubbles off a light page; none on dark surfaces. */
  cardShadow: string | null;
};

/** Black, dark gray and red. The neutrals follow iOS's dark system grays. */
const male: AppTheme = {
  name: 'male',
  dark: true,
  mascot: 'biker',
  cardShadow: null,
  colors: {
    primary: '#FF453A',
    // White on primary is only 3.4:1 (owner, 2026-11-21), so fills under white text use this (5.0:1).
    primaryDark: '#D7263D',
    primarySoft: 'rgba(255,69,58,0.16)',
    accent: '#FF453A',
    bg: '#000000',
    card: '#1C1C1E',
    text: '#FAFAFA',
    muted: '#8E8E93',
    border: '#2C2C2E',
    green: '#16A34A',
    amber: '#D97706',
    danger: '#FF453A',
    black: '#0B0B0F',
    white: '#FFFFFF',
    overlay: 'rgba(0,0,0,0.6)',
    carbs: '#8E8E93',
    protein: '#FF453A',
    fat: '#636366',
  },
  fx: {
    kind: 'sparks',
    ramp: ['#FFFBE6', '#FFD60A', '#FF9F0A', '#FF453A'],
    glow: '#FF9F0A',
  },
};

/** Pink and white: white cards on a blush page, Andler Riders' neon pink for graphics. */
const female: AppTheme = {
  name: 'female',
  dark: false,
  mascot: 'bikeress',
  cardShadow: '0 2px 12px rgba(194, 0, 95, 0.07)',
  colors: {
    primary: '#D6006F', // 5.1:1 on white, 4.8:1 on bg
    primaryDark: '#C2005F', // white on it: 6.1:1
    primarySoft: 'rgba(255,27,141,0.12)',
    accent: '#FF1B8D',
    bg: '#FFF4F8',
    card: '#FFFFFF',
    text: '#2A1520', // 17:1 on white
    muted: '#8A6676', // 5.0:1 on white, 4.6:1 on bg
    border: '#F6D9E6',
    green: '#15803D',
    amber: '#B45309',
    danger: '#DC0F49', // Andler Riders' palm crimson, 5.0:1 on white
    black: '#0B0B0F',
    white: '#FFFFFF',
    overlay: 'rgba(42,21,32,0.45)',
    carbs: '#B08497', // mauve, 3.2:1 on white
    protein: '#FF1B8D',
    fat: '#6B3F55', // plum
  },
  fx: {
    kind: 'bubbles',
    rims: ['#FF1B8D', '#FF5FAE', '#F7A8CF'],
    fill: 'rgba(255,27,141,0.10)',
    shine: '#FFFFFF',
  },
};

export const themes: Record<ThemeName, AppTheme> = { male, female };

/**
 * The mascots' colors (owner, 2026-12-18): the biker is all black with a black helmet and visor, the bikeress all
 * white with a white helmet, a black visor and blonde hair. `line` is the outline that keeps a black figure
 * visible on a black page (and a white one on white); `floor` is the glow under their boots. Kept per mascot,
 * not per theme, because the sign-in screen shows both.
 */
export type MascotPalette = {
  line: string;
  helmet: string;
  helmetShade: string;
  visor: string;
  visorEdge: string;
  shine: string;
  suit: string;
  suitShade: string;
  seam: string;
  zip: string;
  glove: string;
  boot: string;
  sole: string;
  floor: string;
  hair: string;
  hairShade: string;
  hairShine: string;
};

export const mascotPalettes: Record<Mascot, MascotPalette> = {
  biker: {
    line: '#56565E',
    helmet: '#151517',
    helmetShade: '#0A0A0B',
    visor: '#000000',
    visorEdge: '#2E2E33',
    shine: '#FFFFFF',
    suit: '#19191C',
    suitShade: '#0E0E10',
    seam: '#4A4A52',
    zip: '#A1A1A8',
    glove: '#111113',
    boot: '#0C0C0D',
    sole: '#3C3C42',
    floor: 'rgba(255,69,58,0.24)',
    hair: '#000000',
    hairShade: '#000000',
    hairShine: '#000000',
  },
  bikeress: {
    line: '#B79CAB',
    helmet: '#FFFFFF',
    helmetShade: '#F1E5EB',
    visor: '#0B0B0F',
    visorEdge: '#2A1520',
    shine: '#FFFFFF',
    suit: '#FFFFFF',
    suitShade: '#F2E7ED',
    seam: '#DCC8D3',
    zip: '#C2A9B6',
    glove: '#FFFFFF',
    boot: '#FFFFFF',
    sole: '#DCC8D3',
    floor: 'rgba(255,27,141,0.2)',
    hair: '#F3CF6A',
    hairShade: '#D9A93F',
    hairShine: '#FFE8A3',
  },
};

/**
 * The theme for a profile's sex: pink for female, the male (dark red) theme otherwise. Sex is Male or Female only
 * (owner, 2026-12-18: no "Other"); a profile whose sex isn't known yet (sign-in, the start of onboarding) gets the
 * male theme, and so would an old row saved as 'other'.
 */
export function themeNameFor(sex: string | null | undefined): ThemeName {
  return sex === 'female' ? 'female' : 'male';
}

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
export const space = { xs: 6, sm: 10, md: 16, lg: 24, xl: 32 };
