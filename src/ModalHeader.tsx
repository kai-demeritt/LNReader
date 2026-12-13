import { StyleSheet, Text } from 'react-native';

import { CenteredBar } from './CenteredBar';
import { FeedbackPressable } from './FeedbackPressable';
import { day, night, usePalette } from './palette';
import { actionText, control, displayFont, layout } from './ui';

export function ModalHeader({ title, close, cancel = false, disabled }: {
  title: string; close: () => void; cancel?: boolean; disabled?: boolean;
}) {
  const styles = usePalette().night ? nightStyles : dayStyles;
  return (
    <CenteredBar style={styles.header} sideWidth={70} trailing={
      <FeedbackPressable accessibilityRole="button" onPress={close} disabled={disabled}
        style={[styles.button, cancel && styles.cancel, disabled && styles.disabled]}>
        <Text style={[styles.label, cancel && styles.cancelLabel]}>{cancel ? 'Cancel' : 'Done'}</Text>
      </FeedbackPressable>
    }>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    </CenteredBar>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  header: {
    width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', paddingHorizontal: layout.gutter,
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  title: { fontFamily: displayFont, fontSize: 24, color: colors.ink, textAlign: 'center' },
  button: { ...control, minWidth: 62, paddingHorizontal: 9, backgroundColor: colors.green },
  cancel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  label: { ...actionText, color: colors.selectedText },
  cancelLabel: { color: colors.green },
  disabled: { opacity: 0.4 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
