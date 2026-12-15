import { memo, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { URL } from 'react-native-url-polyfill';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { hapticImpact, hapticSelection, hapticSuccess } from './haptics';
import { ModalHeader } from './ModalHeader';
import { useModalSwipe } from './navigation-motion';
import { day, ePaper, night, usePalette } from './palette';
import {
  bundledSampleRepositoryUrl, importPluginRepository, officialPluginRepositoryUrl, pluginName, removePluginRepository,
  type PluginId, type PluginRepository, type PluginSettings, type RepositoryPlugin,
} from './plugin-repositories';
import { externalPlugins } from './plugin-runtime';
import { actionText, control, layout } from './ui';

const PluginRow = memo(function PluginRow({
  plugin, enabled, installedVersion, busy, onEnable, onDisable, onBrowse, styles,
}: {
  plugin: RepositoryPlugin;
  enabled: boolean;
  installedVersion?: string;
  busy: boolean;
  onEnable: () => void;
  onDisable: () => void;
  onBrowse: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const hasUpdate = enabled && installedVersion && installedVersion !== plugin.version;
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{plugin.name}</Text>
      <Text style={styles.secondary}>{[plugin.lang, plugin.site].filter(Boolean).join(' · ')}</Text>
      <Text style={styles.secondary}>
        {hasUpdate
          ? `Installed ${installedVersion} · Update ${plugin.version} available`
          : `Version ${plugin.version}`}
      </Text>
      <View style={styles.actions}>
        {enabled ? <>
          <FeedbackPressable accessibilityRole="button" disabled={busy}
            onPress={hasUpdate ? onEnable : onBrowse}
            style={[styles.button, styles.primary, busy && styles.disabled]}>
            <Text style={[styles.buttonText, styles.primaryText]}>{hasUpdate ? 'Update' : 'Browse'}</Text>
          </FeedbackPressable>
          <FeedbackPressable accessibilityRole="button" disabled={busy}
            onPress={onDisable} style={[styles.button, busy && styles.disabled]}>
            <Text style={styles.buttonText}>Disable</Text>
          </FeedbackPressable>
        </> : (
          <FeedbackPressable accessibilityRole="button" disabled={busy}
            onPress={onEnable} style={[styles.button, styles.primary, busy && styles.disabled]}>
            <Text style={[styles.buttonText, styles.primaryText]}>Enable</Text>
          </FeedbackPressable>
        )}
      </View>
    </View>
  );
});

function RepositoryModal({
  repository, state, busy, error, onRun, onChange, onEnable, onDisable, onBrowse, close, reduceMotion,
}: {
  repository: PluginRepository;
  state: PluginSettings;
  busy: boolean;
  error?: string;
  onRun: (work: () => void | Promise<void>) => Promise<void>;
  onChange: (state: PluginSettings) => void;
  onEnable: (id: PluginId, repositoryUrl: string) => Promise<void>;
  onDisable: (id: PluginId) => void;
  onBrowse: (id: PluginId) => void;
  close: () => void;
  reduceMotion: boolean;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, bottom, left, right } = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState('English');
  const swipe = useModalSwipe('back', () => { if (!busy) close(); }, !busy);

  const languages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const plugin of repository.plugins) {
      counts.set(plugin.lang, (counts.get(plugin.lang) ?? 0) + 1);
    }
    return ['All', ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([lang]) => lang)];
  }, [repository.plugins]);

  const activeLanguage = languages.includes(language) ? language : 'All';

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return repository.plugins.filter((plugin) => {
      if (term) {
        const hay = `${plugin.name} ${plugin.id} ${plugin.site}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      if (activeLanguage !== 'All' && plugin.lang !== activeLanguage) return false;
      return true;
    }).sort((a, b) => {
      const aEnabled = state.enabled.includes(a.id) ? 0 : 1;
      const bEnabled = state.enabled.includes(b.id) ? 0 : 1;
      if (aEnabled !== bEnabled) return aEnabled - bEnabled;
      return a.name.localeCompare(b.name);
    });
  }, [activeLanguage, repository.plugins, search, state.enabled]);

  const repoTitle = repository.url === officialPluginRepositoryUrl ? 'LNReader repository' : 'Imported repository';

  function confirmInstall(plugin: RepositoryPlugin) {
    const install = () => void onRun(async () => {
      await onEnable(plugin.id, repository.url);
      hapticSuccess();
    });
    if (repository.url === bundledSampleRepositoryUrl) return install();
    const action = state.enabled.includes(plugin.id) ? 'Update' : 'Enable';
    const origin = new URL(plugin.url).origin;
    Alert.alert(
      `${action} source?`,
      `Code from ${origin} will run inside LNReader without a sandbox. It can access app data and send network requests. Only continue if you trust this publisher.\n\n${plugin.name} · ${plugin.version}`,
      [{ text: 'Cancel', style: 'cancel' }, { text: action, onPress: install }],
    );
  }

  function button(label: string, action: () => void | Promise<void>, primary = false) {
    return (
      <FeedbackPressable accessibilityRole="button" disabled={busy}
        onPress={() => void onRun(action)} style={[styles.button, primary && styles.primary, busy && styles.disabled]}>
        <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
      </FeedbackPressable>
    );
  }

  return (
    <EdgeModal onRequestClose={() => { if (!busy) close(); }} animationType={reduceMotion ? 'none' : 'fade'}>
      <View {...swipe} style={[styles.modalScreen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>
        <ModalHeader title={repoTitle} close={() => { if (!busy) close(); }} disabled={busy} />
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.modalContent, { paddingBottom: 24 + bottom }]}
          initialNumToRender={12}
          maxToRenderPerBatch={14}
          windowSize={5}
          removeClippedSubviews
          ListHeaderComponent={
            <View style={styles.modalHeader}>
              <Text selectable style={styles.secondary}>{repository.url}</Text>
              <View style={styles.actions}>
                {button('Refresh repository', async () => {
                  onChange(await importPluginRepository(repository.url));
                })}
                {button('Remove repository', () => {
                  onChange(removePluginRepository(repository.url));
                  close();
                })}
              </View>
              <TextInput accessibilityLabel="Search repository sources" value={search} onChangeText={setSearch}
                style={styles.input} autoCapitalize="none" autoCorrect={false} editable={!busy}
                placeholder="Search sources by name or site" placeholderTextColor={colors.muted} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false}
                style={styles.edgeBleed} contentContainerStyle={styles.filterRowBleed}>
                {languages.slice(0, 12).map((lang) => {
                  const selected = lang === activeLanguage;
                  return (
                    <FeedbackPressable key={lang} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                      onPress={() => { hapticSelection(); setLanguage(lang); }}
                      style={[styles.pill, selected && styles.pillSelected]}>
                      <Text style={[styles.pillText, selected && styles.pillTextSelected]}>{lang}</Text>
                    </FeedbackPressable>
                  );
                })}
              </ScrollView>
              {busy && <ActivityIndicator accessibilityLabel="Updating source" color={colors.accent} />}
              {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
              <Text style={styles.secondary}>{filtered.length} sources</Text>
            </View>
          }
          renderItem={({ item: plugin }) => (
            <PluginRow
              plugin={plugin}
              enabled={state.enabled.includes(plugin.id)}
              installedVersion={state.installed?.[plugin.id]?.version}
              busy={busy}
              onEnable={() => confirmInstall(plugin)}
              onDisable={() => void onRun(() => {
                hapticSelection();
                onDisable(plugin.id);
              })}
              onBrowse={() => { close(); onBrowse(plugin.id); }}
              styles={styles}
            />
          )}
        />
      </View>
    </EdgeModal>
  );
}

export function ExtensionsCatalog({
  state, onChange, onEnable, onDisable, onBrowse,
  kavitaInstalled, kavitaServer, onInstallKavita, onUninstallKavita, onConfigureKavita, onBrowseKavita, reduceMotion,
}: {
  state: PluginSettings;
  onChange: (state: PluginSettings) => void;
  onEnable: (id: PluginId, repositoryUrl: string) => Promise<void>;
  onDisable: (id: PluginId) => void;
  onBrowse: (id: PluginId) => void;
  kavitaInstalled: boolean;
  kavitaServer?: string;
  onInstallKavita: () => void;
  onUninstallKavita: () => Promise<void>;
  onConfigureKavita: () => void;
  onBrowseKavita: () => void;
  reduceMotion: boolean;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const [url, setUrl] = useState('');
  const [openRepoUrl, setOpenRepoUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const working = useRef(false);

  async function run(work: () => void | Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update extensions.');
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
    return map;
  }, [state.repositories]);

  const hasOfficial = state.repositories.some((repository) => repository.url === officialPluginRepositoryUrl);
  const openRepo = state.repositories.find((repository) => repository.url === openRepoUrl);

  return (
    <View style={styles.section}>
      {!state.enabled.includes('lnreader-samples') && <View style={styles.row}>
        <Text style={styles.title}>LNReader Samples</Text>
        <Text style={styles.secondary}>Try The Lantern at Low Tide offline. Two chapters are included.</Text>
        <View style={styles.actions}>
          {button('Enable sample', () => onEnable('lnreader-samples', bundledSampleRepositoryUrl), true)}
        </View>
      </View>}
      {state.enabled.length > 0 && <>
        <Text accessibilityRole="header" style={styles.sectionHeader}>Enabled sources</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          style={styles.edgeBleed} contentContainerStyle={styles.carouselBleed}>
          {state.enabled.map((id) => {
            const plugin = available.get(id);
            const name = plugin?.name ?? pluginName(id, state);
            return (
              <View key={id} style={styles.carouselCard}>
                <Text numberOfLines={1} style={styles.title}>{name}</Text>
                <Text numberOfLines={1} style={styles.secondary}>{plugin?.lang ?? 'Plugin'}</Text>
                <View style={styles.actions}>
                  {button('Browse', () => onBrowse(id), true)}
                  {button('Disable', () => onDisable(id))}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </>}

      {externalPlugins && <>
        <Text accessibilityRole="header" style={styles.sectionHeader}>Repositories</Text>
        <Text style={styles.secondary}>Only enable sources you trust. Plugins run code inside the app.</Text>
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
        </View>
        {busy && <ActivityIndicator accessibilityLabel="Updating extensions" color={colors.accent} />}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

        {state.repositories.filter((repo) => repo.url !== bundledSampleRepositoryUrl).map((repository) => {
          const repoTitle = repository.url === officialPluginRepositoryUrl
            ? 'LNReader repository'
            : 'Imported repository';
          const preview = repository.plugins.slice(0, 12);
          return (
            <View key={repository.url} style={styles.repoSection}>
              <FeedbackPressable accessibilityRole="button" accessibilityLabel={`Open ${repoTitle}`}
                hitSlop={8}
                onPress={() => { hapticImpact('light'); setOpenRepoUrl(repository.url); }} style={styles.repoHeader}>
                <View style={styles.copy}>
                  <Text style={styles.title}>{repoTitle}</Text>
                  <Text style={styles.secondary}>{repository.plugins.length} sources available</Text>
                </View>
                <View style={styles.chevron} />
              </FeedbackPressable>
              {preview.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}
                  style={styles.edgeBleed} contentContainerStyle={styles.carouselBleed}>
                  {preview.map((plugin) => {
                    const enabled = state.enabled.includes(plugin.id);
                    return (
                      <FeedbackPressable key={plugin.id} accessibilityRole="button"
                        onPress={() => { hapticImpact('light'); setOpenRepoUrl(repository.url); }} style={styles.previewCard}>
                        <Text numberOfLines={1} style={styles.title}>{plugin.name}</Text>
                        <Text numberOfLines={1} style={styles.secondary}>{plugin.lang}</Text>
                        <Text style={[styles.badge, enabled && styles.badgeActive]}>
                          {enabled ? 'Enabled' : `v${plugin.version}`}
                        </Text>
                      </FeedbackPressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          );
        })}
      </>}
      {!externalPlugins && error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Text accessibilityRole="header" style={[styles.sectionHeader, styles.spacedHeader]}>Kavita</Text>
      <View style={styles.row}>
        <Text style={styles.title}>Kavita</Text>
        <Text style={styles.secondary}>
          {kavitaInstalled
            ? kavitaServer ? `Connected to ${kavitaServer}` : 'Installed · Connect your Kavita server'
            : 'Self-hosted EPUB library · Install to configure and browse'}
        </Text>
        <View style={styles.actions}>
          {kavitaInstalled ? <>
            {kavitaServer && button('Browse Kavita', onBrowseKavita, true)}
            {button(kavitaServer ? 'Configure' : 'Connect server', onConfigureKavita, !kavitaServer)}
            {button('Uninstall', onUninstallKavita)}
          </> : button('Install', onInstallKavita, true)}
        </View>
      </View>

      {externalPlugins && openRepo && (
        <RepositoryModal
          repository={openRepo}
          state={state}
          busy={busy}
          error={error}
          onRun={run}
          onChange={onChange}
          onEnable={onEnable}
          onDisable={onDisable}
          onBrowse={onBrowse}
          close={() => setOpenRepoUrl(undefined)}
          reduceMotion={reduceMotion}
        />
      )}
    </View>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  section: { gap: 12 },
  modalScreen: { flex: 1, backgroundColor: colors.paper },
  modalContent: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', paddingHorizontal: layout.gutter, gap: 12 },
  modalHeader: { gap: 10, paddingTop: 8, paddingBottom: 4 },
  sectionHeader: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  spacedHeader: { marginTop: 8 },
  input: { ...control, borderWidth: 1, borderColor: colors.border, borderRadius: 10,
    paddingHorizontal: 14, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  edgeBleed: { marginHorizontal: -layout.gutter },
  filterRowBleed: { paddingHorizontal: layout.gutter, gap: 6, paddingVertical: 2 },
  carouselBleed: { paddingHorizontal: layout.gutter, gap: 10, paddingVertical: 2 },
  carouselCard: { width: 176, padding: 12, borderRadius: 12, backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 8 },
  previewCard: { width: 144, padding: 12, borderRadius: 12, backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 4 },
  badge: { fontSize: 12, fontWeight: '600', color: colors.muted, marginTop: 4 },
  badgeActive: { color: colors.accent },
  repoSection: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 12, gap: 8 },
  repoHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 4 },
  copy: { flex: 1, gap: 2 },
  chevron: { width: 8, height: 8, marginRight: 4, borderTopWidth: 2, borderRightWidth: 2,
    borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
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
