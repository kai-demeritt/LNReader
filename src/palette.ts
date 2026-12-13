import { createContext, useContext } from 'react';

export const day = {
  paper: '#fcf8f0',
  ink: '#26251f',
  green: '#34482e',
  border: '#e6dfd1',
  muted: '#5c5b51',
  selectedText: '#fffaf0',
  readerFooter: '#f5f0e7',
  pdfBackground: '#e8e4db',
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
  readerFooter: '#252b26',
  pdfBackground: '#303832',
  error: '#ffb3a7',
  night: true,
};

export const PaletteContext = createContext(day);

export function usePalette() {
  return useContext(PaletteContext);
}
