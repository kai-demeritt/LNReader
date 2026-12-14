import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { ModalHeader } from './ModalHeader';
import { useModalSwipe } from './navigation-motion';
import { day, ePaper, night, usePalette } from './palette';
import {
  bundledSampleRepositoryUrl, importPluginRepository, importSampleRepository, officialPluginRepositoryUrl,
  pluginName, removePluginRepository, type PluginId, type PluginSettings, type RepositoryPlugin,
} from './plugin-repositories';
import { actionText, control, layout } from './ui';

const maxVisiblePlugins = 60;

export function PluginRepositoriesScreen({ state, onChange, onEnable, onDisable, onBrowse, close, reduceMotion }: {
  state: PluginSettings;
  onChange: (state: PluginSettings) => void;
  onEnable: (id: PluginId, repositoryUrl: string) => Promise<void>;
  onDisable: (id: PluginId) => void;
  onBrowse: (id: PluginId) => void;
  close: () => void;
  reduceMotion: boolean;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, left, right } = useSafeAreaInsets();
  const [url, setUrl] = useState('');
  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState<string>('English');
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

  const available = useMemo(() => {
    const map = new Map<string, RepositoryPlugin & { repositoryUrl: string }>();
    for (const repo of state.repositories) {
      for (const plugin of repo.plugins) {
        map.set(plugin.id, { ...plugin, repositoryUrl: repo.url });
      }
    }
    const catalogRepos = state.repositories.flatMap(({ url: repoUrl, plugins }) =>
      plugins.filter(({ id, catalogUrl }) => id === 'royalroad' && catalogUrl)
        .map((plugin) => ({ ...plugin, repositoryUrl: repoUrl })),
    );
    const preferred = catalogRepos.find(({ repositoryUrl }) => repositoryUrl === state.royalRoadCatalog?.repositoryUrl)
      ?? catalogRepos.at(-1);
    if (preferred) map.set('royalroad', preferred);
    return map;
  }, [state.repositories, state.royalRoadCatalog]);

  const languages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const plugin of available.values()) {
      counts.set(plugin.lang, (counts.get(plugin.lang) ?? 0) + 1);
    }
    return ['All', ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([lang]) => lang)];
  }, [available]);

  const activeLanguage = languages.includes(language) ? language : 'All';

  const allPluginIds = useMemo(
    () => [...new Set([...state.enabled, ...available.keys()])],
    [available, state.enabled],
  );

  const filteredIds = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allPluginIds.filter((id) => {
      const enabled = state.enabled.includes(id);
      const plugin = available.get(id);
      if (enabled && !term && activeLanguage === 'All') return true;
      if (term) {
        const name = (plugin?.name ?? pluginName(id, state)).toLowerCase();
        const site = (plugin?.site ?? '').toLowerCase();
        if (!name.includes(term) && !id.toLowerCase().includes(term) && !site.includes(term)) return false;
      }
      if (activeLanguage !== 'All' && !enabled && plugin?.lang !== activeLanguage) return false;
      return true;
    }).sort((a, b) => {
      const aEnabled = state.enabled.includes(a) ? 0 : 1;
      const bEnabled = state.enabled.includes(b) ? 0 : 1;
      if (aEnabled !== bEnabled) return aEnabled - bEnabled;
      return (available.get(a)?.name ?? pluginName(a, state)).localeCompare(
        available.get(b)?.name ?? pluginName(b, state),
      );
    });
  }, [activeLanguage, allPluginIds, available, search, state]);

  const visibleIds = filteredIds.slice(0, maxVisiblePlugins);
  const hasOfficial = state.repositories.some((repository) => repository.url === officialPluginRepositoryUrl);
  const hasSamples = state.repositories.some((repository) => repository.url === bundledSampleRepositoryUrl);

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
            {!hasOfficial && button('Import LNReader repository', async () => {
              onChange(await importPluginRepository(officialPluginRepositoryUrl));
            })}
            {!hasSamples && button('Import sample repository', () => onChange(importSampleRepository()))}
          </View>
          {busy && <ActivityIndicator accessibilityLabel="Updating repositories" color={colors.accent} />}
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

          {allPluginIds.length > 0 && <>
            <Text accessibilityRole="header" style={styles.title}>
              Sources ({allPluginIds.length})
            </Text>
            {allPluginIds.length > 5 && <>
              <TextInput accessibilityLabel="Filter plugins" value={search} onChangeText={setSearch}
                style={styles.input} autoCapitalize="none" autoCorrect={false} editable={!busy}
                placeholder="Search plugins by name or site" placeholderTextColor={colors.muted} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {languages.slice(0, 12).map((lang) => {
                  const selected = lang === activeLanguage;
                  return (
                    <FeedbackPressable key={lang} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                      onPress={() => setLanguage(lang)} style={[styles.pill, selected && styles.pillSelected]}>
                      <Text style={[styles.pillText, selected && styles.pillTextSelected]}>{lang}</Text>
                    </FeedbackPressable>
                  );
                })}
              </ScrollView>
            </>}
          </>}

          {visibleIds.map((id) => {
            const plugin = available.get(id);
            const enabled = state.enabled.includes(id);
            const installed = state.installed?.[id];
            const royalRoadCatalog = state.royalRoadCatalog;
            const needsCatalogConnection = id === 'royalroad' && !!plugin?.catalogUrl
              && royalRoadCatalog?.catalog.url !== plugin.catalogUrl;
            const hasUpdate = enabled && plugin && installed && installed.version !== plugin.version;
            const name = plugin?.name ?? pluginName(id, state);
            return <View key={id} style={styles.row}>
              <Text style={styles.title}>{name}</Text>
              <Text style={styles.secondary}>
                {id === 'royalroad'
                  ? royalRoadCatalog?.catalog.name ?? (plugin?.catalogUrl ? 'Chapter catalog included' : plugin?.site ?? 'Royal Road')
                  : id === 'lnreader-samples'
                    ? 'Read an original sample story'
                    : [plugin?.lang, plugin?.site].filter(Boolean).join(' · ')}
              </Text>
              {plugin && (
                <Text style={styles.secondary}>
                  {hasUpdate
                    ? `Installed ${installed.version} · Update ${plugin.version} available`
                    : `Version ${plugin.version}`}
                </Text>
              )}
              <View style={styles.actions}>
                {enabled ? <>
                  {needsCatalogConnection && plugin
                    ? button('Connect repository catalog', () => onEnable(id, plugin.repositoryUrl), true)
                    : hasUpdate && plugin
                      ? button('Update plugin', () => onEnable(id, plugin.repositoryUrl), true)
                      : button(`Browse ${name}`, () => onBrowse(id), true)}
                  {button('Disable', () => onDisable(id))}
                </> : plugin && button('Enable', () => onEnable(id, plugin.repositoryUrl), true)}
              </View>
            </View>;
          })}

          {filteredIds.length > maxVisiblePlugins && (
            <Text style={styles.secondary}>
              Showing {maxVisiblePlugins} of {filteredIds.length} matching plugins. Search to narrow results.
            </Text>
          )}

          {state.repositories.map((repository) => (
            <View key={repository.url} style={styles.row}>
              <Text style={styles.title}>
                {repository.url === bundledSampleRepositoryUrl
                  ? 'Sample repository'
                  : repository.url === officialPluginRepositoryUrl
                    ? 'LNReader official repository'
                    : 'Imported repository'}
              </Text>
              {repository.url !== bundledSampleRepositoryUrl && (
                <Text selectable style={styles.secondary}>{repository.url}</Text>
              )}
              <Text style={styles.secondary}>{repository.plugins.length} plugins in index</Text>
              <View style={styles.actions}>
                {button('Refresh repository', async () => {
                  onChange(repository.url === bundledSampleRepositoryUrl
                    ? importSampleRepository()
                    : await importPluginRepository(repository.url));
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
  filterRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
  pill: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center',
    backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  pillSelected: { backgroundColor: colors.indicator, borderColor: colors.indicator },
  pillText: { ...actionText, color: colors.muted },
  pillTextSelected: { color: colors.onIndicator, fontWeight: '700' },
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
