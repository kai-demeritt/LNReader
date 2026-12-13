import { saveSetting, setting } from './reader-state';

export type Direction = 'left' | 'right' | 'off';
export type Layout = 'continuous' | 'horizontal';
export type Appearance = 'system' | 'on' | 'off';
export type ReadingSettings = { appearance: Appearance; swipe: Direction; tap: Direction; layout: Layout };

function direction(stored: string | undefined, fallback: Direction): Direction {
  return stored === 'left' || stored === 'right' || stored === 'off' ? stored : fallback;
}

export function readingSettings(): ReadingSettings {
  const appearance = setting('appearance');
  return {
    appearance: appearance === 'on' || appearance === 'off' ? appearance : 'system',
    swipe: direction(setting('swipe'), 'left'),
    tap: direction(setting('tap'), 'off'),
    layout: setting('layout') === 'horizontal' ? 'horizontal' : 'continuous',
  };
}

export function saveReadingSetting<K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) {
  saveSetting(key, String(value));
}
