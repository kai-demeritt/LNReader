import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { memo, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Keyboard, Linking, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { URL } from 'react-native-url-polyfill';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal, ModalScrollView } from './EdgeModal';
import { installationOrigins } from './extension-policy';
import { FeedbackPressable } from './FeedbackPressable';
import { hapticImpact, hapticSelection, hapticSuccess } from './haptics';
import { ModalHeader } from './ModalHeader';
import { useModalSwipe } from './navigation-motion';
import { day, ePaper, night, usePalette } from './palette';
import {
  blockPlugin, changePluginSwitch, classicsRepositoryUrl, externalPlugins, importLocalRepository, importPluginRepository, officialPluginRepositoryUrl,
  removePluginRepository, setAdultAccess, switchValue,
  type InstallReview, type PluginId, type PluginRepository, type PluginSettings, type RepositoryPlugin,
} from './plugin-repositories';

import { actionText, control, layout } from './ui';

const PluginRow = memo(function PluginRow({
  plugin, enabled, installedVersion, busy, onEnable, onDisable, onBrowse, onBlock, blocked, styles,
}: {
  plugin: RepositoryPlugin;
  enabled: boolean;
  blocked: boolean;
  onBlock: () => void;
  installedVersion?: string;
  busy: boolean;
  onEnable: () => void;
  onDisable: () => void;
  onBrowse: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const unsupported = plugin.kind === 'script' && !externalPlugins;
  const hasUpdate = enabled && installedVersion && installedVersion !== plugin.version;
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{plugin.name}</Text>
      <Text style={styles.secondary}>{[plugin.lang, plugin.kind === 'catalog' ? 'Catalog' : 'JavaScript', plugin.rating].join(' · ')}</Text>
      <Text style={styles.secondary}>
        {hasUpdate
          ? `Installed ${installedVersion} · Update ${plugin.version} available`
          : `Version ${plugin.version}`}
      </Text>
      <View style={styles.actions}>
        {blocked ? null : unsupported ? <Text style={styles.secondary}>Requires LNReader Community</Text> : enabled ? <>
          <FeedbackPressable accessibilityRole="button" disabled={busy}
            onPress={hasUpdate ? onEnable : onBrowse}
            style={[styles.button, styles.primary, busy && styles.disabled]}>
            <Text style={[styles.buttonText, styles.primaryText]}>{hasUpdate ? 'Update' : 'Browse'}</Text>
          </FeedbackPressable>
          <FeedbackPressable accessibilityRole="button" disabled={busy}
            onPress={onDisable} style={[styles.button, busy && styles.disabled]}>
            <Text style={styles.buttonText}>Uninstall</Text>
          </FeedbackPressable>
        </> : (
          <FeedbackPressable accessibilityRole="button" disabled={busy}
            onPress={onEnable} style={[styles.button, styles.primary, busy && styles.disabled]}>
            <Text style={[styles.buttonText, styles.primaryText]}>Install</Text>
          </FeedbackPressable>
        )}
        {enabled && !blocked && !hasUpdate && <FeedbackPressable accessibilityRole="button" disabled={busy}
          onPress={onEnable} style={styles.button}><Text style={styles.buttonText}>Reinstall</Text></FeedbackPressable>}
        <FeedbackPressable accessibilityRole="button" disabled={busy} onPress={onBlock} style={styles.button}>
          <Text style={styles.buttonText}>{blocked ? 'Unblock' : 'Block'}</Text>
        </FeedbackPressable>
      </View>
    </View>
  );
});

function ScriptReview({ plugin, action, busy, error, reduceMotion, close, approve }: {
  plugin: RepositoryPlugin;
  action: string;
  busy: boolean;
  error?: string;
  reduceMotion: boolean;
  close: () => void;
  approve: (post: boolean, additional: string[]) => void;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, left, right } = useSafeAreaInsets();
  const [post, setPost] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [additional, setAdditional] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState('');
  const sites = [...new Set([new URL(plugin.site).origin, ...(plugin.origins ?? [])])];
  const swipe = useModalSwipe('back', close, !busy);

  function add() {
    try {
      const approved = installationOrigins(plugin, [...additional, draft]);
      setAdditional(approved.slice(plugin.origins?.length ?? 0));
      setDraft('');
      setProblem('');
      Keyboard.dismiss();
      hapticSelection();
    } catch {
      setProblem('Enter a new HTTPS site without a path, credentials or wildcard.');
    }
  }

  const disabled = busy || !!draft.trim();
  return <EdgeModal presentationStyle="overFullScreen" animationType={reduceMotion ? 'none' : 'fade'}
    onRequestClose={() => { if (!busy) close(); }}>
    <View accessibilityViewIsModal {...swipe} style={[styles.modalScreen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>
      <ModalHeader title="Review access" sheet cancel disabled={busy} close={close} />
      <ModalScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={[styles.modalContent, styles.review]}>
        <View style={styles.card}>
          <Text style={styles.sectionHeader}>{plugin.name}</Text>
          <Text style={styles.secondary}>JavaScript · Version {plugin.version} · {plugin.rating}</Text>
          <Text selectable style={styles.secondary}>Published at {new URL(plugin.url).origin}</Text>
        </View>
        <Text style={styles.secondary}>Only install code you trust. This extension can send your searches and book paths to the sites below.</Text>
        <View style={styles.row}>
          <Text style={styles.title}>Allowed sites</Text>
          {sites.map(site => <Text key={site} selectable style={styles.site}>{site}</Text>)}
          {additional.map(site => <View key={site} style={styles.preference}>
            <Text selectable style={[styles.site, styles.copy]}>{site}</Text>
            <FeedbackPressable accessibilityRole="button" accessibilityLabel={'Remove ' + site} disabled={busy}
              style={styles.button} onPress={() => { setAdditional(additional.filter(item => item !== site)); setProblem(''); }}>
              <Text style={styles.buttonText}>Remove</Text>
            </FeedbackPressable>
          </View>)}
        </View>
        <View style={styles.row}>
          <View style={styles.preference}>
            <Text style={[styles.title, styles.copy]}>Allow POST</Text>
            <Switch accessibilityLabel="Allow POST" value={post} disabled={busy} onValueChange={setPost} />
          </View>
          <Text style={styles.secondary}>{plugin.allowPost ? 'The publisher requests POST. ' : ''}{post
            ? 'The extension can send GET requests and submit data to every listed site.'
            : 'GET only. Some searches and chapter requests may require POST.'}</Text>
        </View>
        {(plugin.origins?.length ?? 0) + additional.length < 3 && <View style={styles.row}>
          <Text style={styles.title}>Additional site · Optional</Text>
          <Text style={styles.secondary}>Only add an API or image site you verified independently. Updates and reinstalls clear added sites.</Text>
          <View style={styles.preference}>
            <TextInput accessibilityLabel="Additional HTTPS site" value={draft} editable={!busy} autoCorrect={false}
              autoCapitalize="none" keyboardType="url" returnKeyType="done" maxLength={300}
              placeholder="https://api.example.org" placeholderTextColor={colors.muted}
              style={[styles.input, styles.copy]} onChangeText={text => { setDraft(text); setProblem(''); }}
              onSubmitEditing={add} />
            <FeedbackPressable accessibilityRole="button" disabled={busy || !draft.trim()} onPress={add}
              style={[styles.button, !draft.trim() && styles.disabled]}><Text style={styles.buttonText}>Add</Text></FeedbackPressable>
          </View>
          {problem ? <Text accessibilityRole="alert" style={styles.error}>{problem}</Text> : null}
        </View>}
        {attempted && error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <FeedbackPressable accessibilityRole="button" disabled={disabled}
          onPress={() => { setAttempted(true); approve(post, additional); }} style={[styles.button, styles.primary, disabled && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.paper} /> :
            <Text style={[styles.buttonText, styles.primaryText]}>{action} with {post ? 'GET and POST' : 'GET only'}</Text>}
        </FeedbackPressable>
      </ModalScrollView>
    </View>
  </EdgeModal>;
}

function RepositoryModal({
  repository, state, busy, error, onRun, onChange, onEnable, onDisable, onBrowse, close, reduceMotion,
}: {
  repository: PluginRepository;
  state: PluginSettings;
  busy: boolean;
  error?: string;
  onRun: (work: () => void | Promise<void>) => Promise<void>;
  onChange: (state: PluginSettings) => void;
  onEnable: (id: PluginId, repositoryUrl: string, post: boolean, review: InstallReview) => Promise<void>;
  onDisable: (id: PluginId) => void;
  onBrowse: (id: PluginId) => void;
  close: () => void;
  reduceMotion: boolean;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, bottom, left, right } = useSafeAreaInsets();
  const [review, setReview] = useState<{ plugin: RepositoryPlugin; action: string }>();
  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState('All');
  const swipe = useModalSwipe('back', close, !busy && !review);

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
      if (!state.adult && plugin.rating !== 'general') return false;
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
  }, [activeLanguage, repository.plugins, search, state.enabled, state.adult]);

  const repoTitle = repository.name;

  function confirmInstall(plugin: RepositoryPlugin) {
    const previous = state.installed[plugin.id];
    const action = previous ? previous.version === plugin.version ? 'Reinstall' : 'Update' : 'Install';
    if (plugin.kind === 'script') {
      Keyboard.dismiss();
      setReview({ plugin, action });
      return;
    }
    const access = plugin.site.startsWith('file:') ? 'Offline only. No network access.'
      : `Read catalogs, covers and chapters from ${new URL(plugin.site).origin}. Searches stay on this device.`;
    Alert.alert(`${action} ${plugin.name}?`, `Version ${plugin.version} · ${plugin.rating}\n\n${access}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: action, onPress: () => install(plugin, false, []) },
    ]);
  }

  function install(entry: RepositoryPlugin, post: boolean, additional: string[]) {
    void onRun(async () => {
      await onEnable(entry.id, repository.url, post, { entry, additional });
      setReview(undefined);
      hapticSuccess();
    });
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
    // Keep the underlying WKWebView attached while a plugin runs inside this dialog.
    <EdgeModal presentationStyle="overFullScreen" onRequestClose={() => { if (!busy) close(); }} animationType={reduceMotion ? 'none' : 'fade'}>
      <View accessibilityViewIsModal {...swipe} style={[styles.modalScreen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>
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
              <Text selectable style={styles.secondary}>{repository.url.startsWith('file:') ? 'Offline repository' : repository.url}</Text>
              {repository.skipped > 0 && <Text style={styles.secondary}>
                Skipped {repository.skipped} sources without a fixed HTTPS address.
              </Text>}
              <View style={styles.actions}>
                {!repository.url.startsWith('file:') && button('Refresh repository', async () => {
                  onChange(await importPluginRepository(repository.url));
                })}
                {button('Remove repository', () => Alert.alert('Remove repository?',
                  'Installed extensions and downloaded chapters will remain.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => {
                      onChange(removePluginRepository(repository.url));
                      close();
                    } },
                  ]))}
                {button('Report', () => Linking.openURL('https://github.com/kai-demeritt/LNReader/issues/new'))}
              </View>
              <TextInput accessibilityLabel="Search repository sources" value={search} onChangeText={setSearch}
                style={styles.input} autoCapitalize="none" autoCorrect={false} editable={!busy}
                placeholder="Search sources by name or site" placeholderTextColor={colors.muted} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false}
                style={styles.edgeBleed} contentContainerStyle={styles.filterRowBleed}>
                {languages.map((lang) => {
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
              <Text style={styles.secondary}>{filtered.length} of {repository.plugins.length} sources</Text>
              {!state.adult && repository.plugins.some(p => p.rating !== 'general') &&
                <Text style={styles.secondary}>Mature and unrated sources are hidden. Content settings are in Extensions.</Text>}
            </View>
          }
          renderItem={({ item: plugin }) => (
            <PluginRow
              plugin={plugin}
              enabled={!!state.installed[plugin.id]}
              blocked={state.blocked.includes(plugin.id)}
              onBlock={() => onChange(blockPlugin(plugin.id, !state.blocked.includes(plugin.id)))}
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
        {review && <ScriptReview plugin={review.plugin} action={review.action} busy={busy} error={error}
          reduceMotion={reduceMotion} close={() => setReview(undefined)}
          approve={(post, sites) => install(review.plugin, post, sites)} />}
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
  onEnable: (id: PluginId, repositoryUrl: string, post: boolean, review: InstallReview) => Promise<void>;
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

  async function pickFile() {
    const result = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
    if (result.canceled) return;
    const file = new File(result.assets[0].uri);
    try {
      if (file.size > 2097152) throw new Error('Choose a JSON file under 2 MB.');
      openImported(importLocalRepository(await file.text()));
    } finally {
      if (file.exists) file.delete();
    }
  }

  function openImported(next: PluginSettings) {
    onChange(next);
    setOpenRepoUrl(next.repositories[next.repositories.length - 1].url);
    hapticSuccess();
  }

  function uninstall(id: string) {
    Alert.alert('Uninstall source?', 'Books and downloaded chapters stay in your library.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Uninstall', style: 'destructive', onPress: () => onDisable(id) },
    ]);
  }

  const hasClassics = state.repositories.some(repository => repository.url === classicsRepositoryUrl);
  const hasOfficial = state.repositories.some((repository) => repository.url === officialPluginRepositoryUrl);
  const openRepo = state.repositories.find((repository) => repository.url === openRepoUrl);

  return (
    <View style={styles.section}>
      {Object.keys(state.installed).length > 0 && <>
        <Text accessibilityRole="header" style={styles.sectionHeader}>Installed</Text>
        {Object.values(state.installed).map(plugin => {
          const blocked = state.blocked.includes(plugin.id);
          const allowed = state.enabled.includes(plugin.id);
          const available = state.repositories.find(repo => repo.url === plugin.repositoryUrl)
            ?.plugins.find(item => item.id === plugin.id);
          return <View key={plugin.id} style={styles.card}>
            <Text style={styles.title}>{allowed ? plugin.name : 'Restricted source'}</Text>
            <Text style={styles.secondary}>
              {blocked ? 'Blocked' : allowed ? `Version ${plugin.version} · ${plugin.lang}` : 'Age restriction'}
            </Text>
            {allowed && plugin.kind === 'script' && <Text selectable style={styles.secondary}>
              {plugin.allowPost ? 'GET and POST' : 'GET only'} · {[new URL(plugin.site).origin, ...(plugin.origins ?? [])].join(', ')}
            </Text>}
            {allowed && plugin.switches?.map(option => (
              <View key={option.key} style={styles.preference}>
                <Text style={[styles.secondary, styles.copy]}>{option.label}</Text>
                <Switch accessibilityLabel={option.label} disabled={busy}
                  value={switchValue(plugin.id, option)} onValueChange={value => {
                    try {
                      onChange(changePluginSwitch(plugin.id, option.key, value));
                      hapticSelection();
                    } catch {
                      Alert.alert('Could not save source preference', 'Check the source and its available storage.');
                    }
                  }} />
              </View>
            ))}
            <View style={styles.actions}>
              {allowed && button('Browse', () => onBrowse(plugin.id), true)}
              {available && allowed && available.version !== plugin.version &&
                button('Update available', () => setOpenRepoUrl(plugin.repositoryUrl))}
              {button(blocked ? 'Unblock' : 'Block', () => onChange(blockPlugin(plugin.id, !blocked)))}
              {button('Uninstall', () => uninstall(plugin.id))}
            </View>
          </View>;
        })}
      </>}

      <Text accessibilityRole="header" style={styles.sectionHeader}>Repositories</Text>
      <View style={styles.card}>
        <Text style={styles.title}>Add a repository</Text>
        <Text style={styles.secondary}>{externalPlugins
          ? 'Experimental extensions enabled. Only install code from publishers you trust.'
          : 'Use a publisher’s HTTPS catalog or import an offline JSON file.'}</Text>
        <TextInput accessibilityLabel="Repository URL" value={url} onChangeText={setUrl}
          style={styles.input} keyboardType="url" autoCapitalize="none" autoCorrect={false} editable={!busy}
          placeholder="https://example.org/index.json" placeholderTextColor={colors.muted} />
        <View style={styles.actions}>
          {button('Add URL', async () => {
            Keyboard.dismiss();
            openImported(await importPluginRepository(url));
            setUrl('');
          }, true, !url.trim())}
          {button('Import file', pickFile)}
          {!hasClassics && button('English classics', async () => {
            openImported(await importPluginRepository(classicsRepositoryUrl));
          })}
          {externalPlugins && !hasOfficial && button('LNReader index', async () => {
            openImported(await importPluginRepository(officialPluginRepositoryUrl));
          })}
        </View>
      </View>
      {busy && <ActivityIndicator accessibilityLabel="Updating extensions" color={colors.accent} />}
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

      {state.repositories.map((repository) => {
        const repoTitle = repository.name;
        const preview = repository.plugins.filter(item =>
          (state.adult || item.rating === 'general') && !state.blocked.includes(item.id)).slice(0, 12);
        return (
          <View key={repository.url} style={styles.repoSection}>
            <FeedbackPressable accessibilityRole="button" accessibilityLabel={`Open ${repoTitle}`}
              hitSlop={8}
              onPress={() => { hapticImpact('light'); setOpenRepoUrl(repository.url); }} style={styles.repoHeader}>
              <View style={styles.copy}>
                <Text style={styles.title}>{repoTitle}</Text>
                <Text style={styles.secondary}>{repository.plugins.length} {repository.plugins.length === 1 ? 'source' : 'sources'}</Text>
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
      <View style={styles.row}>
        <Text style={styles.title}>Content settings</Text>
        <Text style={styles.secondary}>{state.adult ? 'Mature and unrated sources are visible.' :
          'Only sources marked for general audiences are visible.'}</Text>
        <View style={styles.actions}>
          {button(state.adult ? 'Hide restricted sources' : 'Show restricted sources', () => {
            if (state.adult) onChange(setAdultAccess(false));
            else Alert.alert('Are you 18 or older?', 'Mature and unrated sources may contain adult content.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'I am 18 or older', onPress: () => onChange(setAdultAccess(true)) },
            ]);
          })}
        </View>
      </View>
      <Text accessibilityRole="header" style={[styles.sectionHeader, styles.spacedHeader]}>Built-in sources</Text>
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

      {openRepo && (
        <RepositoryModal
          repository={openRepo}
          state={state}
          busy={busy}
          error={error}
          onRun={run}
          onChange={onChange}
          onEnable={onEnable}
          onDisable={uninstall}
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
  review: { paddingTop: 12, gap: 18 },
  site: { fontSize: 15, lineHeight: 21, color: colors.ink },
  modalHeader: { gap: 10, paddingTop: 8, paddingBottom: 4 },
  sectionHeader: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  spacedHeader: { marginTop: 8 },
  input: { ...control, borderWidth: 1, borderColor: colors.border, borderRadius: 10,
    paddingHorizontal: 14, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  preference: { flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 44 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  edgeBleed: { marginHorizontal: -layout.gutter },
  filterRowBleed: { paddingHorizontal: layout.gutter, gap: 6, paddingVertical: 2 },
  carouselBleed: { paddingHorizontal: layout.gutter, gap: 10, paddingVertical: 2 },
  card: { padding: 14, borderRadius: 12, backgroundColor: colors.surface,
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
