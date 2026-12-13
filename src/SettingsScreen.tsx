import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CenteredBar } from './CenteredBar';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { type Format } from './library';
import { day, night, usePalette } from './palette';
import { type ReadingSettings, textSize } from './reading-settings';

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
    <Modal visible={visible} onRequestClose={close} animationType={reduceMotion ? 'none' : 'slide'} transparent={sheet}
      statusBarTranslucent navigationBarTranslucent>
      <View style={sheet ? styles.overlay : styles.screen}>
        {sheet && <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />}
        <View
          style={sheet ? styles.sheet : [styles.screen, { paddingTop: insets.top }]}
          accessibilityViewIsModal
        >
          <CenteredBar style={styles.header} sideWidth={64} trailing={
            <Pressable accessibilityRole="button" onPress={close} style={styles.close}>
              <Text style={styles.closeLabel}>Done</Text>
            </Pressable>
          }>
            <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
          </CenteredBar>
          <ScrollView contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false}
            contentContainerStyle={[styles.content, { paddingBottom: 18 + insets.bottom }]}>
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
              <Text style={styles.choiceLabel}>Reset to reading defaults</Text>
            </Pressable>}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0007' },
  sheet: {
    backgroundColor: colors.paper, width: '100%', maxWidth: 680, maxHeight: '72%',
    alignSelf: 'center', overflow: 'hidden', borderTopLeftRadius: 24, borderTopRightRadius: 24,
  },
  header: {
    width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 12, paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 8 },
  scope: { color: colors.muted, fontSize: 14, textAlign: 'center', marginTop: 8 },
  reset: { alignSelf: 'center', justifyContent: 'center', minHeight: 44, marginTop: 10, paddingHorizontal: 12 },
  close: {
    minWidth: 58, minHeight: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 14, backgroundColor: colors.green,
  },
  closeLabel: { fontSize: 14, fontWeight: '700', color: colors.selectedText },
  heading: { fontSize: 22, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  typography: { marginBottom: 4 },
  group: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingVertical: 16, gap: 10 },
  label: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  sizeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  stepper: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.pdfBackground, borderRadius: 12,
  },
  step: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  smallA: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  largeA: { color: colors.ink, fontSize: 24, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  sizeValue: { color: colors.ink, fontSize: 16, fontVariant: ['tabular-nums'], minWidth: 36, textAlign: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 10,
    flexBasis: 90, flexGrow: 1, paddingHorizontal: 8, paddingVertical: 8, justifyContent: 'center',
  },
  selected: { backgroundColor: colors.green, borderColor: colors.green },
  choiceLabel: { color: colors.ink, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  selectedLabel: { color: colors.selectedText },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const useStyles = () => usePalette().night ? nightStyles : dayStyles;
