import { useEffect, useEffectEvent, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatBytes } from './downloads';
import { ExtensionSettings, type Extension } from './ExtensionSettings';
import { FeedbackPressable } from './FeedbackPressable';
import { Icon } from './Icon';
import { configuredKavitaServer, kavitaSource } from './kavita';
import { ModalHeader } from './ModalHeader';
import { day, night, usePalette } from './palette';
import {
  downloadStorage, savedNovels, sourceRepositories,
} from './reader-state';
import { catalogSource, gutenbergSource, type Novel } from './sources';
import { actionText, control, layout } from './ui';

const kavitaFilter = 'kavita';
const browseTabs = ['Sources', 'Extensions', 'Migrate'] as const;
type BrowseTab = (typeof browseTabs)[number];

export function SourcesScreen({ close, onSelect, active, reduceMotion }: {
  close: () => void; onSelect: (novel: Novel) => void; active: boolean; reduceMotion: boolean;
}) {
  const colors = usePalette();
  const styles = colors.night ? nightStyles : dayStyles;
  const [repositories, setRepositories] = useState(sourceRepositories);
  const [kavitaServer, setKavitaServer] = useState<string>();
  const [extension, setExtension] = useState<Extension>();
  const [catalogError, setCatalogError] = useState<string>();
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [section, setSection] = useState<BrowseTab>('Sources');
  const [showDownloads, setShowDownloads] = useState(false);
  const [query, setQuery] = useState('');
  const [sourceUrl, setSourceUrl] = useState<string>();
  const [results, setResults] = useState<Novel[]>([]);
  const downloadedBooks = showDownloads
    ? savedNovels().map(({ novel: book }) => ({ book, storage: downloadStorage(book.id) }))
      .filter(({ storage }) => storage.count > 0) : [];
  useEffect(() => {
    let current = true;
    void configuredKavitaServer().then((server) => {
      if (!current || !server) return;
      setKavitaServer(server);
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
    if (showDownloads) setShowDownloads(false);
    else close();
  }

  const backFromBrowse = useEffectEvent(back);
  useEffect(() => {
    if (!active || extension) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      backFromBrowse();
      return true;
    });
    return () => listener.remove();
  }, [active, extension]);

  function button(label: string, action: () => void) {
    return <FeedbackPressable accessibilityRole="button" onPress={action} style={styles.button}>
      <Text style={styles.buttonText}>{label}</Text>
    </FeedbackPressable>;
  }

  function extensionRow(title: string, description: string, target: Extension) {
    return (
      <FeedbackPressable accessibilityRole="button" accessibilityLabel={title}
        onPress={() => setExtension(target)} style={styles.extensionRow}>
        <View style={styles.copy}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.secondary} numberOfLines={2}>{description}</Text>
        </View>
        <View style={styles.chevron} />
      </FeedbackPressable>
    );
  }

  function sourceFilter(label: string, filter?: string) {
    const selected = sourceUrl === filter;
    return (
      <FeedbackPressable key={filter ?? 'all'} accessibilityRole="radio" accessibilityLabel={label}
        accessibilityState={{ checked: selected }} onPress={() => setSourceUrl(filter)} style={styles.sourceFilter}>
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
              onPress={() => setSection(tab)} style={styles.browseTab}>
              <Text style={[styles.tabLabel, section === tab && styles.activeBrowse]}>{tab}</Text>
              {section === tab && <View style={styles.underline} />}
            </FeedbackPressable>
          ))}
        </View>
      </> : <ModalHeader title="Downloads" close={back} />}
      {atBrowseRoot && section === 'Migrate' ? <View style={styles.emptyState}>
        <Icon name="browse" color={colors.muted} />
        <Text style={styles.secondary}>No sources to migrate</Text>
      </View> : <ScrollView key={showDownloads ? 'downloads' : section}
        contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {atBrowseRoot && section === 'Extensions' ? <>
          {extensionRow('Kavita', kavitaServer ?? 'Connect to a Kavita library', { kind: 'kavita' })}
          {repositories.map((repository) => <View key={repository.url}>
            {extensionRow(repository.name, repository.url, { kind: 'repository', repository })}
          </View>)}
          {extensionRow('Add catalog repository', 'Connect to an HTTPS book catalog', { kind: 'repository' })}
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
              onPress={() => onSelect(item)} style={styles.entry}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.secondary}>{[item.author, item.source].filter(Boolean).join(' · ')}</Text>
            </FeedbackPressable>
          ))}
          {loadingCatalog && <ActivityIndicator accessibilityLabel="Searching Kavita" color={colors.accent} />}
          {catalogError && <Text accessibilityRole="alert" style={styles.error}>{catalogError}</Text>}
          {!loadingCatalog && !catalogError && !results.length && <Text style={styles.secondary}>No matches.</Text>}
        </>}
      </ScrollView>}
      {extension && <ExtensionSettings extension={extension} server={kavitaServer} reduceMotion={reduceMotion}
        close={() => setExtension(undefined)}
        onKavitaConnected={(server) => {
          setKavitaServer(server);
          setSourceUrl(kavitaFilter);
          setQuery('');
          setSection('Sources');
          setExtension(undefined);
        }}
        onKavitaDisconnected={() => {
          setKavitaServer(undefined);
          if (sourceUrl === kavitaFilter) setSourceUrl(undefined);
        }}
        onRepositoryChanged={(removedUrl) => {
          const updated = sourceRepositories();
          setRepositories(updated);
          if (removedUrl && sourceUrl === removedUrl) setSourceUrl(undefined);
          if (!removedUrl && extension.kind === 'repository' && extension.repository) {
            const repository = updated.find(({ url }) => url === extension.repository?.url);
            if (repository) setExtension({ kind: 'repository', repository });
          }
        }} />}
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
  buttonText: { ...actionText, color: colors.accent, textAlign: 'center' },
  title: { fontSize: 17, fontWeight: '600', color: colors.ink },
  secondary: { fontSize: 14, lineHeight: 21, color: colors.muted },
  error: { color: colors.error },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 12, gap: 4 },
  extensionRow: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 68, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  chevron: { width: 8, height: 8, marginRight: 5, borderTopWidth: 2, borderRightWidth: 2,
    borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
  copy: { flex: 1, gap: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
