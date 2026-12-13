import { StyleSheet, Text, View } from 'react-native';

import { FeedbackPressable } from './FeedbackPressable';
import { Icon } from './Icon';
import { day, ePaper, night, usePalette } from './palette';
import { actionText, control, layout } from './ui';

export function ModalHeader({ title, close, cancel = false, disabled, sheet = false }: {
  title?: string; close: () => void; cancel?: boolean; disabled?: boolean; sheet?: boolean;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const label = cancel ? 'Cancel' : sheet ? 'Done' : 'Back';
  const textAction = cancel || sheet;
  const button = (
    <FeedbackPressable accessibilityRole="button" accessibilityLabel={label} onPress={close} disabled={disabled}
      style={[styles.button, textAction && styles.textAction, disabled && styles.disabled]}>
      {textAction ? <Text style={styles.label}>{label}</Text> : <Icon name="back" color={colors.ink} />}
    </FeedbackPressable>
  );
  return (
    <View style={[styles.header, sheet && styles.sheetHeader, !title && textAction && styles.endAligned]}>
      {!textAction && button}
      {title && <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
      {textAction && button}
    </View>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  header: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', flexDirection: 'row',
    alignItems: 'center', minHeight: 56, paddingHorizontal: 4, gap: 4 },
  sheetHeader: { paddingHorizontal: layout.gutter, paddingTop: 6 },
  endAligned: { justifyContent: 'flex-end' },
  title: { flex: 1, fontSize: 22, color: colors.ink },
  button: { ...control },
  textAction: { paddingHorizontal: 12 },
  label: { ...actionText, color: colors.accent },
  disabled: { opacity: 0.4 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const paperStyles = makeStyles(ePaper);
