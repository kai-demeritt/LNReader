import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatBytes, pendingChapters } from './downloads';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { Icon } from './Icon';
import { ModalHeader } from './ModalHeader';
import { day, night, usePalette } from './palette';
import {
  downloadedChapterIds, downloadStorage, progressFor, refreshSavedNovel, removeDownloadedChapters, removeSourceRepository, savedNovels, saveDownloadedChapter,
  saveNovel, saveSourceRepository, sourceRepositories,
} from './reader-state';
import { catalogSource, fetchNovelChapter, fetchRepository, gutenbergSource, type Chapter, type Novel } from './sources';
import { actionText, control, layout } from './ui';

const browseTabs = ['Sources', 'Extensions', 'Migrate'] as const;
type BrowseTab = (typeof browseTabs)[number];

type SourcesScreenProps = { close: () => void; reduceMotion: boolean } & (
  | { embedded: true; active: boolean; onSelect: (novel: Novel) => void;
      initialNovel?: never; loadDetails?: never; onRead?: never }
  | { embedded?: false; active?: never; onSelect?: never; initialNovel: Novel; loadDetails?: boolean;
      onRead: (novel: Novel, index: number) => void }
);

export function SourcesScreen({ initialNovel, close, reduceMotion, onRead, onSelect, embedded, active, loadDetails }: SourcesScreenProps) {
  const colors = usePalette();
  const styles = colors.night ? nightStyles : dayStyles;
  const { top } = useSafeAreaInsets();
  const [repositories, setRepositories] = useState(sourceRepositories);
  const [section, setSection] = useState<BrowseTab>('Sources');
  const [showDownloads, setShowDownloads] = useState(false);
  const [query, setQuery] = useState('');
  const [sourceUrl, setSourceUrl] = useState<string>();
  const [url, setUrl] = useState('');
  const [results, setResults] = useState<Novel[]>([]);
  const [novel, setNovel] = useState(loadDetails ? undefined : initialNovel);
  const [inLibrary, setInLibrary] = useState(!!initialNovel && !loadDetails);
  const [available, setAvailable] = useState(() => novel ? downloadedChapterIds(novel.id) : new Set<string>());
  const [loadError, setLoadError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState('');
  const activeWork = useRef(false);
  const batch = useRef<AbortController | undefined>(undefined);
  const offline = useMemo(() => novel ? downloadStorage(novel.id) : undefined, [novel, available]);
  const downloadedBooks = showDownloads
    ? savedNovels().map(({ novel: book }) => ({ book, storage: downloadStorage(book.id) }))
      .filter(({ storage }) => storage.count > 0) : [];
  const resumeIndex = novel ? Math.max(0, (progressFor(novel.id)?.position ?? 1) - 1) : 0;
  const hasUpcoming = novel?.chapters.some(({ id }, index) => index >= resumeIndex && !available.has(id));

  useEffect(() => () => batch.current?.abort(), []);

  useEffect(() => {
    if (!loadDetails || !initialNovel) return;
    const book = initialNovel;
    let current = true;

    async function openTitle() {
      try {
        const saved = savedNovels().find(({ novel }) => novel.id === book.id)?.novel;
        const details = saved ? (book.epub ? saved : refreshSavedNovel(saved, book))
          : book.epub ? await gutenbergSource.details(book) : book;
        if (!current) return;
        const downloads = downloadedChapterIds(details.id);
        setInLibrary(!!saved);
        setAvailable(downloads);
        setNovel(details);
      } catch (cause) {
        if (!current) return;
        setLoadError(cause instanceof Error && cause.message ? cause.message : 'The source could not be reached.');
      }
    }

    void openTitle();
    return () => { current = false; };
  }, [attempt, initialNovel, loadDetails]);

  useEffect(() => {
    if (!embedded) return;
    let current = true;
    const selected = repositories.find((entry) => entry.url === sourceUrl);
    const sources = selected ? [catalogSource(selected)]
      : sourceUrl === 'gutenberg' ? [gutenbergSource] : [gutenbergSource, ...repositories.map(catalogSource)];
    void Promise.all(sources.map((source) => source.search(query))).then((books) => {
      if (current) setResults(books.flat());
    });
    return () => { current = false; };
  }, [embedded, repositories, query, sourceUrl]);

  function back() {
    if (busy) return;
    setError(undefined);
    setNotice(undefined);
    setCustom(false);
    if (showDownloads) setShowDownloads(false);
    else close();
  }

  const backFromBrowse = useEffectEvent(back);
  useEffect(() => {
    if (!embedded || !active) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      backFromBrowse();
      return true;
    });
    return () => listener.remove();
  }, [active, embedded]);

  async function run(label: string, work: () => Promise<void>) {
    if (activeWork.current) return;
    activeWork.current = true;
    setBusy(label);
    setError(undefined);
    setNotice(undefined);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'The source could not be reached.');
    } finally {
      activeWork.current = false;
      setBusy(undefined);
    }
  }

  function download(book: Novel, chapters: Chapter[]) {
    if (!chapters.length) return;
    void run('Preparing downloads…', async () => {
      const controller = new AbortController();
      batch.current = controller;
      let completed = 0;
      try {
        for (const chapter of chapters) {
          if (controller.signal.aborted) break;
          setBusy(`Downloading ${completed + 1} of ${chapters.length}…`);
          const body = await fetchNovelChapter(book, chapter, controller.signal);
          if (controller.signal.aborted) break;
          saveDownloadedChapter(book.id, chapter.id, body);
          completed++;
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          const reason = cause instanceof Error ? cause.message : 'The source could not be reached.';
          throw new Error(`Saved ${completed} of ${chapters.length}. ${reason}`);
        }
      } finally {
        batch.current = undefined;
        setAvailable(downloadedChapterIds(book.id));
      }
      setNotice(controller.signal.aborted
        ? `Stopped. Saved ${completed} of ${chapters.length} chapters.`
        : `Downloaded ${completed} ${completed === 1 ? 'chapter' : 'chapters'}.`);
    });
  }

  function downloadUpcoming(book: Novel, count: number) {
    download(book, pendingChapters(book.chapters, available, resumeIndex, count));
  }

  function confirmRemoval(book: Novel, chapter?: Chapter) {
    Alert.alert(chapter ? `Remove download for ${chapter.title}?` : 'Remove all downloads?',
      'Your book and reading progress will stay in the library.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => {
          void run('Removing downloads…', async () => {
            removeDownloadedChapters(book.id, chapter?.id);
            setAvailable(downloadedChapterIds(book.id));
            setNotice(chapter ? 'Download removed.' : 'All downloads removed.');
          });
        } },
      ]);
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

  const atBrowseRoot = embedded && !showDownloads;
  const ContentScroll = embedded ? ScrollView : ModalScrollView;
  const content = (
    <View style={[styles.screen, !embedded && { paddingTop: top }]}>
      {atBrowseRoot ? <>
        <Text accessibilityRole="header" style={styles.browseTitle}>Browse</Text>
        <View style={styles.tabStrip}>
          {browseTabs.map((tab) => (
            <FeedbackPressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: section === tab }}
              disabled={!!busy} onPress={() => {
                setSection(tab);
                setError(undefined);
                setNotice(undefined);
              }} style={styles.browseTab}>
              <Text style={[styles.tabLabel, section === tab && styles.activeBrowse]}>{tab}</Text>
              {section === tab && <View style={styles.underline} />}
            </FeedbackPressable>
          ))}
        </View>
      </> : <ModalHeader title={embedded ? 'Downloads' : 'Chapters'} close={back} disabled={!!busy} />}
      {initialNovel && !novel ? <View style={styles.emptyState} accessibilityLiveRegion="polite">
        <Text accessibilityRole="header" style={[styles.title, styles.loadingCopy]}>{initialNovel.title}</Text>
        {loadError ? <>
          <Text accessibilityRole="alert" style={[styles.error, styles.loadingCopy]}>{loadError}</Text>
          <View>
            {button('Retry', () => {
              setLoadError(undefined);
              setAttempt((previous) => previous + 1);
            }, { primary: true })}
          </View>
        </> : <>
          <ActivityIndicator color={colors.accent} />
          <Text style={[styles.secondary, styles.loadingCopy]}>Loading chapters…</Text>
        </>}
      </View> : atBrowseRoot && section === 'Migrate' ? <View style={styles.emptyState}>
        <Icon name="browse" color={colors.muted} />
        <Text style={styles.secondary}>No sources to migrate</Text>
      </View> : <ContentScroll key={novel?.id ?? (showDownloads ? 'downloads' : section)}
        contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {busy && <View style={styles.status} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.accent} /><Text style={[styles.secondary, styles.copy]}>{busy}</Text>
          {batch.current && button('Stop', () => batch.current?.abort(), { whileBusy: true, label: 'Stop download' })}
        </View>}
        {notice && <Text accessibilityLiveRegion="polite" style={styles.secondary}>{notice}</Text>}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {atBrowseRoot && section === 'Extensions' ? <>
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
        </> : novel ? <>
          <View style={styles.hero}>
            {novel.cover && <Image source={{ uri: novel.cover }} resizeMode="cover" style={styles.cover} />}
            <View style={styles.copy}>
              <Text accessibilityRole="header" style={styles.title}>{novel.title}</Text>
              <Text style={styles.secondary}>{[novel.author, novel.source].filter(Boolean).join(' · ')}</Text>
            </View>
          </View>
          {novel.summary && <Text numberOfLines={4} style={styles.secondary}>{novel.summary}</Text>}
          {inLibrary ? <>
            <Text style={styles.secondary}>{offline?.count ?? 0} of {novel.chapters.length} chapters available offline · {formatBytes(offline?.bytes ?? 0)}</Text>
            <View style={styles.actions}>
              {button('Download all', () => download(novel, pendingChapters(novel.chapters, available, 0, novel.chapters.length)),
                { disabled: available.size >= novel.chapters.length })}
              {button('Download next 5', () => downloadUpcoming(novel, 5), { disabled: !hasUpcoming })}
              {button('Download a number', () => setCustom(!custom), { disabled: !hasUpcoming })}
            </View>
            {custom && <View style={styles.actions}>
              <TextInput accessibilityLabel="Number of chapters" value={amount} onChangeText={setAmount}
                style={[styles.input, styles.countInput]} keyboardType="number-pad" editable={!busy}
                placeholder="Chapters" placeholderTextColor={colors.muted} maxLength={4} />
              {button('Download', () => {
                const count = Number(amount);
                if (!/^\d+$/.test(amount) || count < 1) {
                  setError('Enter a whole number of chapters greater than zero.');
                  return;
                }
                setCustom(false);
                downloadUpcoming(novel, count);
              }, { primary: true, disabled: !hasUpcoming })}
            </View>}
            {available.size > 0 && button('Remove all downloads', () => confirmRemoval(novel), { destructive: true })}
          </> : button('Add to library', () => { saveNovel(novel); setInLibrary(true); }, { primary: true })}
          {novel.chapters.map((chapter, index) => (
            <View key={chapter.id} style={[styles.entry, styles.chapter]}>
              <Text style={[styles.title, styles.copy]}>{chapter.title}</Text>
              {available.has(chapter.id) ? <View style={styles.actions}>
                {button('Read', () => onRead?.(novel, index), { label: `Read ${chapter.title}` })}
                {button('Remove', () => confirmRemoval(novel, chapter), { label: `Remove download for ${chapter.title}` })}
              </View>
                : inLibrary ? button('Download', () => download(novel, [chapter]), { label: `Download ${chapter.title}` })
                  : null}
            </View>
          ))}
        </> : showDownloads ? <>
          <Text style={styles.secondary}>
            {formatBytes(downloadedBooks.reduce((total, { storage }) => total + storage.bytes, 0))} downloaded across {downloadedBooks.length} {downloadedBooks.length === 1 ? 'book' : 'books'}
          </Text>
          {downloadedBooks.map(({ book, storage }) => (
            <FeedbackPressable key={book.id} accessibilityRole="button" onPress={() => onSelect?.(book)} style={styles.entry}>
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
            {repositories.map((repository) => sourceFilter(repository.name, repository.url))}
          </ScrollView>
          <View style={styles.actions}>
            {button('Downloads', () => setShowDownloads(true))}
            {button('Source repositories', () => setSection('Extensions'))}
          </View>
          {results.map((item) => (
            <FeedbackPressable key={item.id} accessibilityRole="button" accessibilityLabel={`Browse ${item.title}`}
              disabled={!!busy} onPress={() => onSelect?.(item)} style={styles.entry}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.secondary}>{[item.author, item.source].filter(Boolean).join(' · ')}</Text>
            </FeedbackPressable>
          ))}
          {!results.length && <Text style={styles.secondary}>No matches.</Text>}
        </>}
      </ContentScroll>}
    </View>
  );

  return embedded ? content : (
    <EdgeModal onRequestClose={back} animationType={reduceMotion ? 'none' : 'slide'}>
      {content}
    </EdgeModal>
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
  loadingCopy: { textAlign: 'center' },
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
  countInput: { minWidth: 90 },
  button: { ...control, backgroundColor: colors.surface, alignSelf: 'flex-start', padding: 10, paddingHorizontal: 14 },
  primary: { backgroundColor: colors.accent },
  buttonText: { ...actionText, color: colors.accent, textAlign: 'center' },
  primaryText: { color: colors.selectedText },
  disabled: { opacity: 0.65 },
  title: { fontSize: 17, fontWeight: '600', color: colors.ink },
  secondary: { fontSize: 14, lineHeight: 21, color: colors.muted },
  error: { color: colors.error },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 12, gap: 4 },
  chapter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  copy: { flex: 1 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cover: { width: 58, height: 84, borderRadius: 6, backgroundColor: colors.raised },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
