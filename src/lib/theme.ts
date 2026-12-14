import { useColorScheme } from 'react-native';

/**
 * Colour roles (Material 3 style). Every text/background pair below meets WCAG AA (4.5:1)
 * in both themes; primary buttons use onPrimary text on primary.
 */
export type Theme = {
  dark: boolean;
  bg: string; surface: string; surface2: string; line: string;
  ink: string; sub: string;
  primary: string; onPrimary: string; primaryContainer: string; onPrimaryContainer: string;
  purple: string; purpleContainer: string; onPurpleContainer: string;
  teal: string; tealContainer: string; onTealContainer: string;
  danger: string; success: string; warnContainer: string; onWarnContainer: string;
  youtube: string;
};

const light: Theme = {
  dark: false,
  bg: '#FFFAF3', surface: '#FFFFFF', surface2: '#FFF1E0', line: '#E5D6C3',
  ink: '#1E1A16', sub: '#574B42',
  primary: '#B93A06', onPrimary: '#FFFFFF', primaryContainer: '#FFE3CC', onPrimaryContainer: '#5A1D00',
  purple: '#6D28D9', purpleContainer: '#EDE4FF', onPurpleContainer: '#2E1065',
  teal: '#0F766E', tealContainer: '#D5F5F0', onTealContainer: '#053B37',
  danger: '#B91C1C', success: '#166534', warnContainer: '#FFF4CC', onWarnContainer: '#4A3800',
  youtube: '#CC0000',
};

const dark: Theme = {
  dark: true,
  bg: '#15110E', surface: '#201B17', surface2: '#2B241F', line: '#40372F',
  ink: '#F6EFE8', sub: '#CDBFB2',
  primary: '#FF9A5C', onPrimary: '#2A1000', primaryContainer: '#4D2410', onPrimaryContainer: '#FFDCC5',
  purple: '#C4B0FF', purpleContainer: '#3A2470', onPurpleContainer: '#EDE4FF',
  teal: '#5EE0D2', tealContainer: '#0F3D39', onTealContainer: '#C9F6F0',
  danger: '#FF9C9C', success: '#86EFAC', warnContainer: '#3D3200', onWarnContainer: '#FFF0B3',
  youtube: '#FF6B6B',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Spacing in dp. Touch targets are never smaller than 48dp. */
export const sp = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, touch: 52 };

/** Type scale (sp). Line heights are generous so Devanagari / Tamil marks are never clipped. */
export const type = {
  display: { fontSize: 28, lineHeight: 38, fontWeight: '800' as const },
  title: { fontSize: 22, lineHeight: 31, fontWeight: '800' as const },
  heading: { fontSize: 18, lineHeight: 26, fontWeight: '700' as const },
  body: { fontSize: 16, lineHeight: 25 },
  label: { fontSize: 15, lineHeight: 22, fontWeight: '700' as const },
  small: { fontSize: 14, lineHeight: 21 },
};
