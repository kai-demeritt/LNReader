import { createContext, useContext } from 'react';

export const day = {
  paper: '#faf9ff',
  ink: '#1b1b21',
  accent: '#465b9c',
  border: '#d9d9e3',
  muted: '#50525e',
  selectedText: '#ffffff',
  indicator: '#dce2ff',
  onIndicator: '#182957',
  surface: '#efeff8',
  raised: '#e3e5f0',
  scrim: '#1b1b2173',
  error: '#a12625',
  night: false,
};

export const night = {
  paper: '#1c1b20',
  ink: '#e7e5ee',
  accent: '#bcc9ff',
  border: '#444552',
  muted: '#c6c5d3',
  selectedText: '#162b62',
  indicator: '#444c69',
  onIndicator: '#e1e6ff',
  surface: '#282830',
  raised: '#363742',
  scrim: '#08081099',
  error: '#ffb4ab',
  night: true,
};

export const ePaper = {
  ...day,
  paper: '#ffffff',
  ink: '#000000',
  accent: '#222222',
  border: '#666666',
  muted: '#414141',
  indicator: '#d0d0d0',
  onIndicator: '#000000',
  surface: '#f2f2f2',
  raised: '#dedede',
  scrim: '#00000066',
  error: '#292929',
};

export const PaletteContext = createContext(day);

export function usePalette() {
  return useContext(PaletteContext);
}
