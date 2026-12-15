import { useState } from 'react';
import { Animated, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppearanceOptions, useAppAppearance } from './AppAppearance';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { hapticSelection } from './haptics';
import { columnOptions, optionalTabs, screenAnimationOptions, type HomeSettings } from './home-settings';
import { type Format } from './library';
import { ModalHeader } from './ModalHeader';
import { useNavigationFade, useModalSwipe } from './navigation-motion';
import { day, ePaper, night, usePalette } from './palette';
import privacy from './privacy.json';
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
            onPress={() => { hapticSelection(); select(option.value); }}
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
const pageAnimationOptions = [
  { value: 'slide', label: 'Slide' }, { value: 'fade', label: 'Fade' }, { value: 'none', label: 'None' },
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

type HomeChange = <K extends keyof HomeSettings>(key: K, value: HomeSettings[K]) => void;

const sections = [
  { title: 'Appearance', subtitle: 'App style, night mode, e-paper, and motion' },
  { title: 'Library', subtitle: 'Cover grid and reading progress' },
  { title: 'Reader', subtitle: 'Default page layout, gestures, and typography' },
  { title: 'Privacy policy', subtitle: 'Device storage, network access, and deleting data' },
] as const;

function SwitchRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const colors = usePalette();
  const styles = useStyles();
  return (
    <View style={styles.settingRow}>
      <Text accessible={false} importantForAccessibility="no" style={[styles.settingLabel, styles.switchLabel]}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={(next) => { hapticSelection(); onChange(next); }}
        trackColor={{ false: colors.raised, true: colors.accent }} />
    </View>
  );
}

function ReaderOptions({ settings, change, format }: { settings: ReadingSettings; change: Change; format?: Format }) {
  return (
    <>
      {format !== 'pdf' && <Typography settings={settings} change={change} />}
      {format !== undefined && <Choices title="Night mode" value={settings.appearance} options={appearanceOptions}
        select={(value) => change('appearance', value)} />}
      <Choices title="Reading layout" value={settings.layout} options={layoutOptions} select={(value) => change('layout', value)} />
      {format !== 'pdf' && <Choices title="EPUB swipe to turn pages" value={settings.swipe} options={swipeOptions}
        select={(value) => change('swipe', value)} />}
      {settings.layout === 'horizontal' && <Choices title="Tap to go forward" value={settings.tap} options={tapOptions}
        select={(value) => change('tap', value)} />}
      {format !== 'pdf' && settings.layout === 'horizontal' && <Choices title="Page turn animation"
        value={settings.pageAnimation} options={pageAnimationOptions}
        select={(value) => change('pageAnimation', value)} />}
    </>
  );
}

export function SettingsScreen({ settings, change, preferences, changePreference, close, format, reset, visible, reduceMotion }: {
  settings: ReadingSettings; change: Change; preferences: HomeSettings; changePreference: HomeChange;
  close: () => void; format?: Format; reset?: () => void; visible: boolean; reduceMotion: boolean;
}) {
  const styles = useStyles();
  const appearance = useAppAppearance();
  const sheet = format !== undefined;
  const [section, setSection] = useState<(typeof sections)[number]['title']>();
  const insets = useSafeAreaInsets();

  function goBack() {
    if (!sheet && section) setSection(undefined);
    else close();
  }

  const motion = useNavigationFade(section ? 1 : 0, reduceMotion || !visible);
  const swipe = useModalSwipe('back', goBack, visible);
  const content = (
    <ModalScrollView key={sheet ? 'book' : section ?? 'settings'} contentContainerStyle={styles.content}>
      {sheet ? <>
        <Text style={styles.scope}>Applies to this book</Text>
        <ReaderOptions settings={settings} change={change} format={format} />
        {reset && <Pressable accessibilityRole="button" onPress={reset} style={styles.reset}>
          <Text style={styles.resetLabel}>Reset to reading defaults</Text>
        </Pressable>}
      </> : section === 'Appearance' ? <>
        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.label}>App style</Text>
          <AppearanceOptions value={appearance.selection ?? 'classic'} onSelect={appearance.select} />
        </View>
        <SwitchRow label="E-paper mode" value={preferences.ePaper}
          onChange={(value) => changePreference('ePaper', value)} />
        <Text style={styles.subtitle}>Uses high-contrast colors and still page turns. Your reading layout returns when e-paper mode is off.</Text>
        <SwitchRow label="Reduce motion" value={preferences.reduceMotion}
          onChange={(value) => changePreference('reduceMotion', value)} />
        <Choices title="Screen transitions" value={preferences.screenAnimation} options={screenAnimationOptions}
          select={(value) => changePreference('screenAnimation', value)} />
        <Text style={styles.subtitle}>Turns off page and screen animations. The device’s setting also applies.</Text>
        <Choices title="Night mode" value={settings.appearance} options={appearanceOptions}
          select={(value) => change('appearance', value)} />
        <Text accessibilityRole="header" style={styles.subheading}>Navigation tabs</Text>
        {optionalTabs.map(({ id, label }) => (
          <SwitchRow key={id} label={`Show ${label} tab`} value={preferences[id]}
            onChange={(value) => changePreference(id, value)} />
        ))}
      </> : section === 'Library' ? <>
        <Choices title="Cover columns" value={preferences.columns} options={columnOptions}
          select={(value) => changePreference('columns', value)} />
        <SwitchRow label="Show reading progress on covers" value={preferences.coverProgress}
          onChange={(value) => changePreference('coverProgress', value)} />
      </> : section === 'Reader' ? <>
        <Text style={styles.scope}>Defaults for books you open for the first time</Text>
        <ReaderOptions settings={settings} change={change} />
      </> : section === 'Privacy policy' ? Object.entries(privacy).map(([heading, text]) => (
        <View key={heading} style={styles.group}>
          <Text accessibilityRole="header" style={styles.label}>{heading}</Text>
          <Text selectable style={styles.policy}>{text}</Text>
        </View>
      )) : sections.map(({ title, subtitle }) => (
        <Pressable key={title} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={subtitle}
          style={styles.category} onPress={() => setSection(title)}>
          <View style={styles.categoryCopy}>
            <Text style={styles.settingLabel}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
          <View style={styles.chevron} />
        </Pressable>
      ))}
    </ModalScrollView>
  );

  return (
    <EdgeModal visible={visible} onRequestClose={goBack} animationType={reduceMotion ? 'none' : 'fade'} transparent={sheet}>
      <View style={sheet ? styles.overlay : styles.screen}>
        {sheet && <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />}
        <View {...swipe} style={sheet ? styles.sheet : [styles.screen, { paddingTop: insets.top }]} accessibilityViewIsModal>
          <ModalHeader title={sheet ? 'Book settings' : section ?? 'Settings'} close={goBack} sheet={sheet} />
          {sheet ? content : <Animated.View style={[styles.sectionContent, motion]}>{content}</Animated.View>}
        </View>
      </View>
    </EdgeModal>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  sectionContent: { flex: 1, overflow: 'hidden' },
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
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 58, paddingVertical: 8 },
  settingLabel: { flexShrink: 1, color: colors.ink, fontSize: 16 },
  switchLabel: { flex: 1 },
  subheading: { ...actionText, color: colors.accent, paddingTop: 16, paddingBottom: 4 },
  category: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 66, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  categoryCopy: { flex: 1, gap: 4 },
  subtitle: { color: colors.muted, fontSize: 14 },
  policy: { color: colors.ink, fontSize: 16, lineHeight: 24 },
  chevron: { width: 8, height: 8, marginRight: 5, borderTopWidth: 2, borderRightWidth: 2,
    borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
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
const paperStyles = makeStyles(ePaper);
function useStyles() {
  const colors = usePalette();
  return colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
}
