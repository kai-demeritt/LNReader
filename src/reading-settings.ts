import { saveSetting, setting } from './reader-state';

export const themes = {
  light: { label: 'Light', background: '#ffffff', text: '#242424' },
  sepia: { label: 'Sepia', background: '#fcf8f0', text: '#26251f' },
  dark: { label: 'Dark', background: '#171917', text: '#f0ede2' },
} as const;

export type Theme = keyof typeof themes;
export type Direction = 'left' | 'right' | 'off';
export type Layout = 'continuous' | 'horizontal';
export type ReadingSettings = { theme: Theme; swipe: Direction; tap: Direction; layout: Layout; night: boolean };

function direction(stored: string | undefined, fallback: Direction): Direction {
  return stored === 'left' || stored === 'right' || stored === 'off' ? stored : fallback;
}

export function readingSettings(): ReadingSettings {
  const theme = setting('theme');
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'sepia',
    swipe: direction(setting('swipe'), 'left'),
    tap: direction(setting('tap'), 'off'),
    layout: setting('layout') === 'horizontal' ? 'horizontal' : 'continuous',
    night: setting('night') === 'true',
  };
}

export function saveReadingSetting<K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) {
  saveSetting(key, String(value));
}
