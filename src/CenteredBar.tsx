import { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export function CenteredBar({ leading, trailing, children, style, sideWidth }: {
  leading?: ReactNode;
  trailing?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  sideWidth?: number;
}) {
  const width = sideWidth === undefined ? undefined : { width: sideWidth };
  return (
    <View style={[styles.row, style]}>
      <View style={[styles.side, styles.leading, width]}>{leading}</View>
      <View style={styles.center}>{children}</View>
      <View style={[styles.side, styles.trailing, width]}>{trailing}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  side: { width: '25%', maxWidth: 96, minWidth: 0 },
  leading: { alignItems: 'flex-start' },
  trailing: { alignItems: 'flex-end' },
  center: { flex: 1, minWidth: 0, alignItems: 'center' },
});
