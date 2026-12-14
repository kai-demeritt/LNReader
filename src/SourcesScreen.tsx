import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ExtensionSettings, type Extension } from './ExtensionSettings';
import { FeedbackPressable } from './FeedbackPressable';
import { Icon } from './Icon';
import { configuredKavitaServer, kavitaSource } from './kavita';
import { day, ePaper, night, usePalette } from './palette';
import { PluginRepositoriesScreen } from './PluginRepositoriesScreen';
import { disablePlugin, enablePlugin, pluginName, pluginSettings, type PluginId } from './plugin-repositories';
import { sourceRepositories } from './reader-state';
import { followedRoyalRoad, royalRoadChapterCatalog, royalRoadName } from './royal-road';
import { pluginSource, catalogSource, gutenbergSource, type Novel } from './sources';
import { actionText, control, layout } from './ui';

const kavitaFilter = 'kavita';
const royalRoadFilter = 'royal-road';
const pluginFilterPrefix = 'plugin:';
const browseTabs = ['Sources', 'Extensions', 'Migrate'] as const;
type BrowseTab = (typeof browseTabs)[number];

export function SourcesScreen({ close, onSelect, active, reduceMotion }: {
  close: () => void; onSelect: (novel: Novel) => void; active: boolean; reduceMotion: boolean;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const [plugins, setPlugins] = useState(pluginSettings);
  const [showPluginRepositories, setShowPluginRepositories] = useState(false);
  const [repositories, setRepositories] = useState(sourceRepositories);
  const [royalRoad, setRoyalRoad] = useState(followedRoyalRoad);
  const [royalRoadCatalog, setRoyalRoadCatalog] = useState(royalRoadChapterCatalog);
  const repositoryCatalog = plugins.royalRoadCatalog?.catalog;
  const [kavitaServer, setKavitaServer] = useState<string>();
  const [extension, setExtension] = useState<Extension>();
  const [catalogError, setCatalogError] = useState<string>();
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [section, setSection] = useState<BrowseTab>('Sources');
  const [query, setQuery] = useState('');
  const [sourceUrl, setSourceUrl] = useState<string>();
  const royalRoadVisible = plugins.enabled.includes('royalroad') || royalRoad.length > 0 || !!royalRoadCatalog;
  const enabledPluginIds = plugins.enabled.filter(
    (id) => !(id === 'royalroad' && (royalRoadCatalog || repositoryCatalog)),
  );
  const [results, setResults] = useState<Novel[]>([]);
  useEffect(() => {
    let current = true;
    void configuredKavitaServer().then((server) => {
      if (!current || !server) return;
      setKavitaServer(server);
    }).catch(() => {});
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (!active || section !== 'Sources') return;
    setCatalogError(undefined);
    const controller = new AbortController();
    const selected = repositories.find((entry) => entry.url === sourceUrl);
    const selectedPluginId = sourceUrl?.startsWith(pluginFilterPrefix)
      ? sourceUrl.slice(pluginFilterPrefix.length)
      : undefined;
    const royalCatalogs = [royalRoadCatalog, repositoryCatalog]
      .filter((catalog) => catalog !== undefined)
      .filter((catalog, index, catalogs) => catalogs.findIndex(({ url }) => url === catalog.url) === index)
      .map(catalogSource);

    if (sourceUrl === kavitaFilter) {
      setResults([]);
      setLoadingCatalog(true);
      const timer = kavitaServer ? setTimeout(() => {
        void kavitaSource(kavitaServer, controller.signal).search(query).then((books) => {
          if (!controller.signal.aborted) setResults(books);
        }).catch((cause) => {
          if (!controller.signal.aborted) setCatalogError(cause instanceof Error ? cause.message : 'Could not load Kavita.');
        }).finally(() => {
          if (!controller.signal.aborted) setLoadingCatalog(false);
        });
      }, 300) : undefined;
      return () => { clearTimeout(timer); controller.abort(); };
    }

    if (selectedPluginId) {
      const remote = selectedPluginId !== 'lnreader-samples';
      if (remote) {
        setResults([]);
        setLoadingCatalog(true);
      } else {
        setLoadingCatalog(false);
      }
      const timer = setTimeout(() => {
        void pluginSource(selectedPluginId).search(query).then((books) => {
          if (!controller.signal.aborted) setResults(books);
        }).catch((cause) => {
          if (!controller.signal.aborted) {
            setResults([]);
            setCatalogError(cause instanceof Error ? cause.message : 'Could not load source.');
          }
        }).finally(() => {
          if (!controller.signal.aborted) setLoadingCatalog(false);
        });
      }, remote ? 300 : 0);
      return () => { clearTimeout(timer); controller.abort(); };
    }

    const pluginSources = enabledPluginIds.map((id) => pluginSource(id));
    const sources = selected ? [catalogSource(selected)]
      : sourceUrl === 'gutenberg' ? [gutenbergSource]
      : sourceUrl === royalRoadFilter ? royalCatalogs
        : [gutenbergSource, ...repositories.map(catalogSource), ...royalCatalogs, ...pluginSources];
    const followed = royalCatalogs.length === 0 && (!sourceUrl || sourceUrl === royalRoadFilter)
      ? royalRoad.filter(({ title }) => title.toLowerCase().includes(query.trim().toLowerCase())) : [];
    setLoadingCatalog(false);
    void Promise.allSettled(sources.map((source) => source.search(query))).then((outcomes) => {
      if (controller.signal.aborted) return;
      const books = outcomes.flatMap((outcome) => outcome.status === 'fulfilled' ? outcome.value : []);
      const failed = outcomes.find((outcome) => outcome.status === 'rejected') as PromiseRejectedResult | undefined;
      setResults([...books, ...followed]);
      if (!books.length && !followed.length && failed) {
        setCatalogError(failed.reason instanceof Error ? failed.reason.message : 'Could not load sources.');
      }
    });
    return () => controller.abort();
  }, [active, enabledPluginIds.join(','), kavitaServer, query, repositories, royalRoad, royalRoadCatalog, repositoryCatalog, section, sourceUrl]);

  useEffect(() => {
    if (!active || extension || showPluginRepositories) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => listener.remove();
  }, [active, close, extension, showPluginRepositories]);

  function browsePlugin(id: PluginId) {
    setShowPluginRepositories(false);
    if (id === 'royalroad' && (royalRoadCatalog || repositoryCatalog)) {
      setSection('Sources');
      setSourceUrl(royalRoadFilter);
      setQuery('');
      return;
    }
    setSection('Sources');
    setSourceUrl(`${pluginFilterPrefix}${id}`);
    setQuery('');
  }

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

  return (
    <View style={styles.screen}>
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
      {section === 'Migrate' ? <View style={styles.emptyState}>
        <Icon name="browse" color={colors.muted} />
        <Text style={styles.secondary}>No sources to migrate</Text>
      </View> : <ScrollView key={section}
        contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {section === 'Extensions' ? <>
          {button('Plugin repositories', () => setShowPluginRepositories(true))}
          {extensionRow('Kavita', kavitaServer ?? 'Connect to a Kavita library', { kind: 'kavita' })}
          {extensionRow(royalRoadName, (royalRoadCatalog ?? repositoryCatalog)?.name ?? 'Connect a chapter catalog', { kind: 'royal-road' })}
          {repositories.map((repository) => <View key={repository.url}>
            {extensionRow(repository.name, repository.url, { kind: 'repository', repository })}
          </View>)}
          {extensionRow('Add catalog repository', 'Connect to an HTTPS book catalog', { kind: 'repository' })}
        </> : <>
          <TextInput accessibilityLabel="Search novels" value={query} onChangeText={setQuery} style={styles.input}
            placeholder="Search titles or authors" placeholderTextColor={colors.muted} autoCorrect={false} />
          <ScrollView horizontal style={styles.sourceRail} contentContainerStyle={styles.sourceRailContent}
            showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {sourceFilter('All sources')}
            {sourceFilter('Project Gutenberg', 'gutenberg')}
            {kavitaServer && sourceFilter('Kavita', kavitaFilter)}
            {royalRoadVisible && sourceFilter(royalRoadName, royalRoadFilter)}
            {enabledPluginIds.map((id) => sourceFilter(pluginName(id, plugins), `${pluginFilterPrefix}${id}`))}
            {repositories.map((repository) => sourceFilter(repository.name, repository.url))}
          </ScrollView>
          <View style={styles.actions}>
            {sourceUrl === royalRoadFilter
              ? repositoryCatalog
                ? button('Manage repository catalog', () => setShowPluginRepositories(true))
                : button('Manage Royal Road', () => setExtension({ kind: 'royal-road' }))
              : button('Source repositories', () => setSection('Extensions'))}
          </View>
          {results.map((item) => (
            <FeedbackPressable key={item.id} accessibilityRole="button" accessibilityLabel={`Browse ${item.title}`}
              onPress={() => onSelect(item)} style={styles.entry}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.secondary}>{[item.author, item.source].filter(Boolean).join(' · ')}</Text>
            </FeedbackPressable>
          ))}
          {loadingCatalog && (reduceMotion ? <Text style={styles.secondary}>Searching source…</Text>
            : <ActivityIndicator accessibilityLabel="Searching source" color={colors.accent} />)}
          {catalogError && <Text accessibilityRole="alert" style={styles.error}>{catalogError}</Text>}
          {!loadingCatalog && !catalogError && !results.length && <Text style={styles.secondary}>No matches.</Text>}
        </>}
      </ScrollView>}
      {showPluginRepositories && <PluginRepositoriesScreen state={plugins} onChange={setPlugins}
        close={() => setShowPluginRepositories(false)} reduceMotion={reduceMotion}
        onEnable={async (id, repositoryUrl) => setPlugins(await enablePlugin(id, repositoryUrl))}
        onDisable={(id) => {
          setPlugins(disablePlugin(id));
          if (sourceUrl === (id === 'royalroad' ? royalRoadFilter : `${pluginFilterPrefix}${id}`)) setSourceUrl(undefined);
        }}
        onBrowse={browsePlugin} />}
      {extension && <ExtensionSettings extension={extension} server={kavitaServer} reduceMotion={reduceMotion}
        royalRoad={royalRoad} onRoyalRoadChanged={setRoyalRoad}
        royalRoadCatalog={royalRoadCatalog} onRoyalRoadCatalogChanged={setRoyalRoadCatalog}
        onRoyalRoadBrowse={() => {
          setExtension(undefined);
          setSection('Sources');
          setSourceUrl(royalRoadFilter);
          setQuery('');
        }}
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
const paperStyles = makeStyles(ePaper);
