import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { BrowseFilter, FilterSelection } from './browse-filters';
import { BrowseFilters } from './BrowseFilters';
import { BookCover } from './BookCover';
import { ExtensionSettings, type Extension } from './ExtensionSettings';
import { FeedbackPressable } from './FeedbackPressable';
import { hapticImpact, hapticSelection } from './haptics';
import { Icon } from './Icon';
import { configuredKavitaServer, disconnectKavita, kavitaSource } from './kavita';
import { MigrateModal, type SearchableSource } from './MigrateModal';
import { day, ePaper, night, usePalette } from './palette';
import { ExtensionsCatalog } from './PluginRepositoriesScreen';
import { allowedContent, disablePlugin, enablePlugin, pluginName, pluginSettings, type PluginId } from './plugin-repositories';
import {
  downloadedPluginBooks, kavitaInstalled as readKavitaInstalled, savedNovels, saveSourceOrder, setKavitaInstalled, sourceOrder,
} from './reader-state';
import { pluginSource, type Novel } from './sources';
import { actionText, control, layout } from './ui';

const kavitaFilter = 'kavita';
const pluginFilterPrefix = 'plugin:';
const browseTabs = ['Sources', 'Extensions', 'Migrate'] as const;
type BrowseTab = (typeof browseTabs)[number];
type SourceSectionState = { loading: boolean; books: Novel[]; error?: string; nextPage?: number };

export function SourcesScreen({ close, onSelect, active, reduceMotion }: {
  close: () => void; onSelect: (novel: Novel) => void; active: boolean; reduceMotion: boolean;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const [plugins, setPlugins] = useState(pluginSettings);
  const [hasKavita, setHasKavita] = useState(readKavitaInstalled);
  const [kavitaServer, setKavitaServer] = useState<string>();
  const [order, setOrder] = useState(sourceOrder);
  const [reordering, setReordering] = useState(false);
  const [extension, setExtension] = useState<Extension>();
  const pageRequest = useRef<AbortController | undefined>(undefined);
  const [sections, setSections] = useState<Record<string, SourceSectionState>>({});
  const [section, setSection] = useState<BrowseTab>('Sources');
  const [query, setQuery] = useState('');
  const [retry, setRetry] = useState(0);
  const [sourceId, setSourceId] = useState<string>();
  const [editingFilters, setEditingFilters] = useState(false);
  const [selection, setSelection] = useState<{ filters: BrowseFilter[]; values: FilterSelection }>();
  const definitions = sourceId?.startsWith(pluginFilterPrefix)
    ? plugins.installed[sourceId.slice(pluginFilterPrefix.length)]?.filters : undefined;
  const filters = !query.trim() && definitions && selection?.filters === definitions ? selection.values : undefined;
  const [libraryNovels, setLibraryNovels] = useState<Novel[]>(() => savedNovels().map(({ novel }) => novel));
  const [migratingBook, setMigratingBook] = useState<Novel>();

  useEffect(() => {
    let current = true;
    void configuredKavitaServer().then((server) => {
      if (!current || !server) return;
      setKavitaServer(server);
      setHasKavita(true);
      setKavitaInstalled(true);
    }).catch(() => {});
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (active && section === 'Migrate') {
      setLibraryNovels(savedNovels().map(({ novel }) => novel));
    }
  }, [active, section]);

  const orderedSources = useMemo<SearchableSource[]>(() => {
    const entries: SearchableSource[] = [];
    if (hasKavita && kavitaServer) {
      entries.push({
        id: kavitaFilter,
        label: 'Kavita',
        search: (term, signal) => kavitaSource(kavitaServer, signal).search(term),
      });
    }
    for (const id of plugins.enabled) {
      entries.push({
        id: `${pluginFilterPrefix}${id}`,
        label: pluginName(id, plugins),
        paged: plugins.installed[id]?.kind === 'script',
        search: (term, signal, ...options) => pluginSource(id, signal).search(term, ...options),
      });
    }
    const rank = new Map(order.map((id, index) => [id, index]));
    return entries.sort((a, b) => {
      const aRank = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const bRank = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return aRank - bRank;
    });
  }, [hasKavita, kavitaServer, order, plugins]);

  useEffect(() => {
    if (sourceId && !orderedSources.some(source => source.id === sourceId)) setSourceId(undefined);
  }, [sourceId, orderedSources]);

  function moveSource(id: string, delta: -1 | 1) {
    const ids = orderedSources.map((entry) => entry.id);
    const index = ids.indexOf(id);
    const target = index + delta;
    if (index === -1 || target < 0 || target >= ids.length) return;
    hapticImpact('light');
    [ids[index], ids[target]] = [ids[target], ids[index]];
    saveSourceOrder(ids);
    setOrder(ids);
  }

  useEffect(() => {
    if (!active || section !== 'Sources') return;
    const controller = new AbortController();
    const activeSources = sourceId
      ? orderedSources.filter((entry) => entry.id === sourceId)
      : orderedSources;

    if (!activeSources.length) {
      setSections({});
      return () => controller.abort();
    }

    const initial: Record<string, SourceSectionState> = {};
    for (const source of activeSources) {
      initial[source.id] = { loading: true, books: [] };
    }
    setSections(initial);

    const timer = setTimeout(() => {
      let downloads: ReturnType<typeof downloadedPluginBooks> | undefined;
      for (const source of activeSources) {
        void source.search(query, controller.signal, 1, filters)
          .then((books) => {
            if (controller.signal.aborted) return;
            const unique = [...new Map(books.map(book => [book.id, book])).values()];
            setSections((prev) => ({ ...prev, [source.id]: {
              loading: false, books: unique, nextPage: source.paged && unique.length ? 2 : undefined,
            } }));
          })
          .catch((cause) => {
            if (controller.signal.aborted) return;
            const id = source.id.slice(pluginFilterPrefix.length);
            let books: Novel[] = [];
            if (source.id.startsWith(pluginFilterPrefix) && plugins.enabled.includes(id)) {
              downloads ??= downloadedPluginBooks(query);
              books = (downloads.get(id) ?? []).filter(book => allowedContent(id, book.plugin?.rating));
            }
            setSections((prev) => ({
              ...prev,
              [source.id]: {
                loading: false,
                books,
                error: cause instanceof Error ? cause.message : 'Could not load source.',
              },
            }));
          });
      }
    }, 300);

    return () => {
      pageRequest.current?.abort();
      pageRequest.current = undefined;
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, orderedSources, plugins, query, retry, section, sourceId, filters]);

  useEffect(() => {
    if (!active || extension || migratingBook) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => listener.remove();
  }, [active, close, extension, migratingBook]);

  async function loadMore(id: string) {
    const source = orderedSources.find(entry => entry.id === id);
    const state = sections[id];
    if (!source || !state?.nextPage || state.loading || pageRequest.current) return;
    const controller = new AbortController();
    pageRequest.current = controller;
    setSections(prev => ({ ...prev, [id]: { ...state, loading: true, error: undefined } }));
    try {
      const page = await source.search(query, controller.signal, state.nextPage, filters);
      if (controller.signal.aborted) return;
      const unique = new Map(state.books.map(book => [book.id, book]));
      for (const book of page) if (!unique.has(book.id)) unique.set(book.id, book);
      const nextPage = unique.size > state.books.length ? state.nextPage + 1 : undefined;
      setSections(prev => ({ ...prev, [id]: { loading: false, books: [...unique.values()], nextPage } }));
    } catch (cause) {
      if (controller.signal.aborted) return;
      const error = cause instanceof Error ? cause.message : 'Could not load the next page.';
      setSections(prev => ({ ...prev, [id]: { ...state, error } }));
    } finally {
      if (pageRequest.current === controller) pageRequest.current = undefined;
    }
  }

  function browsePlugin(id: PluginId) {
    setSection('Sources');
    setSourceId(`${pluginFilterPrefix}${id}`);
    setQuery('');
  }

  function button(label: string, action: () => void) {
    return (
      <FeedbackPressable accessibilityRole="button" onPress={action} style={styles.button}>
        <Text style={styles.buttonText}>{label}</Text>
      </FeedbackPressable>
    );
  }

  function sourceFilter(label: string, filter?: string) {
    const selected = sourceId === filter;
    return (
      <FeedbackPressable key={filter ?? 'all'} accessibilityRole="radio" accessibilityLabel={label}
        accessibilityState={{ checked: selected }} onPress={() => { hapticSelection(); setSourceId(filter); }} style={styles.sourceFilter}>
        <View style={[styles.sourcePill, selected && styles.sourcePillSelected]}>
          {selected && <View style={styles.sourceCheck} />}
          <Text numberOfLines={1} style={[styles.sourceLabel, selected && styles.sourceLabelSelected]}>{label}</Text>
        </View>
      </FeedbackPressable>
    );
  }

  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.browseTitle}>Browse</Text>
      <View style={styles.tabStrip}>
        {browseTabs.map((tab) => (
          <FeedbackPressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: section === tab }}
            onPress={() => { hapticSelection(); setSection(tab); }} style={styles.browseTab}>
            <Text style={[styles.tabLabel, section === tab && styles.activeBrowse]}>{tab}</Text>
            {section === tab && <View style={styles.underline} />}
          </FeedbackPressable>
        ))}
      </View>

      <ScrollView key={section} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {section === 'Extensions' && (
          <ExtensionsCatalog
            state={plugins}
            onChange={setPlugins}
            onEnable={async (id, repositoryUrl, post, review) => setPlugins(await enablePlugin(id, repositoryUrl, post, review))}
            onDisable={(id) => {
              setPlugins(disablePlugin(id));
              if (sourceId === `${pluginFilterPrefix}${id}`) setSourceId(undefined);
            }}
            onBrowse={browsePlugin}
            kavitaInstalled={hasKavita}
            kavitaServer={kavitaServer}
            onInstallKavita={() => {
              setKavitaInstalled(true);
              setHasKavita(true);
              setExtension({ kind: 'kavita' });
            }}
            onUninstallKavita={async () => {
              if (kavitaServer) await disconnectKavita();
              setKavitaServer(undefined);
              setKavitaInstalled(false);
              setHasKavita(false);
              if (sourceId === kavitaFilter) setSourceId(undefined);
            }}
            onConfigureKavita={() => setExtension({ kind: 'kavita' })}
            onBrowseKavita={() => {
              setSection('Sources');
              setSourceId(kavitaFilter);
              setQuery('');
            }}
            reduceMotion={reduceMotion}
          />
        )}

        {section === 'Sources' && <>
          <TextInput accessibilityLabel="Search novels" value={query} onChangeText={setQuery} style={styles.input}
            placeholder="Search titles or authors" placeholderTextColor={colors.muted} autoCorrect={false} />
          <ScrollView horizontal style={styles.sourceRail} contentContainerStyle={styles.sourceRailContent}
            showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {sourceFilter('All sources')}
            {orderedSources.map((source) => sourceFilter(source.label, source.id))}
          </ScrollView>
          <View style={styles.actions}>
            {!!definitions?.length && !query.trim() && button(filters && Object.keys(filters).length
              ? 'Filters (' + Object.keys(filters).length + ')' : 'Filters', () => setEditingFilters(true))}
            {button('Manage extensions', () => setSection('Extensions'))}
            {orderedSources.length > 1 && button(reordering ? 'Done reordering' : 'Source order', () => setReordering((v) => !v))}
          </View>
          {reordering && orderedSources.length > 1 && (
            <View style={styles.reorderCard}>
              <Text style={styles.secondary}>Sources at the top appear first when searching All sources.</Text>
              {orderedSources.map((source, index) => (
                <View key={source.id} style={styles.reorderRow}>
                  <Text style={[styles.title, styles.copy]}>{index + 1}. {source.label}</Text>
                  <View style={styles.actions}>
                    <FeedbackPressable accessibilityRole="button" accessibilityLabel={`Move ${source.label} up`}
                      disabled={index === 0} onPress={() => moveSource(source.id, -1)}
                      style={[styles.orderButton, index === 0 && styles.disabled]}>
                      <Text style={styles.buttonText}>↑</Text>
                    </FeedbackPressable>
                    <FeedbackPressable accessibilityRole="button" accessibilityLabel={`Move ${source.label} down`}
                      disabled={index === orderedSources.length - 1} onPress={() => moveSource(source.id, 1)}
                      style={[styles.orderButton, index === orderedSources.length - 1 && styles.disabled]}>
                      <Text style={styles.buttonText}>↓</Text>
                    </FeedbackPressable>
                  </View>
                </View>
              ))}
            </View>
          )}
          {!orderedSources.length && (
            <Text style={styles.secondary}>
              Open Extensions to add a repository or connect Kavita.
            </Text>
          )}
          {!sourceId ? orderedSources.map((source) => {
            const state = sections[source.id] ?? { loading: false, books: [] };
            return (
              <View key={source.id} style={styles.carouselSection}>
                <FeedbackPressable accessibilityRole="button" accessibilityLabel={`Browse ${source.label}`}
                  onPress={() => setSourceId(source.id)} style={styles.carouselHeader}>
                  <Text style={styles.title}>{source.label}</Text>
                  <View style={styles.chevron} />
                </FeedbackPressable>
                {state.loading && (reduceMotion ? <Text style={styles.secondary}>Searching…</Text>
                  : <ActivityIndicator accessibilityLabel={`Searching ${source.label}`} color={colors.accent}
                    style={styles.carouselSpinner} />)}
                {state.error && <Text accessibilityRole="alert" style={styles.secondary}>
                  {state.error}{state.books.length ? ' Showing books with downloads.' : ''}
                </Text>}
                {!state.loading && !state.error && !state.books.length && (
                  <Text style={styles.secondary}>No matches.</Text>
                )}
                {!!state.books.length && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}
                    style={styles.carouselEdge}
                    contentContainerStyle={styles.carouselContent} keyboardShouldPersistTaps="handled">
                    {state.books.map((item) => (
                      <FeedbackPressable key={item.id} accessibilityRole="button"
                        accessibilityLabel={`Browse ${item.title}`}
                        onPress={() => onSelect(item)} style={styles.carouselCard}>
                        <View style={styles.carouselCover}><BookCover cover={item.cover} /></View>
                        <Text numberOfLines={2} style={styles.carouselTitle}>{item.title}</Text>
                      </FeedbackPressable>
                    ))}
                  </ScrollView>
                )}
              </View>
            );
          }) : (() => {
            const state = sections[sourceId] ?? { loading: false, books: [] };
            return <>
              {state.error && !state.nextPage && <View style={styles.carouselSection}>
                <Text accessibilityRole="alert" style={styles.secondary}>
                  {state.error}{state.books.length ? ' Showing books with downloads.' : ''}
                </Text>
                {button('Retry', () => setRetry(value => value + 1))}
              </View>}
              {state.books.map((item) => (
                <FeedbackPressable key={item.id} accessibilityRole="button" accessibilityLabel={`Browse ${item.title}`}
                  onPress={() => onSelect(item)} style={styles.entry}>
                  <View style={styles.thumb}><BookCover cover={item.cover} /></View>
                  <View style={styles.copy}>
                    <Text style={styles.title}>{item.title}</Text>
                    <Text style={styles.secondary}>{[item.author, item.source].filter(Boolean).join(' · ')}</Text>
                  </View>
                </FeedbackPressable>
              ))}
              {!state.loading && state.nextPage && button(state.error ? 'Retry page' : 'Load more', () => void loadMore(sourceId))}
              {state.loading && (reduceMotion ? <Text style={styles.secondary}>Searching sources…</Text>
                : <ActivityIndicator accessibilityLabel="Searching sources" color={colors.accent} />)}
              {state.error && state.nextPage && <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text>}
              {!state.loading && !state.error && !state.books.length && (
                <Text style={styles.secondary}>No matches.</Text>
              )}
            </>;
          })()}
        </>}

        {section === 'Migrate' && (
          libraryNovels.length ? <>
            <Text style={styles.secondary}>Select a library book to search and migrate it to another enabled source.</Text>
            {libraryNovels.map((book) => (
              <FeedbackPressable key={book.id} accessibilityRole="button" accessibilityLabel={`Migrate ${book.title}`}
                onPress={() => setMigratingBook(book)} style={styles.entry}>
                <View style={styles.thumb}><BookCover cover={book.cover} /></View>
                <View style={styles.copy}>
                  <Text style={styles.title}>{book.title}</Text>
                  <Text style={styles.secondary}>{book.source} · {book.chapters.length} chapters</Text>
                </View>
                <View style={styles.chevron} />
              </FeedbackPressable>
            ))}
          </> : (
            <View style={styles.emptyState}>
              <Icon name="browse" color={colors.muted} />
              <Text style={styles.secondary}>No online books in your library to migrate.</Text>
            </View>
          )
        )}
      </ScrollView>

      {extension && (
        <ExtensionSettings
          extension={extension}
          server={kavitaServer}
          reduceMotion={reduceMotion}
          close={() => setExtension(undefined)}
          onKavitaConnected={(server) => {
            setKavitaServer(server);
            setHasKavita(true);
            setKavitaInstalled(true);
            setSourceId(kavitaFilter);
            setQuery('');
            setSection('Sources');
            setExtension(undefined);
          }}
          onKavitaDisconnected={() => {
            setKavitaServer(undefined);
            if (sourceId === kavitaFilter) setSourceId(undefined);
          }}
        />
      )}

      {editingFilters && definitions && sourceId && (
        <BrowseFilters source={pluginName(sourceId.slice(pluginFilterPrefix.length), plugins)}
          filters={definitions} selection={filters} reduceMotion={reduceMotion}
          close={() => setEditingFilters(false)}
          apply={values => {
            setSelection({ filters: definitions, values });
            setEditingFilters(false);
          }} />
      )}
      {migratingBook && (
        <MigrateModal
          book={migratingBook}
          library={libraryNovels}
          sources={orderedSources}
          reduceMotion={reduceMotion}
          close={() => setMigratingBook(undefined)}
          onMigrated={(novel) => {
            setMigratingBook(undefined);
            onSelect(novel);
            setLibraryNovels(savedNovels().map(({ novel }) => novel));
          }}
        />
      )}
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
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 48, gap: 10 },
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
  orderButton: { minWidth: 38, minHeight: 36, borderRadius: 8, backgroundColor: colors.paper,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  disabled: { opacity: 0.4 },
  buttonText: { ...actionText, color: colors.accent, textAlign: 'center' },
  title: { fontSize: 17, fontWeight: '600', color: colors.ink },
  secondary: { fontSize: 14, lineHeight: 21, color: colors.muted },
  error: { color: colors.error },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, paddingTop: 12 },
  thumb: { width: 44, height: 64, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surface },
  carouselSection: { gap: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  carouselHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
  carouselSpinner: { alignSelf: 'flex-start' },
  carouselEdge: { marginHorizontal: -layout.gutter },
  carouselContent: { paddingHorizontal: layout.gutter, gap: 12, paddingVertical: 2 },
  carouselCard: { width: 104, gap: 6 },
  carouselCover: { width: 104, height: 152, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surface },
  carouselTitle: { fontSize: 13, lineHeight: 17, fontWeight: '500', color: colors.ink },
  reorderCard: { padding: 12, borderRadius: 12, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, gap: 8 },
  reorderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chevron: { width: 8, height: 8, marginRight: 5, borderTopWidth: 2, borderRightWidth: 2,
    borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
  copy: { flex: 1, gap: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const paperStyles = makeStyles(ePaper);
