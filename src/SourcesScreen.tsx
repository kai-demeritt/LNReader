import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatBytes } from './downloads';
import { FeedbackPressable } from './FeedbackPressable';
import { Icon } from './Icon';
import { configuredKavitaServer, connectKavita, defaultKavitaServer, disconnectKavita, kavitaSource } from './kavita';
import { ModalHeader } from './ModalHeader';
import { day, night, usePalette } from './palette';
import {
  downloadStorage, removeSourceRepository, savedNovels, saveSourceRepository, sourceRepositories,
} from './reader-state';
import { catalogSource, fetchRepository, gutenbergSource, type Novel } from './sources';
import { actionText, control, layout } from './ui';

const kavitaFilter = 'kavita';
const browseTabs = ['Sources', 'Extensions', 'Migrate'] as const;
type BrowseTab = (typeof browseTabs)[number];

export function SourcesScreen({ close, onSelect, active }: {
  close: () => void; onSelect: (novel: Novel) => void; active: boolean;
}) {
  const colors = usePalette();
  const styles = colors.night ? nightStyles : dayStyles;
  const [repositories, setRepositories] = useState(sourceRepositories);
  const [kavitaServer, setKavitaServer] = useState<string>();
  const [draftServer, setDraftServer] = useState(defaultKavitaServer);
  const [authKey, setAuthKey] = useState('');
  const [catalogError, setCatalogError] = useState<string>();
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [section, setSection] = useState<BrowseTab>('Sources');
  const [showDownloads, setShowDownloads] = useState(false);
  const [query, setQuery] = useState('');
  const [sourceUrl, setSourceUrl] = useState<string>();
  const [url, setUrl] = useState('');
  const [results, setResults] = useState<Novel[]>([]);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const activeWork = useRef(false);
  const downloadedBooks = showDownloads
    ? savedNovels().map(({ novel: book }) => ({ book, storage: downloadStorage(book.id) }))
      .filter(({ storage }) => storage.count > 0) : [];
  useEffect(() => {
    let current = true;
    void configuredKavitaServer().then((server) => {
      if (!current || !server) return;
      setKavitaServer(server);
      setDraftServer(server);
    }).catch(() => {});
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (!active || section !== 'Sources' || showDownloads) return;
    setCatalogError(undefined);
    const controller = new AbortController();
    const selected = repositories.find((entry) => entry.url === sourceUrl);
    const sources = selected ? [catalogSource(selected)]
      : sourceUrl === 'gutenberg' ? [gutenbergSource] : sourceUrl === kavitaFilter ? []
        : [gutenbergSource, ...repositories.map(catalogSource)];
    if (sourceUrl === kavitaFilter) {
      setResults([]);
      setLoadingCatalog(true);
    } else setLoadingCatalog(false);
    void Promise.all(sources.map((source) => source.search(query))).then((books) => {
      if (!controller.signal.aborted && sourceUrl !== kavitaFilter) setResults(books.flat());
    });
    const timer = kavitaServer && sourceUrl === kavitaFilter ? setTimeout(() => {
        void kavitaSource(kavitaServer, controller.signal).search(query).then((books) => {
          if (!controller.signal.aborted) setResults(books);
        }).catch((cause) => {
          if (!controller.signal.aborted) setCatalogError(cause instanceof Error ? cause.message : 'Could not load Kavita.');
        }).finally(() => {
          if (!controller.signal.aborted) setLoadingCatalog(false);
        });
    }, 300) : undefined;
    return () => { clearTimeout(timer); controller.abort(); };
  }, [active, kavitaServer, query, repositories, section, showDownloads, sourceUrl]);

  function back() {
    if (busy) return;
    setError(undefined);
    if (showDownloads) setShowDownloads(false);
    else close();
  }

  const backFromBrowse = useEffectEvent(back);
  useEffect(() => {
    if (!active) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      backFromBrowse();
      return true;
    });
    return () => listener.remove();
  }, [active]);

  async function run(label: string, work: () => Promise<void>) {
    if (activeWork.current) return;
    activeWork.current = true;
    setBusy(label);
    setError(undefined);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'The source could not be reached.');
    } finally {
      activeWork.current = false;
      setBusy(undefined);
    }
  }

  function addRepository(address: string) {
    void run('Loading repository…', async () => {
      saveSourceRepository(await fetchRepository(address));
      setRepositories(sourceRepositories());
      setUrl('');
    });
  }

  function button(label: string, action: () => void, options: {
    primary?: boolean; disabled?: boolean; label?: string; destructive?: boolean; whileBusy?: boolean;
  } = {}) {
    const disabled = options.disabled || (!!busy && !options.whileBusy);
    return <FeedbackPressable accessibilityRole="button" accessibilityLabel={options.label} disabled={disabled} onPress={action}
      style={[styles.button, options.primary && styles.primary, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, options.primary && styles.primaryText, options.destructive && styles.error]}>{label}</Text>
    </FeedbackPressable>;
  }

  function sourceFilter(label: string, filter?: string) {
    const selected = sourceUrl === filter;
    return (
      <FeedbackPressable key={filter ?? 'all'} accessibilityRole="radio" accessibilityLabel={label}
        accessibilityState={{ checked: selected }} disabled={!!busy} onPress={() => setSourceUrl(filter)}
        style={[styles.sourceFilter, busy && styles.disabled]}>
        <View style={[styles.sourcePill, selected && styles.sourcePillSelected]}>
          {selected && <View style={styles.sourceCheck} />}
          <Text numberOfLines={1} style={[styles.sourceLabel, selected && styles.sourceLabelSelected]}>{label}</Text>
        </View>
      </FeedbackPressable>
    );
  }

  const atBrowseRoot = !showDownloads;
  return (
    <View style={styles.screen}>
      {atBrowseRoot ? <>
        <Text accessibilityRole="header" style={styles.browseTitle}>Browse</Text>
        <View style={styles.tabStrip}>
          {browseTabs.map((tab) => (
            <FeedbackPressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: section === tab }}
              disabled={!!busy} onPress={() => {
                setSection(tab);
                setError(undefined);
              }} style={styles.browseTab}>
              <Text style={[styles.tabLabel, section === tab && styles.activeBrowse]}>{tab}</Text>
              {section === tab && <View style={styles.underline} />}
            </FeedbackPressable>
          ))}
        </View>
      </> : <ModalHeader title="Downloads" close={back} disabled={!!busy} />}
      {atBrowseRoot && section === 'Migrate' ? <View style={styles.emptyState}>
        <Icon name="browse" color={colors.muted} />
        <Text style={styles.secondary}>No sources to migrate</Text>
      </View> : <ScrollView key={showDownloads ? 'downloads' : section}
        contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {busy && <View style={styles.status} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.accent} /><Text style={[styles.secondary, styles.copy]}>{busy}</Text>
        </View>}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {atBrowseRoot && section === 'Extensions' ? <>
          <View style={styles.connection}>
            <Text accessibilityRole="header" style={styles.title}>Kavita</Text>
            {kavitaServer && <Text style={styles.secondary}>{kavitaServer}</Text>}
            <TextInput accessibilityLabel="Kavita server address" value={draftServer} onChangeText={setDraftServer}
              style={styles.input} keyboardType="url" autoCapitalize="none" autoCorrect={false}
              autoComplete="off" textContentType="none"
              placeholder="https://kavita.example.org" placeholderTextColor={colors.muted} />
            <TextInput accessibilityLabel="Kavita Auth Key" value={authKey} onChangeText={setAuthKey}
              style={styles.input} secureTextEntry autoCapitalize="none" autoCorrect={false}
              autoComplete="off" textContentType="none" importantForAutofill="no"
              placeholder="Kavita Auth Key" placeholderTextColor={colors.muted} />
            <View style={styles.actions}>
              {button(kavitaServer ? 'Update connection' : 'Connect Kavita', () => void run('Connecting to Kavita…', async () => {
                const server = await connectKavita(draftServer, authKey);
                Keyboard.dismiss();
                setKavitaServer(server);
                setDraftServer(server);
                setAuthKey('');
                setSourceUrl(kavitaFilter);
                setQuery('');
                setSection('Sources');
              }), { primary: true })}
              {kavitaServer && button('Disconnect Kavita', () => void run('Disconnecting Kavita…', async () => {
                await disconnectKavita();
                setKavitaServer(undefined);
                setAuthKey('');
                if (sourceUrl === kavitaFilter) setSourceUrl(undefined);
              }))}
            </View>
          </View>
          <Text style={styles.secondary}>Add an HTTPS catalog for books you have permission to distribute.</Text>
          <TextInput accessibilityLabel="Repository URL" value={url} onChangeText={setUrl}
            style={styles.input} keyboardType="url" autoCapitalize="none" autoCorrect={false}
            placeholder="https://example.org/catalog.json" placeholderTextColor={colors.muted} />
          {button('Add repository', () => addRepository(url), { primary: true })}
          {repositories.map((repository) => (
            <View key={repository.url} style={styles.entry}>
              <Text style={styles.title}>{repository.name}</Text>
              <Text style={styles.secondary}>{repository.url}</Text>
              <View style={styles.actions}>
                {button('Refresh', () => addRepository(repository.url))}
                {button('Remove repository', () => {
                  removeSourceRepository(repository.url);
                  setRepositories(sourceRepositories());
                  if (sourceUrl === repository.url) setSourceUrl(undefined);
                })}
              </View>
            </View>
          ))}
        </> : showDownloads ? <>
          <Text style={styles.secondary}>
            {formatBytes(downloadedBooks.reduce((total, { storage }) => total + storage.bytes, 0))} downloaded across {downloadedBooks.length} {downloadedBooks.length === 1 ? 'book' : 'books'}
          </Text>
          {downloadedBooks.map(({ book, storage }) => (
            <FeedbackPressable key={book.id} accessibilityRole="button" onPress={() => onSelect(book)} style={styles.entry}>
              <Text style={styles.title}>{book.title}</Text>
              <Text style={styles.secondary}>{storage.count} {storage.count === 1 ? 'chapter' : 'chapters'} · {formatBytes(storage.bytes)}</Text>
            </FeedbackPressable>
          ))}
        </> : <>
          <TextInput accessibilityLabel="Search novels" value={query} onChangeText={setQuery} style={styles.input}
            placeholder="Search titles or authors" placeholderTextColor={colors.muted} autoCorrect={false} />
          <ScrollView horizontal style={styles.sourceRail} contentContainerStyle={styles.sourceRailContent}
            showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {sourceFilter('All sources')}
            {sourceFilter('Project Gutenberg', 'gutenberg')}
            {kavitaServer && sourceFilter('Kavita', kavitaFilter)}
            {repositories.map((repository) => sourceFilter(repository.name, repository.url))}
          </ScrollView>
          <View style={styles.actions}>
            {button('Downloads', () => setShowDownloads(true))}
            {button('Source repositories', () => setSection('Extensions'))}
          </View>
          {results.map((item) => (
            <FeedbackPressable key={item.id} accessibilityRole="button" accessibilityLabel={`Browse ${item.title}`}
              disabled={!!busy} onPress={() => onSelect(item)} style={styles.entry}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.secondary}>{[item.author, item.source].filter(Boolean).join(' · ')}</Text>
            </FeedbackPressable>
          ))}
          {loadingCatalog && <ActivityIndicator accessibilityLabel="Searching Kavita" color={colors.accent} />}
          {catalogError && <Text accessibilityRole="alert" style={styles.error}>{catalogError}</Text>}
          {!loadingCatalog && !catalogError && !results.length && <Text style={styles.secondary}>No matches.</Text>}
        </>}
      </ScrollView>}
    </View>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { width: '100%', alignSelf: 'center', maxWidth: layout.contentWidth, padding: layout.gutter, gap: 12 },
  browseTitle: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', padding: layout.gutter,
    minHeight: 56, fontSize: 22, color: colors.ink },
  tabStrip: { flexDirection: 'row', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  browseTab: { flex: 1, maxWidth: 180, minHeight: 48, justifyContent: 'center', alignItems: 'center', padding: 4 },
  tabLabel: { ...actionText, color: colors.muted, textAlign: 'center' },
  activeBrowse: { color: colors.accent, fontWeight: '700' },
  underline: { position: 'absolute', bottom: 0, width: 52, height: 3, borderTopLeftRadius: 3,
    borderTopRightRadius: 3, backgroundColor: colors.accent },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: layout.gutter, gap: 10 },
  connection: { gap: 10, paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { ...control, color: colors.ink, backgroundColor: colors.surface, borderColor: colors.border,
    borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  sourceRail: { flexGrow: 0, backgroundColor: colors.surface, borderColor: colors.border,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 16 },
  sourceRailContent: { paddingHorizontal: 5, gap: 2 },
  sourceFilter: { minHeight: layout.controlSize, justifyContent: 'center' },
  sourcePill: { minHeight: 34, maxWidth: 236, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5,
    flexDirection: 'row', alignItems: 'center', gap: 7 },
  sourcePillSelected: { backgroundColor: colors.indicator },
  sourceLabel: { ...actionText, flexShrink: 1, color: colors.muted },
  sourceLabelSelected: { color: colors.onIndicator, fontWeight: '700' },
  sourceCheck: { width: 6, height: 10, flexShrink: 0, borderColor: colors.onIndicator,
    borderRightWidth: 2, borderBottomWidth: 2, transform: [{ rotate: '45deg' }, { translateY: -1 }] },
  button: { ...control, backgroundColor: colors.surface, alignSelf: 'flex-start', padding: 10, paddingHorizontal: 14 },
  primary: { backgroundColor: colors.accent },
  buttonText: { ...actionText, color: colors.accent, textAlign: 'center' },
  primaryText: { color: colors.selectedText },
  disabled: { opacity: 0.65 },
  title: { fontSize: 17, fontWeight: '600', color: colors.ink },
  secondary: { fontSize: 14, lineHeight: 21, color: colors.muted },
  error: { color: colors.error },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 12, gap: 4 },
  copy: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
