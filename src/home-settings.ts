import { saveSetting, setting } from './reader-state';

export const optionalTabs = [
  { id: 'history', label: 'History' },
  { id: 'browse', label: 'Browse' },
] as const;

export type OptionalTab = (typeof optionalTabs)[number]['id'];

export const columnOptions = [
  { value: 'auto', label: 'Automatic' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '4', label: '4' },
] as const;

export const screenAnimationOptions = [
  { value: 'fade', label: 'Fade' },
  { value: 'slide', label: 'Slide' },
  { value: 'scale', label: 'Zoom' },
  { value: 'none', label: 'None' },
] as const;

export type HomeSettings = Record<OptionalTab, boolean> & {
  columns: (typeof columnOptions)[number]['value'];
  coverProgress: boolean;
  ePaper: boolean;
  reduceMotion: boolean;
  screenAnimation: (typeof screenAnimationOptions)[number]['value'];
};

function settingKey(key: keyof HomeSettings) {
  return `home:${key}`;
}

export function homeSettings(): HomeSettings {
  const columns = setting(settingKey('columns'));
  return {
    history: setting(settingKey('history')) !== 'false',
    browse: setting(settingKey('browse')) !== 'false',
    columns: columnOptions.find(({ value }) => value === columns)?.value ?? 'auto',
    coverProgress: setting(settingKey('coverProgress')) !== 'false',
    ePaper: setting(settingKey('ePaper')) === 'true',
    reduceMotion: setting(settingKey('reduceMotion')) === 'true',
    screenAnimation: (() => {
      const value = setting(settingKey('screenAnimation'));
      return screenAnimationOptions.find((option) => option.value === value)?.value ?? 'fade';
    })(),
  };
}

export function saveHomeSetting<K extends keyof HomeSettings>(key: K, value: HomeSettings[K]) {
  saveSetting(settingKey(key), String(value));
}
