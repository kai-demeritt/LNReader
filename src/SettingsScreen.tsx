import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { type Format } from './library';
import { ModalHeader } from './ModalHeader';
import { day, night, usePalette } from './palette';
import { type ReadingSettings, textSize } from './reading-settings';
import { actionText, control, layout } from './ui';

type Option<T> = { value: T; label: string };
type Change = <K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) => void;

function Choices<T extends string>({ title, value, options, select }: {
  title: string; value: T; options: readonly Option<T>[]; select: (value: T) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.label}>{title}</Text>
      <View style={styles.choices}>
        {options.map((option) => (
          <Pressable key={option.value} accessibilityRole="radio"
            accessibilityState={{ checked: option.value === value }}
            onPress={() => select(option.value)}
            style={[styles.choice, option.value === value && styles.selected]}>
            <Text style={[styles.choiceLabel, option.value === value && styles.selectedLabel]}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const appearanceOptions = [
  { value: 'system', label: 'Follow device' },
  { value: 'on', label: 'Always on' },
  { value: 'off', label: 'Always off' },
] as const;
const layoutOptions = [
  { value: 'continuous', label: 'Continuous scroll' },
  { value: 'horizontal', label: 'Sideways pages' },
] as const;
const swipeOptions = [
  { value: 'left', label: 'Swipe left' }, { value: 'right', label: 'Swipe right' }, { value: 'off', label: 'Swipe off' },
] as const;
const tapOptions = [
  { value: 'left', label: 'Left edge' }, { value: 'right', label: 'Right edge' },
] as const;
const fonts = [{ value: 'serif', label: 'Serif' }, { value: 'sans', label: 'Sans serif' }] as const;
const spacing = [
  { value: 'compact', label: 'Compact' }, { value: 'standard', label: 'Standard' }, { value: 'relaxed', label: 'Relaxed' },
] as const;

function Typography({ settings, change }: { settings: ReadingSettings; change: Change }) {
  const styles = useStyles();
  const { fontSize } = settings;
  return (
    <View style={styles.typography}>
      <View style={[styles.group, styles.sizeRow]}>
        <Text accessibilityRole="header" style={styles.label}>Text size</Text>
        <View style={styles.stepper}>
          <Pressable accessibilityRole="button" accessibilityLabel="Decrease text size"
            disabled={fontSize <= textSize.min}
            onPress={() => change('fontSize', Math.max(textSize.min, fontSize - textSize.step))}
            style={[styles.step, fontSize <= textSize.min && styles.disabled]}>
            <Text style={styles.smallA}>A</Text>
          </Pressable>
          <Text accessibilityLiveRegion="polite" accessibilityLabel={`Text size ${fontSize}`} style={styles.sizeValue}>{fontSize}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Increase text size"
            disabled={fontSize >= textSize.max}
            onPress={() => change('fontSize', Math.min(textSize.max, fontSize + textSize.step))}
            style={[styles.step, fontSize >= textSize.max && styles.disabled]}>
            <Text style={styles.largeA}>A</Text>
          </Pressable>
        </View>
      </View>
      <Choices title="Typeface" value={settings.fontFamily} options={fonts} select={(value) => change('fontFamily', value)} />
      <Choices title="Line spacing" value={settings.lineSpacing} options={spacing} select={(value) => change('lineSpacing', value)} />
    </View>
  );
}

export function SettingsScreen({ settings, change, close, format, reset, visible, reduceMotion }: {
  settings: ReadingSettings; change: Change; close: () => void; format?: Format; reset?: () => void;
  visible: boolean; reduceMotion: boolean;
}) {
  const styles = useStyles();
  const sheet = format !== undefined;
  const title = sheet ? 'Book settings' : 'Reading defaults';
  const insets = useSafeAreaInsets();
  return (
    <EdgeModal visible={visible} onRequestClose={close} animationType={reduceMotion ? 'none' : 'slide'} transparent={sheet}>
      <View style={sheet ? styles.overlay : styles.screen}>
        {sheet && <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />}
        <View
          style={sheet ? styles.sheet : [styles.screen, { paddingTop: insets.top }]}
          accessibilityViewIsModal
        >
          <ModalHeader title={title} close={close} sheet={sheet} />
          <ModalScrollView contentContainerStyle={styles.content}>
            <Text style={styles.scope}>{sheet ? 'Applies to this book' : 'Applies to books you open for the first time'}</Text>
            {format !== 'pdf' && <Typography settings={settings} change={change} />}
            <Choices title="Night mode" value={settings.appearance} options={appearanceOptions}
              select={(value) => change('appearance', value)} />
            <Choices title="Reading layout" value={settings.layout} options={layoutOptions} select={(value) => change('layout', value)} />
            {format !== 'pdf' && <>
              <Choices title="EPUB swipe to turn pages" value={settings.swipe} options={swipeOptions}
                select={(value) => change('swipe', value)} />
            </>}
            {settings.layout === 'horizontal' && <Choices title="Tap to go forward" value={settings.tap} options={tapOptions}
              select={(value) => change('tap', value)} />}
            {reset && <Pressable accessibilityRole="button" onPress={reset} style={styles.reset}>
              <Text style={styles.resetLabel}>Reset to reading defaults</Text>
            </Pressable>}
          </ModalScrollView>
        </View>
      </View>
    </EdgeModal>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.surface, width: '100%', maxWidth: layout.contentWidth, maxHeight: '72%',
    alignSelf: 'center', overflow: 'hidden', borderTopLeftRadius: layout.sheetRadius, borderTopRightRadius: layout.sheetRadius,
  },
  content: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', paddingHorizontal: layout.gutter, paddingTop: 8 },
  scope: { color: colors.muted, fontSize: 14, marginBottom: 4 },
  reset: { ...control, alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 12 },
  resetLabel: { ...actionText, color: colors.accent, textAlign: 'center' },
  typography: { marginBottom: 4 },
  group: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingVertical: 14, gap: 10 },
  label: { color: colors.ink, fontSize: 16, fontWeight: '500' },
  sizeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  stepper: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.raised, borderRadius: layout.controlRadius,
  },
  step: { ...control, minWidth: 48, minHeight: 48 },
  smallA: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  largeA: { color: colors.ink, fontSize: 24, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  sizeValue: { color: colors.ink, fontSize: 16, fontVariant: ['tabular-nums'], minWidth: 36, textAlign: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    ...control, minHeight: 44, borderWidth: 1, borderColor: colors.border,
    flexBasis: 90, flexGrow: 1, paddingHorizontal: 8, paddingVertical: 8,
  },
  selected: { backgroundColor: colors.indicator, borderColor: colors.indicator },
  choiceLabel: { ...actionText, color: colors.ink, textAlign: 'center' },
  selectedLabel: { color: colors.onIndicator, fontWeight: '700' },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const useStyles = () => usePalette().night ? nightStyles : dayStyles;
