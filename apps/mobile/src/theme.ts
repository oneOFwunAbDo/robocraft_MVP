import { useColorScheme } from 'react-native';

const light = {
  ink: '#1c1f2b',
  muted: '#6b7080',
  line: '#e3e5ea',
  paper: '#faf9f6',
  card: '#ffffff',
  brand: '#d9662b',
  brandInk: '#ffffff',
  good: '#2f9e64',
  bad: '#d24a3a',
  warn: '#e8b440',
};
const dark: typeof light = {
  ...light,
  ink: '#eceef3',
  muted: '#a4a9b8',
  line: '#3a3f4d',
  paper: '#1a1d26',
  card: '#232733',
};

export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
