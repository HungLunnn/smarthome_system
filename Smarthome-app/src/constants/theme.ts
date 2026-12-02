export type ThemeMode = 'dark' | 'light';

export type AppTheme = {
  mode: ThemeMode;
  isDark: boolean;

  // Background & Ambient Liquid Mesh Orbs
  bgBase: string;
  bgGradientStart: string;
  bgGradientEnd: string;
  orbPrimary: string;
  orbSecondary: string;
  orbTertiary: string;

  // Liquid Glass Material Surfaces
  glassSurface: string;
  glassSurfaceStrong: string;
  glassSurfaceHover: string;
  glassBorder: string;
  glassBorderStrong: string;
  glassSpecularTop: string;
  glassShadow: string;
  glassTabBarBg: string;
  glassHeaderBg: string;
  modalSurface: string;
  scrim: string;

  // Brand & Semantic Accents
  primary: string;
  primaryDark: string;
  primarySoft: string;
  primaryBorder: string;
  onPrimary: string;

  amber: string;
  amberSoft: string;
  amberBorder: string;

  cyan: string;
  cyanSoft: string;
  cyanBorder: string;

  orange: string;
  orangeSoft: string;

  accent: string;
  success: string;
  successLight: string;
  successBorder: string;
  danger: string;
  dangerLight: string;
  dangerBorder: string;
  warning: string;

  // Typography & Dividers
  text: string;
  textSecondary: string;
  muted: string;
  divider: string;
  inputBg: string;
  trackBg: string;
};

/**
 * Option A: Midnight Aurora Glass (Dark Tech + Sky Cyan & Warm Amber)
 */
export const DARK_THEME: AppTheme = {
  mode: 'dark',
  isDark: true,

  bgBase: '#070B14',
  bgGradientStart: '#0B1224',
  bgGradientEnd: '#060911',
  orbPrimary: '#0EA5E9',
  orbSecondary: '#6366F1',
  orbTertiary: '#14B8A6',

  glassSurface: 'rgba(255, 255, 255, 0.075)',
  glassSurfaceStrong: 'rgba(18, 27, 46, 0.72)',
  glassSurfaceHover: 'rgba(255, 255, 255, 0.12)',
  glassBorder: 'rgba(255, 255, 255, 0.14)',
  glassBorderStrong: 'rgba(255, 255, 255, 0.24)',
  glassSpecularTop: 'rgba(255, 255, 255, 0.28)',
  glassShadow: 'rgba(0, 0, 0, 0.45)',
  glassTabBarBg: 'rgba(15, 23, 42, 0.76)',
  glassHeaderBg: 'rgba(7, 11, 20, 0.65)',
  modalSurface: 'rgba(15, 23, 42, 0.94)',
  scrim: 'rgba(2, 6, 23, 0.72)',

  primary: '#38BDF8',
  primaryDark: '#0284C7',
  primarySoft: 'rgba(56, 189, 248, 0.16)',
  primaryBorder: 'rgba(56, 189, 248, 0.42)',
  onPrimary: '#061322',

  amber: '#FBBF24',
  amberSoft: 'rgba(251, 191, 36, 0.17)',
  amberBorder: 'rgba(251, 191, 36, 0.45)',

  cyan: '#22D3EE',
  cyanSoft: 'rgba(34, 211, 238, 0.16)',
  cyanBorder: 'rgba(34, 211, 238, 0.42)',

  orange: '#FB923C',
  orangeSoft: 'rgba(251, 146, 60, 0.16)',

  accent: '#2DD4BF',
  success: '#34D399',
  successLight: 'rgba(52, 211, 153, 0.16)',
  successBorder: 'rgba(52, 211, 153, 0.36)',
  danger: '#F87171',
  dangerLight: 'rgba(248, 113, 113, 0.16)',
  dangerBorder: 'rgba(248, 113, 113, 0.38)',
  warning: '#FBBF24',

  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  muted: '#64748B',
  divider: 'rgba(255, 255, 255, 0.10)',
  inputBg: 'rgba(15, 23, 42, 0.65)',
  trackBg: 'rgba(255, 255, 255, 0.12)',
};

/**
 * Option B: Glacial Pearl Glass (iOS 26 Light Liquid Glass + Sapphire Blue)
 */
export const LIGHT_THEME: AppTheme = {
  mode: 'light',
  isDark: false,

  bgBase: '#EDF3FC',
  bgGradientStart: '#E8F1FF',
  bgGradientEnd: '#F6F9FE',
  orbPrimary: '#60A5FA',
  orbSecondary: '#A78BFA',
  orbTertiary: '#5EEAD4',

  glassSurface: 'rgba(255, 255, 255, 0.66)',
  glassSurfaceStrong: 'rgba(255, 255, 255, 0.84)',
  glassSurfaceHover: 'rgba(255, 255, 255, 0.82)',
  glassBorder: 'rgba(255, 255, 255, 0.88)',
  glassBorderStrong: 'rgba(148, 163, 184, 0.32)',
  glassSpecularTop: 'rgba(255, 255, 255, 0.98)',
  glassShadow: 'rgba(15, 23, 42, 0.08)',
  glassTabBarBg: 'rgba(255, 255, 255, 0.78)',
  glassHeaderBg: 'rgba(237, 243, 252, 0.74)',
  modalSurface: 'rgba(255, 255, 255, 0.95)',
  scrim: 'rgba(15, 23, 42, 0.45)',

  primary: '#2563EB',
  primaryDark: '#1D4ED8',
  primarySoft: 'rgba(37, 99, 235, 0.12)',
  primaryBorder: 'rgba(37, 99, 235, 0.32)',
  onPrimary: '#FFFFFF',

  amber: '#D97706',
  amberSoft: 'rgba(245, 158, 11, 0.15)',
  amberBorder: 'rgba(245, 158, 11, 0.42)',

  cyan: '#0284C7',
  cyanSoft: 'rgba(14, 165, 233, 0.14)',
  cyanBorder: 'rgba(14, 165, 233, 0.35)',

  orange: '#EA580C',
  orangeSoft: 'rgba(234, 88, 12, 0.13)',

  accent: '#0D9488',
  success: '#15803D',
  successLight: 'rgba(22, 163, 74, 0.13)',
  successBorder: 'rgba(22, 163, 74, 0.30)',
  danger: '#DC2626',
  dangerLight: 'rgba(220, 38, 38, 0.12)',
  dangerBorder: 'rgba(220, 38, 38, 0.28)',
  warning: '#D97706',

  text: '#0F172A',
  textSecondary: '#475569',
  muted: '#64748B',
  divider: 'rgba(15, 23, 42, 0.08)',
  inputBg: 'rgba(255, 255, 255, 0.72)',
  trackBg: 'rgba(15, 23, 42, 0.08)',
};

/**
 * Legacy fallback export so untouched screens continue working during staged rollout.
 */
export const COLORS = {
  primary: '#2563EB',
  primaryDark: '#1D4ED8',
  background: '#F3F6FB',
  surface: '#FFFFFF',
  text: '#172033',
  textSecondary: '#65728A',
  border: '#E4EAF2',
  accent: '#14B8A6',
  success: '#16A34A',
  successLight: '#DCFCE7',
  danger: '#DC2626',
  dangerLight: '#FEE2E2',
  warning: '#F59E0B',
  muted: '#94A3B8',
} as const;
