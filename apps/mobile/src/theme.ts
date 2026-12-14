import type { TextStyle } from 'react-native';
import { cubicBezier } from 'react-native-reanimated';

/**
 * The website's tokens (apps/web/src/styles.css, oklch → hex), so the phone and the web read as one
 * product: near-black zinc surfaces, hairline borders, one blue. Dark only, like the web.
 */
const colors = {
  paper: '#0a0a0c',
  card: '#111113',
  raised: '#18181b',
  subtle: '#1e1e20',
  line: 'rgba(255,255,255,0.09)',
  ink: '#f4f4f5',
  muted: '#9f9fa7',
  faint: '#6b6b73',
  brand: '#4a8df5',
  brandInk: '#fafafa',
  brandSoft: 'rgba(74,141,245,0.14)',
  good: '#34c77b',
  bad: '#f05658',
  badSoft: 'rgba(240,86,88,0.14)',
  warn: '#e8b440',
};

export type Theme = typeof colors;
export const theme = colors;
export const useTheme = (): Theme => colors;

/** Size, weight and leading as a set; large type tracks tighter (apple-design §15). */
export const type = {
  largeTitle: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3 },
  headline: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24 },
  callout: { fontSize: 15, lineHeight: 21 },
  footnote: { fontSize: 13, lineHeight: 18 },
  caption: { fontSize: 12, lineHeight: 16, letterSpacing: 0.2 },
} satisfies Record<string, TextStyle>;

/** Emil's curves: strong ease-out for UI, never ease-in. */
export const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = cubicBezier(0.77, 0, 0.175, 1);

export const radius = { sm: 10, md: 14, lg: 18, pill: 999 };
