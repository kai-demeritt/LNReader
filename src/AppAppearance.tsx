import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { AccessibilityInfo, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { Icon } from './Icon';
import { usePalette } from './palette';
import { saveSetting, setting } from './reader-state';
import { actionText, control, layout } from './ui';

export type AppStyle = 'classic' | 'glass';
const appearanceKey = 'app:appearance';

type Appearance = {
  selection?: AppStyle;
  select: (style: AppStyle) => void;
  nativeGlass: boolean;
  reduceTransparency: boolean;
};

const AppearanceContext = createContext<Appearance>({
  selection: 'classic', select: () => undefined, nativeGlass: false, reduceTransparency: false,
});

export function AppAppearanceProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<AppStyle | undefined>(() => {
    const stored = setting(appearanceKey);
    return stored === 'classic' || stored === 'glass' ? stored : undefined;
  });
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const nativeGlass = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let active = true;
    const subscription = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduceTransparency);
    void AccessibilityInfo.isReduceTransparencyEnabled().then((enabled) => {
      if (active) setReduceTransparency(enabled);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  function select(style: AppStyle) {
    saveSetting(appearanceKey, style);
    setSelection(style);
  }

  return <AppearanceContext.Provider value={{ selection, select, nativeGlass, reduceTransparency }}>
    {children}
  </AppearanceContext.Provider>;
}

export function useAppAppearance() {
  return useContext(AppearanceContext);
}

export function GlassBackdrop({ radius, dense = false }: { radius: number; dense?: boolean }) {
  const colors = usePalette();
  const { nativeGlass, reduceTransparency } = useAppAppearance();
  const border = colors.night ? '#ffffff36' : '#ffffffb3';
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[StyleSheet.absoluteFill, { borderRadius: radius }]}>
    {nativeGlass && !reduceTransparency
      ? <GlassView glassEffectStyle="regular" colorScheme={colors.night ? 'dark' : 'light'}
        tintColor={colors.night ? (dense ? '#202538c7' : '#1f284052') : (dense ? '#eef0fbd1' : '#d8deff40')}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]} />
      : <View style={[StyleSheet.absoluteFill, {
        borderRadius: radius, borderColor: reduceTransparency ? colors.border : border,
        borderWidth: StyleSheet.hairlineWidth, backgroundColor: reduceTransparency || dense ? colors.surface
          : colors.night ? '#262a3deb' : '#e7eaffeb',
      }]} />}
  </View>;
}

const appearanceOptions = [
  { value: 'classic', label: 'Classic', description: 'Solid controls and a full-width tab bar.' },
  { value: 'glass', label: 'Liquid Glass', description: 'Translucent controls and a floating tab bar.' },
] as const;

function StylePreview({ mode }: { mode: AppStyle }) {
  const colors = usePalette();
  const glass = mode === 'glass';
  return <View accessible={false} importantForAccessibility="no-hide-descendants"
    style={[styles.preview, { backgroundColor: colors.paper, borderColor: colors.border }]}>
    <View style={styles.previewShelves}>
      <View style={[styles.previewBook, { backgroundColor: colors.accent }]} />
      <View style={[styles.previewBook, { backgroundColor: colors.indicator }]} />
    </View>
    <View style={[styles.previewTabs, glass && styles.previewGlassTabs, !glass && { backgroundColor: colors.surface }]}>
      {glass && <GlassBackdrop radius={12} />}
      <View style={[styles.previewDot, { backgroundColor: colors.accent }]} />
      <View style={[styles.previewDot, { backgroundColor: colors.muted }]} />
      <View style={[styles.previewDot, { backgroundColor: colors.muted }]} />
    </View>
  </View>;
}

export function AppearanceOptions({ value, onSelect, compact = false, wide = false, livePreview = false }: {
  value: AppStyle; onSelect: (mode: AppStyle) => void; compact?: boolean; wide?: boolean; livePreview?: boolean;
}) {
  const colors = usePalette();
  const { nativeGlass } = useAppAppearance();
  const glass = livePreview && value === 'glass';
  return <View style={[styles.options, wide && styles.wideOptions]}>
    {appearanceOptions.map(({ value: mode, label, description }) => {
      const selected = value === mode;
      return <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: selected }}
        accessibilityLabel={label} accessibilityHint={description} onPress={() => onSelect(mode)}
        style={[styles.option, compact && styles.compactOption, wide && styles.wideOption, glass && styles.glassOption, {
          backgroundColor: glass ? 'transparent' : selected ? colors.indicator : colors.surface,
          borderColor: selected ? colors.accent : colors.border,
        }]}>
        {glass && <GlassBackdrop radius={28} />}
        {!compact && <StylePreview mode={mode} />}
        <View style={styles.optionCopy}>
          <Text style={[styles.optionTitle, { color: colors.ink }]}>{label}</Text>
          <Text style={[styles.copy, { color: colors.muted }]}>{description}</Text>
          {mode === 'glass' && !nativeGlass && <Text style={[styles.copy, { color: colors.muted }]}>Uses a tinted finish on this device.</Text>}
        </View>
        <View style={[styles.radio, { borderColor: selected ? colors.accent : colors.border }]}>
          {selected && <View style={[styles.radioCenter, { backgroundColor: colors.accent }]} />}
        </View>
      </Pressable>;
    })}
  </View>;
}

export function AppearanceSetup() {
  const colors = usePalette();
  const { select } = useAppAppearance();
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { height, width, fontScale } = useWindowDimensions();
  const [preview, setPreview] = useState<AppStyle>('classic');
  const glass = preview === 'glass';
  const compact = height - top - bottom < 620 * Math.min(fontScale, 1.3);
  const wide = compact && width - left - right >= 580;
  return <EdgeModal onRequestClose={() => select(preview)} animationType="none">
    <View style={[styles.screen, { backgroundColor: glass ? colors.surface : colors.paper,
      paddingTop: top, paddingLeft: left, paddingRight: right }]}>
      {glass && <View pointerEvents="none" style={[styles.glassCanvas, { backgroundColor: colors.indicator }]} />}
      <ModalScrollView scrollEnabled={false} bounces={false} showsVerticalScrollIndicator={false}
        style={styles.screen} contentContainerStyle={[styles.setupContent, compact && styles.compactSetup]}>
        {!compact && <View style={[styles.mark, { backgroundColor: glass ? 'transparent' : colors.indicator }]}>
          {glass && <GlassBackdrop radius={18} />}
          <Icon name="library" color={colors.onIndicator} />
        </View>}
        <Text accessibilityRole="header" style={[styles.title, compact && styles.compactTitle, { color: colors.ink }]}>Choose your look</Text>
        <Text style={[styles.intro, compact && styles.compactIntro, { color: colors.muted }]}>You can switch styles anytime in Settings.</Text>
        <AppearanceOptions value={preview} onSelect={setPreview} livePreview compact={compact} wide={wide} />
        <Pressable accessibilityRole="button" onPress={() => select(preview)}
          style={[styles.continue, compact && styles.compactContinue, glass && styles.glassContinue,
            { backgroundColor: glass ? 'transparent' : colors.accent, borderColor: colors.accent }]}>
          {glass && <GlassBackdrop radius={25} dense />}
          <Text style={[actionText, { color: glass ? colors.accent : colors.selectedText }]}>Continue</Text>
        </Pressable>
      </ModalScrollView>
    </View>
  </EdgeModal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  setupContent: { alignSelf: 'center', width: '100%', maxWidth: 640, paddingHorizontal: layout.gutter, paddingTop: 36 },
  compactSetup: { paddingTop: 8 },
  glassCanvas: { position: 'absolute', width: '155%', height: '77%', top: '-12%', right: '-45%',
    borderBottomLeftRadius: 360, borderBottomRightRadius: 220, opacity: 0.58, transform: [{ rotate: '-11deg' }] },
  mark: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  title: { fontSize: 34, fontWeight: '700', letterSpacing: -0.7 },
  compactTitle: { fontSize: 27 },
  intro: { fontSize: 16, lineHeight: 24, marginTop: 8, marginBottom: 26 },
  compactIntro: { marginTop: 4, marginBottom: 12 },
  options: { gap: 12 },
  wideOptions: { flexDirection: 'row' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, borderWidth: 1,
    paddingHorizontal: 12, paddingVertical: 14 },
  compactOption: { paddingVertical: 10 },
  wideOption: { flex: 1 },
  glassOption: { borderRadius: 28 },
  preview: { width: 76, height: 82, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  previewShelves: { flexDirection: 'row', gap: 5, padding: 8 },
  previewBook: { flex: 1, height: 55, borderRadius: 5 },
  previewTabs: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-evenly', height: 21 },
  previewGlassTabs: { bottom: 5, left: 4, right: 4 },
  previewDot: { width: 5, height: 5, borderRadius: 3 },
  optionCopy: { flex: 1, gap: 5 },
  optionTitle: { fontSize: 17, fontWeight: '700' },
  copy: { fontSize: 13, lineHeight: 18 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioCenter: { width: 9, height: 9, borderRadius: 5 },
  continue: { ...control, borderRadius: 18, marginTop: 26 },
  compactContinue: { marginTop: 12 },
  glassContinue: { width: '90%', alignSelf: 'center', borderRadius: 25, borderWidth: StyleSheet.hairlineWidth },
});
