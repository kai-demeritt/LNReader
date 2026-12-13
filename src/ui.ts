import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const layout = {
  gutter: 22,
  contentWidth: 680,
  controlSize: 44,
  controlRadius: 12,
  sheetRadius: 24,
};

export const displayFont = Platform.select({ ios: 'Georgia', android: 'serif' });
export const actionText = { fontSize: 14, fontWeight: '700' } satisfies TextStyle;
export const control = {
  minHeight: layout.controlSize,
  minWidth: layout.controlSize,
  borderRadius: layout.controlRadius,
  justifyContent: 'center',
  alignItems: 'center',
} satisfies ViewStyle;
