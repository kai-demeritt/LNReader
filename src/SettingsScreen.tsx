import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { day, night, usePalette } from './palette';
import { type ReadingSettings } from './reading-settings';

type Option<T> = { value: T; label: string };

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
  { value: 'left', label: 'Left edge' }, { value: 'right', label: 'Right edge' }, { value: 'off', label: 'Tap off' },
] as const;

export function SettingsScreen({ settings, change, close }: {
  settings: ReadingSettings;
  change: <K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) => void;
  close: () => void;
}) {
  const styles = useStyles();
  return (
    <Modal onRequestClose={close} animationType="slide">
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable accessibilityRole="button" onPress={close} style={styles.close}>
            <Text style={styles.closeLabel}>Done</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.heading}>Reading settings</Text>
          <Choices title="Night mode" value={settings.appearance} options={appearanceOptions} select={(value) => change('appearance', value)} />
          <Choices title="Reading layout" value={settings.layout} options={layoutOptions} select={(value) => change('layout', value)} />
          <Choices title="EPUB swipe to turn pages" value={settings.swipe} options={swipeOptions} select={(value) => change('swipe', value)} />
          <Choices title="EPUB tap to turn pages" value={settings.tap} options={tapOptions} select={(value) => change('tap', value)} />
          <Text style={styles.help}>Use the opposite direction or edge to go back. {settings.layout === 'horizontal'
            ? 'Previous and Next turn EPUB pages.' : 'Previous and Next jump between EPUB sections.'}</Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: 24 },
  close: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  closeLabel: { fontSize: 16, fontWeight: '700', color: colors.green },
  heading: { fontSize: 32, fontWeight: '700', color: colors.ink, marginBottom: 12 },
  group: { borderTopWidth: 1, borderColor: colors.border, paddingVertical: 20, gap: 12 },
  label: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 11,
    paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 7 },
  selected: { backgroundColor: colors.green, borderColor: colors.green },
  choiceLabel: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  selectedLabel: { color: colors.selectedText },
  help: { color: colors.muted, fontSize: 14, lineHeight: 21 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const useStyles = () => usePalette().night ? nightStyles : dayStyles;
