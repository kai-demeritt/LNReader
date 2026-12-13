import { type TextStyle, type ViewStyle } from 'react-native';

export const layout = {
  gutter: 16,
  contentWidth: 680,
  controlSize: 48,
  controlRadius: 24,
  sheetRadius: 28,
};

export const actionText = { fontSize: 14, fontWeight: '500' } satisfies TextStyle;
export const control = {
  minHeight: layout.controlSize,
  minWidth: layout.controlSize,
  borderRadius: layout.controlRadius,
  justifyContent: 'center',
  alignItems: 'center',
} satisfies ViewStyle;
