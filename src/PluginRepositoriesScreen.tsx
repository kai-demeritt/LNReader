import { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { ModalHeader } from './ModalHeader';
import { useModalSwipe } from './navigation-motion';
import { day, ePaper, night, usePalette } from './palette';
import {
  importPluginRepository, importSampleRepository, pluginName, removePluginRepository, bundledSampleRepositoryUrl,
  type PluginId, type PluginSettings,
} from './plugin-repositories';
import { actionText, control, layout } from './ui';

export function PluginRepositoriesScreen({ state, onChange, onEnable, onDisable, onBrowse, close, reduceMotion }: {
  state: PluginSettings;
  onChange: (state: PluginSettings) => void;
  onEnable: (id: PluginId) => void;
  onDisable: (id: PluginId) => void;
  onBrowse: (id: PluginId) => void;
  close: () => void;
  reduceMotion: boolean;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, left, right } = useSafeAreaInsets();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const working = useRef(false);

  function goBack() {
    if (!working.current) close();
  }

  const swipe = useModalSwipe('back', goBack, !busy);

  async function run(work: () => void | Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the plugin repository.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function button(label: string, action: () => void | Promise<void>, primary = false, disabled = false) {
    return (
      <FeedbackPressable accessibilityRole="button" disabled={busy || disabled}
        onPress={() => void run(action)} style={[styles.button, primary && styles.primary, (busy || disabled) && styles.disabled]}>
        <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
      </FeedbackPressable>
    );
  }

  const available = new Map(state.repositories.flatMap(({ plugins }) => plugins.map((plugin) => [plugin.id, plugin] as const)));

  return (
    <EdgeModal onRequestClose={goBack} animationType={reduceMotion ? 'none' : 'fade'}>
      <KeyboardAvoidingView {...swipe} style={[styles.screen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ModalHeader title="Plugin repositories" close={goBack} disabled={busy} />
        <ModalScrollView contentContainerStyle={styles.content}>
          <TextInput accessibilityLabel="LNReader plugin repository URL" value={url} onChangeText={setUrl}
            style={styles.input} keyboardType="url" autoCapitalize="none" autoCorrect={false} editable={!busy}
            placeholder="https://example.org/plugins.min.json" placeholderTextColor={colors.muted} />
          <View style={styles.actions}>
            {button('Import repository', async () => {
              onChange(await importPluginRepository(url));
              setUrl('');
              Keyboard.dismiss();
            }, true, !url.trim())}
            {!state.repositories.some((repository) => repository.url === bundledSampleRepositoryUrl) &&
              button('Import sample repository', () => onChange(importSampleRepository()))}
          </View>
          {busy && <ActivityIndicator accessibilityLabel="Updating repositories" color={colors.accent} />}
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {(available.size > 0 || state.enabled.length > 0) &&
            <Text accessibilityRole="header" style={styles.title}>Sources</Text>}
          {[...new Set([...available.keys(), ...state.enabled])].map((id) => {
            const plugin = available.get(id);
            const enabled = state.enabled.includes(id);
            const name = pluginName(id);
            return <View key={id} style={styles.row}>
              <Text style={styles.title}>{name}</Text>
              <Text style={styles.secondary}>{id === 'royalroad' ? 'Chapter catalog and RSS settings' : 'Read an original sample story'}</Text>
              {plugin && <Text style={styles.secondary}>Repository version {plugin.version}</Text>}
              <View style={styles.actions}>
                {enabled ? <>
                  {button(id === 'royalroad' ? 'Configure Royal Road' : `Browse ${name}`, () => onBrowse(id), true)}
                  {button(`Disable ${name}`, () => onDisable(id))}
                </> : button(`Enable ${name}`, () => onEnable(id), true)}
              </View>
            </View>;
          })}
          {state.repositories.map((repository) => (
            <View key={repository.url} style={styles.row}>
              <Text style={styles.title}>{repository.url === bundledSampleRepositoryUrl ? 'Sample repository' : 'Imported repository'}</Text>
              {repository.url !== bundledSampleRepositoryUrl && <Text selectable style={styles.secondary}>{repository.url}</Text>}
              {repository.unsupported > 0 && <Text style={styles.secondary}>
                {repository.unsupported} entries require adapters unavailable in this app.
              </Text>}
              <View style={styles.actions}>
                {button('Refresh repository', async () => {
                  onChange(repository.url === bundledSampleRepositoryUrl ? importSampleRepository() : await importPluginRepository(repository.url));
                })}
                {button('Remove repository', () => onChange(removePluginRepository(repository.url)))}
              </View>
            </View>
          ))}
        </ModalScrollView>
      </KeyboardAvoidingView>
    </EdgeModal>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', paddingHorizontal: layout.gutter, gap: 12 },
  input: { ...control, borderWidth: 1, borderColor: colors.border, borderRadius: layout.controlRadius,
    paddingHorizontal: layout.gutter, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { ...control, paddingHorizontal: 12, backgroundColor: colors.surface },
  buttonText: { ...actionText, color: colors.accent },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.paper },
  disabled: { opacity: 0.5 },
  title: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  secondary: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  error: { color: colors.error, fontSize: 14 },
  row: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 12, gap: 8 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const paperStyles = makeStyles(ePaper);
