import { saveSetting, setting } from './reader-state';

export type Direction = 'left' | 'right' | 'off';
export type Layout = 'continuous' | 'horizontal';
export type Appearance = 'system' | 'on' | 'off';
export const lineHeights = { compact: 1.4, standard: 1.65, relaxed: 1.9 } as const;
export const fontFamilies = { serif: 'Georgia, serif', sans: 'system-ui, sans-serif' } as const;
export const textSize = { default: 19, min: 13, max: 33, step: 2 };
export type ReadingSettings = {
  appearance: Appearance;
  swipe: Direction;
  tap: Direction;
  layout: Layout;
  fontSize: number;
  fontFamily: keyof typeof fontFamilies;
  lineSpacing: keyof typeof lineHeights;
};

function direction(stored: string | undefined, fallback: Direction): Direction {
  return stored === 'left' || stored === 'right' || stored === 'off' ? stored : fallback;
}

export function readingSettings(): ReadingSettings {
  const appearance = setting('appearance');
  const fontSize = Number(setting('fontSize'));
  const spacing = setting('lineSpacing');
  return {
    appearance: appearance === 'on' || appearance === 'off' ? appearance : 'system',
    swipe: direction(setting('swipe'), 'left'),
    tap: direction(setting('tap'), 'off'),
    layout: setting('layout') === 'horizontal' ? 'horizontal' : 'continuous',
    fontSize: Number.isInteger(fontSize) && fontSize >= textSize.min && fontSize <= textSize.max ? fontSize : textSize.default,
    fontFamily: setting('fontFamily') === 'sans' ? 'sans' : 'serif',
    lineSpacing: spacing === 'compact' || spacing === 'relaxed' ? spacing : 'standard',
  };
}

export function saveReadingSetting<K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) {
  saveSetting(key, String(value));
}
