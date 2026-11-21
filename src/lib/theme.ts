// Dark theme, red + gray (owner, 2026-11-21; red + gray since 2026-11-20). The visual direction is still owned by
// the Azi Checklist, so keep every color here and swap values in one place; screens never hard-code colors.
// The neutrals follow iOS's dark system grays.
export const colors = {
  /** Red text, icons, rings, bars and switch tracks on the dark surfaces (≥ 5:1). */
  primary: '#FF453A',
  /** Red fills under white text or icons (buttons, + buttons, active pills, Delete): white is 5.0:1 here, 3.4:1 on primary. */
  primaryDark: '#D7263D',
  primarySoft: 'rgba(255,69,58,0.16)',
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
  // Macro series (rings, bars): kept in the red/gray family so no third hue is introduced.
  carbs: '#8E8E93',
  protein: '#FF453A',
  fat: '#636366',
};

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
export const space = { xs: 6, sm: 10, md: 16, lg: 24, xl: 32 };
