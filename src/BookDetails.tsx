import { memo, type RefObject, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, BackHandler, Easing, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RemoveBookPrompt } from './RemoveBookPrompt';
import { BookCover } from './BookCover';
import { chapterRows } from './chapter-rows';
import { formatBytes, pendingChapters } from './downloads';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { maxEpubBytes, openEpub } from './epub';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { hapticSelection, hapticSuccess } from './haptics';
import { Icon } from './Icon';
import { isLegacyKavitaSeries, kavitaSeriesBooks } from './kavita';
import { type Book, onlineBook, readingPosition } from './library';
import { ModalHeader } from './ModalHeader';
import { useModalSwipe, useNavigationBackSwipe } from './navigation-motion';
import { day, ePaper, night, usePalette } from './palette';
import {
  allBooksLibraryId, chapterReadStates, downloadedChapterIds, downloadStorage, libraryGroups, libraryMemberships, progressFor,
  refreshSavedNovel, refreshScriptChapters, removeDownloadedChapters, saveDownloadedChapter, savedNovel, saveNovel, setBookLibrary,
  setChaptersRead, type LibraryGroup,
} from './reader-state';
import { fetchNovelChapter, resolveNovel, type Chapter, type Novel } from './sources';
import { actionText, control, layout } from './ui';

type DetailAction = { primary?: boolean; disabled?: boolean; destructive?: boolean; whileBusy?: boolean };

function chapterName(chapter: Chapter) {
  return chapter.volume ? chapter.volume + ', ' + chapter.title : chapter.title;
}

const ChapterRow = memo(function ChapterRow({
  chapter, index, current, saved, readState, feedOnly, busy, showDownload, onOpen, onMenu, onToggleDownload, styles, accentColor, mutedColor,
}: {
  chapter: Chapter;
  index: number;
  current: boolean;
  saved: boolean;
  readState: boolean | undefined;
  feedOnly: boolean;
  busy: boolean;
  showDownload: boolean;
  onOpen: (index: number) => void;
  onMenu: (index: number) => void;
  onToggleDownload: (chapter: Chapter, saved: boolean) => void;
  styles: ReturnType<typeof makeStyles>;
  accentColor: string;
  mutedColor: string;
}) {
  const name = chapterName(chapter);
  const status = [readState === true ? 'Read' : readState === undefined && current ? 'Current chapter' : 'Unread',
    saved && 'Downloaded'].filter(Boolean).join(' · ');
  return (
    <View style={styles.chapterRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${feedOnly ? 'Options for' : 'Read'} ${name}`}
        accessibilityHint={status} accessibilityActions={[{ name: 'chapterOptions', label: 'Chapter options' }]}
        onAccessibilityAction={() => onMenu(index)} onLongPress={() => onMenu(index)} disabled={busy}
        onPress={() => feedOnly ? onMenu(index) : onOpen(index)} style={[styles.chapterLink, current && styles.currentChapter]}>
        <Text style={styles.chapterTitle}>{chapter.title}</Text>
        {(readState !== undefined || current || saved) && <Text style={styles.secondary}>{status}</Text>}
      </Pressable>
      {showDownload && <Pressable accessibilityRole="button"
        accessibilityLabel={saved ? `Remove download for ${name}` : `Download ${name}`}
        disabled={busy} style={styles.downloadAction} onPress={() => onToggleDownload(chapter, saved)}>
        <Icon name={saved ? 'check' : 'download'} color={saved ? accentColor : mutedColor} />
      </Pressable>}
    </View>
  );
});

type BookDetailsProps = {
  active: boolean; book: Book; group?: LibraryGroup; fromBrowse?: boolean; close: () => void; reduceMotion: boolean;
  onSelectBook: (book: Book, fromSeriesList: boolean) => void;
  onRead: (book: Book, chapter?: { index: number; total: number }) => void;
};

export function BookDetails(props: BookDetailsProps) {
  const activeWork = useRef(false);
  const closing = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const opacity = useRef(new Animated.Value(props.reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (props.reduceMotion) {
      opacity.setValue(1);
      return;
    }
    const transition = Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true });
    transition.start();
    return () => transition.stop();
  }, [opacity, props.reduceMotion]);

  function closeDetails() {
    if (activeWork.current || closing.current) return;
    if (props.reduceMotion) {
      props.close();
      return;
    }
    closing.current = true;
    setLeaving(true);
    Animated.timing(opacity, {
      duration: 190, easing: Easing.out(Easing.cubic), toValue: 0, useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) props.close();
    });
  }
  const onBack = useEffectEvent(closeDetails);
  useEffect(() => {
    if (!props.active) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => listener.remove();
  }, [props.active]);
  const swipe = useNavigationBackSwipe(closeDetails, props.active && !leaving);

  return (
    <Animated.View {...swipe} style={[StyleSheet.absoluteFill, { opacity }]}
      pointerEvents={props.active && !leaving ? 'auto' : 'none'}>
      <BookDetailsContent key={`${props.book.id}:${props.book.online?.kavita?.bookId ?? ''}`}
        {...props} onRequestClose={closeDetails} activeWork={activeWork} />
    </Animated.View>
  );
}

function BookDetailsContent({ active, book, group, fromBrowse, close, onRequestClose, onSelectBook, onRead, activeWork, reduceMotion }: BookDetailsProps & {
  onRequestClose: () => void;
  activeWork: RefObject<boolean>;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, bottom, left, right } = useSafeAreaInsets();
  const opensKavitaSeries = !!book.online?.kavita && book.online.kavita.bookId === undefined
    && (fromBrowse || isLegacyKavitaSeries(book.online));
  const [resolved, setResolved] = useState(fromBrowse || opensKavitaSeries ? undefined : book);
  const [series, setSeries] = useState<{ books: Novel[]; legacy?: Novel }>();
  const [inLibrary, setInLibrary] = useState(() => !book.online || !!savedNovel(book.id));
  const [available, setAvailable] = useState(() => downloadedChapterIds(book.id));
  const [chapterStates, setChapterStates] = useState(() => chapterReadStates(book.id));
  const [chapterMenu, setChapterMenu] = useState<number>();
  const [coverOpen, setCoverOpen] = useState(false);
  const coverSwipe = useModalSwipe('down', () => setCoverOpen(false), active && coverOpen);
  const [fileBytes, setFileBytes] = useState<number>();
  const [localCount, setLocalCount] = useState(0);
  const [loadError, setLoadError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [manage, setManage] = useState(false);
  const [librarySheet, setLibrarySheet] = useState<'groups' | 'remove'>();
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState('');
  const [memberships, setMemberships] = useState(libraryMemberships);
  const [groups] = useState(() => libraryGroups());
  const batch = useRef<AbortController | undefined>(undefined);
  const novel = resolved?.online;
  const shown = resolved ?? book;
  const feedOnly = !!novel?.royalRoad;
  const offline = novel && !feedOnly ? downloadStorage(book.id) : undefined;
  const progress = progressFor(book.id);
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const chapters = useMemo<Chapter[]>(() => novel?.chapters ?? Array.from({ length: localCount }, (_, index) => ({
    id: String(index), title: `Chapter ${index + 1}`,
  })), [novel, localCount]);
  const rows = useMemo(() => chapterRows(chapters, collapsed), [chapters, collapsed]);
  function toggleVolume(index: number) {
    setCollapsed(current => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }
  const savedIndex = Math.max(0, Math.min(chapters.length - 1, (progress?.position ?? 1) - 1));
  // Existing progress may predate chapter tracking. Revisit an earlier chapter only if it was marked unread.
  const reopenedIndex = chapters.findIndex(({ id }, index) => index < savedIndex && chapterStates.get(id) === false);
  const nextUnread = chapters.findIndex(({ id }, index) => index >= savedIndex && chapterStates.get(id) !== true);
  const resumeIndex = reopenedIndex !== -1 ? reopenedIndex : nextUnread !== -1 ? nextUnread : savedIndex;
  const hasUpcoming = novel?.chapters.some(({ id }, index) => index >= resumeIndex && !available.has(id));
  function bookRemoved() {
    setLibrarySheet(undefined);
    if (!book.online) {
      close();
      return;
    }
    setInLibrary(false);
    setMemberships(libraryMemberships());
    setAvailable(downloadedChapterIds(book.id));
    setChapterStates(chapterReadStates(book.id));
    setSeries(current => current && { books: current.books });
    setManage(false);
    setCustom(false);
    setAmount('');
    setError(undefined);
    setNotice('Removed from library.');
  }

  function toggleLibraryEntry(libraryId: number) {
    if (libraryId === allBooksLibraryId) {
      if (inLibrary) {
        setLibrarySheet('remove');
      } else if (novel) {
        try {
          saveNovel(novel);
          hapticSuccess();
          setInLibrary(true);
          setNotice(undefined);
          setError(undefined);
        } catch {
          setError('Could not add this book to the library.');
        }
      }
      return;
    }

    hapticSelection();
    const checked = memberships.some(({ libraryId: id, bookId }) => id === libraryId && bookId === book.id);
    try {
      if (!inLibrary && novel) {
        saveNovel(novel);
        setInLibrary(true);
        setNotice(undefined);
      }
      setBookLibrary(book.id, libraryId, !checked);
      setMemberships(libraryMemberships());
      setError(undefined);
    } catch {
      setError('Could not update this library.');
    }
  }
  const openOnlyBook = useEffectEvent((novel: Novel) => onSelectBook(onlineBook(novel), false));

  useEffect(() => {
    if (active) setChapterStates(chapterReadStates(book.id));
  }, [active, book.id]);

  useEffect(() => () => batch.current?.abort(), []);

  useEffect(() => {
    let current = true;
    async function load() {
      if (book.online && (fromBrowse || opensKavitaSeries)) {
        const incoming = book.online;
        try {
          const saved = savedNovel(book.id);
          let target = incoming;
          if (opensKavitaSeries) {
            const downloaded = downloadedChapterIds(book.id);
            const legacy = isLegacyKavitaSeries(saved) ? saved : undefined;
            const books = await kavitaSeriesBooks(incoming, saved, downloaded);
            if (!current) return;
            if (books.length > 1 || legacy) {
              setAvailable(downloaded);
              setSeries({ books, legacy });
              return;
            }
            if (books[0].id !== book.id) {
              openOnlyBook(books[0]);
              return;
            }
            target = books[0];
          }
          let details: Novel;
          if (saved && target.plugin?.isolated && !target.chapters.length) {
            try {
              const latest = await resolveNovel(target);
              if (!current) return;
              details = refreshScriptChapters(saved, latest);
              if (details === saved) setNotice('No updated chapters available. Showing the saved list.');
            } catch {
              if (!current) return;
              details = saved;
              setNotice('Could not refresh chapters. Showing the saved list.');
            }
          } else {
            details = saved ? (target.chapters.length ? refreshSavedNovel(saved, target) : saved)
              : await resolveNovel(target);
          }
          if (!current) return;
          setAvailable(downloadedChapterIds(book.id));
          setInLibrary(!!saved);
          setResolved(onlineBook(details));
        } catch (cause) {
          if (current) setLoadError(cause instanceof Error ? cause.message : 'Could not load this book.');
        }
      } else if (book.file) {
        try {
          const file = await book.file();
          if (!current) return;
          setFileBytes(file.size ?? undefined);
          if (book.format === 'epub' && file.size <= maxEpubBytes) {
            const bytes = await file.bytes();
            if (current) setLocalCount(openEpub(bytes).count);
          }
        } catch {
          // Leave the reading action available so the reader can report file errors.
        }
      }
    }
    void load();
    return () => { current = false; };
  }, [book, fromBrowse, opensKavitaSeries, attempt]);

  async function run(label: string, work: () => void | Promise<void>) {
    if (activeWork.current) return;
    activeWork.current = true;
    setBusy(label);
    setError(undefined);
    setNotice(undefined);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'Could not complete this action.');
    } finally {
      activeWork.current = false;
      setBusy(undefined);
    }
  }

  function read(index?: number) {
    if (!resolved || activeWork.current || feedOnly) return;
    const selected = index ?? (chapters.length ? resumeIndex : undefined);
    if (selected !== undefined && !chapters[selected]) return;
    onRead(resolved, selected === undefined ? undefined : { index: selected, total: chapters.length });
  }

  function markChapters(indexes: number[], isRead: boolean) {
    try {
      const restartPosition = progress && indexes.includes(progress.position - 1) ? progress.position : undefined;
      setChaptersRead(book.id, indexes.map((index) => chapters[index].id), isRead, restartPosition);
      setChapterStates(chapterReadStates(book.id));
      setError(undefined);
      setChapterMenu(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update chapter status.');
      setChapterMenu(undefined);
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
    Alert.alert(chapter ? `Remove download for ${chapterName(chapter)}?` : 'Remove all downloads?',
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

  function button(label: string, action: () => void, options: DetailAction = {}) {
    const disabled = options.disabled || (!!busy && !options.whileBusy);
    return <Pressable accessibilityRole="button" disabled={disabled} onPress={action}
      style={[styles.button, options.primary && styles.primary, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, options.primary && styles.primaryText, options.destructive && styles.error]}>{label}</Text>
    </Pressable>;
  }

  const handleChapterOpen = useCallback((index: number) => {
    read(index);
  }, [resolved, feedOnly, chapters.length, resumeIndex]);

  const handleChapterMenu = useCallback((index: number) => {
    setChapterMenu(index);
  }, []);

  const handleToggleDownload = useCallback((chapter: Chapter, saved: boolean) => {
    if (!novel) return;
    if (saved) confirmRemoval(novel, chapter);
    else download(novel, [chapter]);
  }, [novel]);

  const headerContent = (
    <View style={styles.headerBlock}>
      <View style={styles.hero}>
        {shown.cover ? <Pressable accessibilityRole="button" accessibilityLabel="View full-screen cover"
          onPress={() => setCoverOpen(true)}>
          <BookCover cover={shown.cover} large saveFor={inLibrary ? shown.id : undefined} />
        </Pressable> : <BookCover large />}
        <View style={styles.heroCopy}>
          <Text accessibilityRole="header" style={styles.title}>{shown.title}</Text>
          {shown.author && <Text style={styles.secondary}>{shown.author}</Text>}
          <Text style={styles.secondary}>{shown.online?.source ?? shown.format.toUpperCase()}</Text>
          {(!opensKavitaSeries || resolved || series?.legacy) && <Text style={styles.secondary}>{readingPosition(shown, progress)}</Text>}
        </View>
      </View>
      {!resolved && !series && <View style={styles.detail} accessibilityLiveRegion="polite">
        {loadError ? <>
          <Text accessibilityRole="alert" style={styles.error}>{loadError}</Text>
          {button('Retry', () => { setLoadError(undefined); setAttempt((previous) => previous + 1); })}
        </> : <View style={styles.status}>
          {!reduceMotion && <ActivityIndicator color={colors.accent} />}
          <Text style={styles.secondary}>{opensKavitaSeries ? 'Loading books…' : 'Loading chapters…'}</Text>
        </View>}
      </View>}
      {series && <View style={styles.detail}>
        <Text accessibilityRole="header" style={styles.chapterHeading}>{series.books.length} {series.books.length === 1 ? 'book' : 'books'}</Text>
        {series.books.map((entry) => {
          const legacy = series.legacy;
          const index = legacy?.chapters.findIndex(({ kavitaFile, id }) =>
            kavitaFile?.id === entry.kavita?.bookId && available.has(id)) ?? -1;
          return (
            <View key={entry.id} style={styles.chapterRow}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Open ${entry.title}`}
                onPress={() => onSelectBook(onlineBook(entry), true)} style={styles.chapterLink}>
                <Text style={styles.chapterTitle}>{entry.title}</Text>
              </Pressable>
              {legacy && index >= 0 && <Pressable accessibilityRole="button" accessibilityLabel={`Read previous download of ${entry.title}`}
                onPress={() => onRead(onlineBook(legacy), { index, total: legacy.chapters.length })} style={styles.downloadAction}>
                <Icon name="download" color={colors.accent} />
              </Pressable>}
            </View>
          );
        })}
        {series.legacy && !!available.size && <Text style={styles.secondary}>Use the download icon to open a previously saved copy.</Text>}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {notice && <Text accessibilityLiveRegion="polite" style={styles.secondary}>{notice}</Text>}
      </View>}
      {resolved && <>
        <View style={styles.actions}>
          {novel && !inLibrary && <Pressable accessibilityRole="button" disabled={!!busy} style={styles.toolbarAction}
            onPress={() => setLibrarySheet('groups')}>
            <Icon name="add" color={colors.accent} />
            <Text style={styles.buttonText}>Add to library</Text>
          </Pressable>}
          {inLibrary && <Pressable accessibilityRole="button" accessibilityLabel="Manage library membership"
            accessibilityState={{ expanded: !!librarySheet }} disabled={!!busy} style={styles.toolbarAction}
            onPress={() => setLibrarySheet('groups')}>
            <Icon name="library" color={colors.accent} />
            <Text style={styles.buttonText}>In library</Text>
          </Pressable>}
          {inLibrary && novel && !feedOnly && <Pressable accessibilityRole="button" accessibilityLabel="Manage downloads"
            accessibilityState={{ expanded: manage }} disabled={!!busy} style={styles.toolbarAction} onPress={() => setManage(!manage)}>
            <Icon name="download" color={colors.accent} />
            <Text style={styles.buttonText}>Downloads</Text>
          </Pressable>}
          {inLibrary && <Pressable accessibilityRole="button" accessibilityLabel="Remove from library"
            disabled={!!busy} style={styles.toolbarAction} onPress={() => setLibrarySheet('remove')}>
            <Text style={[styles.buttonText, styles.error]}>Remove</Text>
          </Pressable>}
        </View>
        {shown.summary && <View style={styles.detail}>
          <Text style={styles.label}>Summary</Text>
          <Text style={styles.summary} numberOfLines={expanded ? undefined : 3}>{shown.summary}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={styles.linkButton}
            onPress={() => setExpanded(!expanded)}>
            <Text style={styles.buttonText}>{expanded ? 'Show less' : 'Read full summary'}</Text>
          </Pressable>
        </View>}
        {feedOnly ? <Text style={styles.secondary}>This feed lists releases only. Install an authorized source for this book in Browse → Extensions, then switch editions in Browse → Migrate.</Text>
          : <View style={styles.detail}>
          <Text style={styles.label}>Offline storage</Text>
          <Text style={styles.secondary}>{offline
            ? `${formatBytes(offline.bytes)} · ${offline.count} ${offline.count === 1 ? 'chapter' : 'chapters'}`
            : fileBytes === undefined ? 'Unavailable' : formatBytes(fileBytes)}</Text>
        </View>}
        {busy && <View style={styles.status} accessibilityLiveRegion="polite">
          {!reduceMotion && <ActivityIndicator color={colors.accent} />}
          <Text style={[styles.secondary, styles.copy]}>{busy}</Text>
          {batch.current && button('Stop download', () => batch.current?.abort(), { whileBusy: true })}
        </View>}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {notice && <Text accessibilityLiveRegion="polite" style={styles.secondary}>{notice}</Text>}
        {novel && manage && <View style={styles.detail}>
          <View style={styles.actions}>
            {button('Download all', () => download(novel, pendingChapters(novel.chapters, available, 0, novel.chapters.length)),
              { disabled: available.size >= novel.chapters.length })}
            {button('Download next 5', () => downloadUpcoming(novel, 5), { disabled: !hasUpcoming })}
            {button('Download a number', () => setCustom(!custom), { disabled: !hasUpcoming })}
          </View>
          {custom && <View style={styles.actions}>
            <TextInput accessibilityLabel="Number of chapters" value={amount} onChangeText={setAmount}
              style={styles.countInput} keyboardType="number-pad" editable={!busy}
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
        </View>}
        {chapters.length > 0 && <View style={styles.detail}>
          <Text accessibilityRole="header" style={styles.chapterHeading}>
            {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}
          </Text>
        </View>}
      </>}
    </View>
  );

  return (
      <View style={[styles.screen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>
        <ModalHeader title={series ? 'Series' : 'Book Details'} close={onRequestClose} disabled={!!busy} />
        <FlatList
          data={resolved ? rows : []}
          keyExtractor={item => `${item.kind}:${item.index}`}
          ListHeaderComponent={headerContent}
          ListFooterComponent={<View style={[styles.readSpace, { height: 84 + bottom }]} />}
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          maxToRenderPerBatch={24}
          windowSize={7}
          removeClippedSubviews
          renderItem={({ item }) => item.kind === 'volume' ? (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: item.expanded }}
              onPress={() => toggleVolume(item.index)} style={styles.volume}>
              <Text style={[styles.volumeTitle, styles.copy]}>{item.title}</Text>
              <Text style={styles.secondary}>{item.count} {item.count === 1 ? 'chapter' : 'chapters'}</Text>
              <View style={[styles.arrow, item.expanded && styles.openArrow]} />
            </Pressable>
          ) : (
            <ChapterRow
              chapter={item.chapter}
              index={item.index}
              current={!!progress && savedIndex === item.index}
              saved={available.has(item.chapter.id)}
              readState={chapterStates.get(item.chapter.id)}
              feedOnly={feedOnly}
              busy={!!busy}
              showDownload={!!novel && inLibrary && !feedOnly}
              onOpen={handleChapterOpen}
              onMenu={handleChapterMenu}
              onToggleDownload={handleToggleDownload}
              styles={styles}
              accentColor={colors.accent}
              mutedColor={colors.muted}
            />
          )}
        />
        {resolved && !feedOnly && <Pressable accessibilityRole="button" onPress={() => read()} disabled={!!busy}
          style={[styles.readButton, { right: layout.gutter + right, bottom: Math.max(12, bottom) }, busy && styles.disabled]}>
          {busy && !reduceMotion ? <ActivityIndicator size="small" color={colors.selectedText} /> : <View style={styles.play} />}
          <Text style={styles.primaryText}>{progress || chapterStates.size ? 'Resume Reading' : 'Start Reading'}</Text>
        </Pressable>}
        {active && coverOpen && shown.cover && <EdgeModal animationType={reduceMotion ? 'none' : 'fade'}
          onRequestClose={() => setCoverOpen(false)}>
          <View {...coverSwipe} style={[styles.screen, { paddingTop: top, paddingBottom: bottom, paddingLeft: left, paddingRight: right }]}
            onAccessibilityEscape={() => setCoverOpen(false)}>
            <ModalHeader close={() => setCoverOpen(false)} sheet />
            <View style={styles.coverPreview}><BookCover cover={shown.cover} fullscreen /></View>
          </View>
        </EdgeModal>}
        <EdgeModal visible={active && !!librarySheet} transparent animationType={reduceMotion ? 'none' : 'fade'}
          onRequestClose={() => setLibrarySheet(undefined)}>
          <View style={styles.menuOverlay}>
            <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setLibrarySheet(undefined)} />
            <View style={styles.menuSheet} accessibilityViewIsModal>
              <ModalHeader title={librarySheet === 'remove' ? 'Remove book?' : 'Libraries'}
                close={() => setLibrarySheet(undefined)} cancel={librarySheet === 'remove'} sheet />
              <ModalScrollView contentContainerStyle={styles.menuContent}>
                {librarySheet === 'remove' ? <RemoveBookPrompt book={shown} onRemoved={bookRemoved}
                  cancel={() => setLibrarySheet(undefined)} /> : groups.map((entry) => {
                  const isAll = entry.id === allBooksLibraryId;
                  const checked = isAll
                    ? inLibrary
                    : memberships.some(({ libraryId, bookId }) => libraryId === entry.id && bookId === book.id);
                  const title = isAll ? 'All books' : entry.name;
                  return (
                    <Pressable key={entry.id} accessibilityRole="checkbox" accessibilityState={{ checked }} disabled={!!busy}
                      accessibilityLabel={title} onPress={() => void toggleLibraryEntry(entry.id)} style={styles.libraryRow}>
                      <Text style={styles.chapterTitle}>{title}</Text>
                      <Text style={styles.buttonText}>{checked ? '✓' : '+'}</Text>
                    </Pressable>
                  );
                })}
              </ModalScrollView>
            </View>
          </View>
        </EdgeModal>
        <EdgeModal visible={active && chapterMenu !== undefined} transparent animationType={reduceMotion ? 'none' : 'fade'}
          onRequestClose={() => setChapterMenu(undefined)}>
          <View style={styles.menuOverlay}>
            <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setChapterMenu(undefined)} />
            <View style={styles.menuSheet} accessibilityViewIsModal>
              <ModalHeader title={chapterMenu === undefined ? 'Chapter options' : chapterName(chapters[chapterMenu])}
                close={() => setChapterMenu(undefined)} cancel sheet />
              {chapterMenu !== undefined && <ModalScrollView contentContainerStyle={styles.menuContent}>
                {button('Mark as read', () => markChapters([chapterMenu], true))}
                {button('Mark as unread', () => markChapters([chapterMenu], false))}
                {button('Mark previous chapters as read',
                  () => markChapters(Array.from({ length: chapterMenu }, (_, index) => index), true), { disabled: chapterMenu === 0 })}
                {button('Mark this and previous chapters as read',
                  () => markChapters(Array.from({ length: chapterMenu + 1 }, (_, index) => index), true), { disabled: chapterMenu === 0 })}
              </ModalScrollView>}
            </View>
          </View>
        </EdgeModal>
      </View>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  coverPreview: { flex: 1 },
  menuOverlay: { flex: 1, backgroundColor: '#0006', justifyContent: 'flex-end' },
  menuSheet: { backgroundColor: colors.paper, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '80%' },
  menuContent: { paddingHorizontal: layout.gutter, paddingTop: 12, gap: 10 },
  content: { width: '100%', alignSelf: 'center', maxWidth: layout.contentWidth, paddingHorizontal: layout.gutter, paddingTop: layout.gutter },
  headerBlock: { gap: 12, paddingBottom: 4 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingBottom: 4 },
  heroCopy: { flex: 1, gap: 5 },
  title: { color: colors.ink, fontSize: 25, fontWeight: '700' },
  secondary: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  summary: { color: colors.ink, fontSize: 15, lineHeight: 22 },
  detail: { gap: 8, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  label: { ...actionText, color: colors.accent },
  linkButton: { ...control, alignSelf: 'flex-start' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  copy: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  toolbarAction: { ...control, flexDirection: 'row', gap: 6, paddingHorizontal: 10 },
  downloadAction: control,
  button: { ...control, alignSelf: 'flex-start', backgroundColor: colors.surface, paddingHorizontal: 14 },
  buttonText: { ...actionText, color: colors.accent },
  primary: { backgroundColor: colors.accent },
  primaryText: { ...actionText, fontWeight: '700', color: colors.selectedText },
  disabled: { opacity: 0.55 },
  error: { color: colors.error },
  countInput: { ...control, minWidth: 90, borderColor: colors.border, borderWidth: 1, paddingHorizontal: 12, color: colors.ink },
  volume: { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.surface,
    borderRadius: 14, minHeight: layout.controlSize, marginTop: 10, paddingVertical: 12, paddingHorizontal: 16 },
  volumeTitle: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  arrow: { width: 8, height: 8, borderTopWidth: 2, borderRightWidth: 2, borderColor: colors.accent,
    transform: [{ rotate: '45deg' }] },
  openArrow: { transform: [{ rotate: '135deg' }] },
  chapterHeading: { color: colors.ink, fontSize: 18, fontWeight: '700', marginBottom: 2 },
  chapterRow: { flexDirection: 'row', alignItems: 'center', gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  chapterLink: { flex: 1, minHeight: 54, paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center', gap: 3 },
  currentChapter: { backgroundColor: colors.surface, borderRadius: 10 },
  chapterTitle: { color: colors.ink, fontSize: 16, fontWeight: '500' },
  libraryRow: { ...control, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 10 },
  readSpace: { height: 58 },
  readButton: { ...control, position: 'absolute', flexDirection: 'row', gap: 10, minHeight: 52, paddingHorizontal: 18,
    backgroundColor: colors.accent, elevation: 3, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  play: { width: 0, height: 0, borderTopWidth: 6, borderBottomWidth: 6, borderLeftWidth: 9,
    borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: colors.selectedText },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const paperStyles = makeStyles(ePaper);
