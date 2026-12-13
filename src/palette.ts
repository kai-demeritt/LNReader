import { createContext, useContext } from 'react';

export const day = {
  paper: '#fcf8f0',
  ink: '#26251f',
  green: '#34482e',
  border: '#e6dfd1',
  muted: '#5c5b51',
  selectedText: '#fffaf0',
  surface: '#f5f0e7',
  raised: '#e8e4db',
  scrim: '#26251f73',
  error: '#922f22',
  night: false,
};

export const night = {
  paper: '#1d201e',
  ink: '#f1ede3',
  green: '#b7d2a9',
  border: '#3d4940',
  muted: '#b5bdb2',
  selectedText: '#172419',
  surface: '#252b26',
  raised: '#303832',
  scrim: '#10131099',
  error: '#ffb3a7',
  night: true,
};

export const PaletteContext = createContext(day);

export function usePalette() {
  return useContext(PaletteContext);
}
