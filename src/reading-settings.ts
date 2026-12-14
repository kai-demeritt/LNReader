import { saveSetting, setting } from './reader-state';

export type Direction = 'left' | 'right' | 'off';
export type Layout = 'continuous' | 'horizontal';
export type PageAnimation = 'slide' | 'fade' | 'none';
export type Appearance = 'system' | 'on' | 'off';
export const lineHeights = { compact: 1.4, standard: 1.65, relaxed: 1.9 } as const;
export const fontFamilies = { serif: 'Georgia, serif', sans: 'system-ui, sans-serif' } as const;
export const textSize = { default: 19, min: 13, max: 33, step: 2 };
export type ReadingSettings = {
  appearance: Appearance;
  swipe: Direction;
  tap: Exclude<Direction, 'off'>;
  layout: Layout;
  pageAnimation: PageAnimation;
  fontSize: number;
  fontFamily: keyof typeof fontFamilies;
  lineSpacing: keyof typeof lineHeights;
};

function direction(stored: string | undefined, fallback: Direction): Direction {
  return stored === 'left' || stored === 'right' || stored === 'off' ? stored : fallback;
}

function readSettings(read: (key: keyof ReadingSettings) => string | undefined): ReadingSettings {
  const appearance = read('appearance');
  const fontSize = Number(read('fontSize'));
  const spacing = read('lineSpacing');
  const pageAnimation = read('pageAnimation');
  return {
    appearance: appearance === 'on' || appearance === 'off' ? appearance : 'system',
    swipe: direction(read('swipe'), 'left'),
    tap: read('tap') === 'left' ? 'left' : 'right',
    layout: read('layout') === 'horizontal' ? 'horizontal' : 'continuous',
    pageAnimation: pageAnimation === 'fade' || pageAnimation === 'none' ? pageAnimation : 'slide',
    fontSize: Number.isInteger(fontSize) && fontSize >= textSize.min && fontSize <= textSize.max ? fontSize : textSize.default,
    fontFamily: read('fontFamily') === 'sans' ? 'sans' : 'serif',
    lineSpacing: spacing === 'compact' || spacing === 'relaxed' ? spacing : 'standard',
  };
}

export function readingSettings() {
  return readSettings(setting);
}

export function saveReadingSetting<K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) {
  saveSetting(key, String(value));
}

export function readingSettingsFor(id: string, defaults: ReadingSettings) {
  const stored = setting(`book-settings:${id}`);
  if (stored) {
    try {
      const values: Partial<ReadingSettings> = JSON.parse(stored);
      return readSettings((key) => String(values?.[key] ?? defaults[key]));
    } catch {
      // Restore defaults if the saved snapshot cannot be decoded.
    }
  }
  saveBookSettings(id, defaults);
  return defaults;
}

export function saveBookSettings(id: string, settings: ReadingSettings) {
  saveSetting(`book-settings:${id}`, JSON.stringify(settings));
}
