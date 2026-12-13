import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, AppState, BackHandler, Easing, PixelRatio, Platform, StatusBar, StyleSheet, Text, useColorScheme, View } from 'react-native';
import Pdf, { type PdfRef } from 'react-native-pdf';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { CenteredBar } from './src/CenteredBar';
import { type Location, epubPage } from './src/epub-page';
import { maxEpubBytes, openEpub } from './src/epub';
import { FeedbackPressable as Pressable } from './src/FeedbackPressable';
import { HomeScreen } from './src/HomeScreen';
import { type HomeSettings, homeSettings, saveHomeSetting } from './src/home-settings';
import { Icon } from './src/Icon';
import { type Book, allBooks, onlineBook } from './src/library';
import { errorMessage as message } from './src/LibraryScreen';
import { downloadedChapterIds, downloadedChapters, progressFor, recordBookOpened, saveProgress, saveSetting, setting } from './src/reader-state';
import { type ReadingSettings, readingSettings, readingSettingsFor, saveBookSettings, saveReadingSetting } from './src/reading-settings';
import { SourcesScreen } from './src/SourcesScreen';
import { type Novel } from './src/sources';
import { SettingsScreen } from './src/SettingsScreen';
import { day, night, PaletteContext, usePalette } from './src/palette';
import { actionText, control, layout } from './src/ui';

type Epub = ReturnType<typeof openEpub>;
type Publication = { format: 'epub'; epub: Epub } | { format: 'pdf'; uri: string };
type Overlay = { visible: boolean; opacity: Animated.Value };
const toolbarHeight = 56;
const progressHeight = 56;

function ReaderOverlay({ edge, visible, opacity, children }: Overlay & {
  edge: 'top' | 'bottom'; children: ReactNode;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const placement = edge === 'top' ? { top: 0, paddingTop: insets.top } : { bottom: 0, paddingBottom: insets.bottom };
  return (
    <Animated.View style={[styles.overlay, placement, { opacity }]}
      pointerEvents={visible ? 'auto' : 'none'} accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
      {children}
    </Animated.View>
  );
}

function ReaderProgress({ overlay, position, previous, next, first, last }: {
  overlay: Overlay;
  position?: { page: number; total: number };
  previous?: () => void;
  next?: () => void;
  first?: boolean;
  last?: boolean;
}) {
  const styles = useStyles();
  return (
    <ReaderOverlay edge="bottom" {...overlay}>
      <CenteredBar
        style={styles.controls}
        sideWidth={52}
        leading={previous && (
          <Pressable accessibilityRole="button" accessibilityLabel="Previous page"
            accessibilityState={{ disabled: first }}
            disabled={first} onPress={previous} style={styles.control}>
            <View style={[styles.chevron, styles.previousChevron, first && styles.disabled]} />
          </Pressable>
        )}
        trailing={next && (
          <Pressable accessibilityRole="button" accessibilityLabel="Next page"
            accessibilityState={{ disabled: last }}
            disabled={last} onPress={next} style={styles.control}>
            <View style={[styles.chevron, styles.nextChevron, last && styles.disabled]} />
          </Pressable>
        )}
      >
        {position && (
          <View style={styles.positionGroup}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${(100 * position.page) / position.total}%` }]} />
            </View>
            <Text style={styles.position}>Page {position.page} of {position.total}</Text>
          </View>
        )}
      </CenteredBar>
    </ReaderOverlay>
  );
}

type ReaderControls = {
  overlay: Overlay; toggleControls: () => void; reduceMotion: boolean;
  pageMargins?: { marginTop: number; marginBottom: number };
};

function EpubReader({ epub, id, settings, overlay, toggleControls, pageMargins }: {
  epub: Epub; id: string; settings: ReadingSettings;
} & ReaderControls) {
  const styles = useStyles();
  const [saved] = useState(() => progressFor(id));
  const [initialIndex] = useState(() => Math.min(epub.count - 1, Math.max(0, (saved?.position ?? 1) - 1)));
  const location = useRef<Location>({ index: initialIndex, fraction: saved?.position === initialIndex + 1 ? saved.fraction : 0 });
  const [pagination, setPagination] = useState<{ page: number; total: number }>();
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const web = useRef<WebView<unknown>>(null);
  const ready = useRef(false);
  const theme = usePalette();

  function flush() {
    if (pending.current) clearTimeout(pending.current);
    pending.current = undefined;
    saveProgress(id, { position: location.current.index + 1, total: epub.count, fraction: location.current.fraction });
  }

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && pending.current) flush();
    });
    return () => {
      listener.remove();
      if (pending.current) flush();
    };
  }, [id, epub]);

  function move(delta: -1 | 1) {
    if (!ready.current) return;
    web.current?.injectJavaScript(`window.lnTurn(${delta}); true;`);
  }

  function receive(data: string) {
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    if (event?.type === 'toggle-chrome' && ready.current) toggleControls();
    if (event?.type === 'position' && Number.isInteger(event.page) && Number.isInteger(event.total) &&
      event.page >= 1 && event.page <= event.total &&
      Number.isInteger(event.index) && event.index >= 0 && event.index < epub.count &&
      Number.isFinite(event.fraction) && event.fraction >= 0 && event.fraction <= 1) {
      ready.current = true;
      setPagination((current) => current && current.page === event.page && current.total === event.total
        ? current : { page: event.page, total: event.total });
      const previous = location.current;
      if (previous.index === event.index && previous.fraction === event.fraction && saved) return;
      location.current = { index: event.index, fraction: event.fraction };
      if (previous.index !== event.index) flush();
      else if (!pending.current) pending.current = setTimeout(flush, 220);
    }
  }

  const contents = useMemo(() => {
    try {
      const sections = Array.from({ length: epub.count }, (_, section) => {
        let body;
        try { body = epub.chapterBody(section); }
        catch { body = '<p>This section could not be displayed.</p>'; }
        return `<section class="ln-page-group"><div class="ln-section">${body}</div></section>`;
      });
      return { body: sections.join('') };
    } catch (cause) {
      return { error: message(cause, 'Could not open this section.') };
    }
  }, [epub]);
  const source = useMemo(() => contents.body === undefined ? undefined
    : { html: epubPage(contents.body, settings, location.current, theme.night) }, [contents, settings, theme.night]);

  return (
    <>
      {source ? (
        <WebView
          ref={web}
          key={`${settings.layout}:${theme.night}:${settings.swipe}:${settings.tap}:${settings.fontSize}:${settings.fontFamily}:${settings.lineSpacing}`}
          source={source}
          javaScriptEnabled
          domStorageEnabled={false}
          allowFileAccess={false}
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          scalesPageToFit={settings.layout === 'continuous'}
          originWhitelist={['about:blank']}
          onShouldStartLoadWithRequest={({ url }) => url === 'about:blank'}
          onLoadStart={() => { ready.current = false; setPagination(undefined); }}
          onMessage={({ nativeEvent }) => receive(nativeEvent.data)}
          style={[styles.web, pageMargins, { backgroundColor: theme.paper }]}
        />
      ) : <Text accessibilityRole="alert" style={styles.readerError}>{contents.error}</Text>}
      <ReaderProgress overlay={overlay} position={pagination}
        previous={pagination ? () => move(-1) : undefined} next={pagination ? () => move(1) : undefined}
        first={pagination?.page === 1} last={pagination?.page === pagination?.total} />
    </>
  );
}

function PdfReader({ uri, id, settings, overlay, toggleControls, reduceMotion, pageMargins }: {
  uri: string; id: string; settings: ReadingSettings;
} & ReaderControls) {
  const styles = useStyles();
  const horizontal = settings.layout === 'horizontal';
  const [initialPage] = useState(() => progressFor(id)?.position ?? 1);
  const [position, setPosition] = useState<{ page: number; total: number }>();
  const [error, setError] = useState<string>();
  const pdf = useRef<PdfRef>(null);
  const width = useRef(0);
  const shift = useRef(new Animated.Value(0)).current;

  function move(delta: -1 | 1) {
    if (!position || !pdf.current) return;
    const target = position.page + delta;
    if (target < 1 || target > position.total) return;
    pdf.current.setPage(target);
    if (horizontal && !reduceMotion) {
      shift.setValue(delta * (settings.swipe === 'right' ? -18 : 18));
      Animated.timing(shift, { toValue: 0, duration: 160, useNativeDriver: true }).start();
    }
  }

  if (error) return <Text accessibilityRole="alert" style={styles.readerError}>{error}</Text>;
  return (
    <View style={styles.web}>
      <Animated.View style={[styles.web, styles.pdfFrame, pageMargins, { transform: [{ translateX: shift }] }]}
        onLayout={(event) => { width.current = event.nativeEvent.layout.width; }}>
        <Pdf
          ref={pdf}
          source={{ uri }}
          page={initialPage}
          horizontal={horizontal}
          enablePaging={horizontal}
          enableRTL={horizontal && settings.swipe === 'right'}
          onLoadComplete={(total) => setPosition((current) => current ?? { page: Math.min(initialPage, total), total })}
          onPageChanged={(page, total) => {
            if (page < 1 || page > total) return;
            setPosition({ page, total });
            saveProgress(id, { position: page, total, fraction: 0 });
          }}
          onError={(cause) => setError(message(cause, 'Could not render this PDF.'))}
          onPressLink={() => {}}
          onPageSingleTap={(_page, x) => {
            if (!width.current) return;
            const fraction = x / (Platform.OS === 'android' ? PixelRatio.get() : 1) / width.current;
            const edge = fraction < 0.28 ? 'left' : fraction > 0.72 ? 'right' : null;
            if (!edge) toggleControls();
            else if (!horizontal) move(1);
            else move(edge === settings.tap ? 1 : -1);
          }}
          style={styles.pdf}
        />
      </Animated.View>
      <ReaderProgress overlay={overlay} position={position}
        previous={position ? () => move(-1) : undefined} next={position ? () => move(1) : undefined}
        first={position?.page === 1} last={position?.page === position?.total} />
    </View>
  );
}

function Reader({ book, close, settings, onSettings, reduceMotion }: {
  book: Book; close: () => void; settings: ReadingSettings; onSettings: () => void; reduceMotion: boolean;
}) {
  const styles = useStyles();
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const [publication, setPublication] = useState<Publication>();
  const [error, setError] = useState<string>();
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsOpacity = useRef(new Animated.Value(1)).current;
  function toggleControls() {
    setControlsVisible((visible) => !visible);
  }
  useEffect(() => {
    const animation = Animated.timing(controlsOpacity, {
      toValue: controlsVisible ? 1 : 0, duration: reduceMotion ? 0 : 180, useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [controlsVisible, controlsOpacity, reduceMotion]);
  const overlay = { visible: controlsVisible, opacity: controlsOpacity };
  const pageMargins = settings.layout === 'horizontal'
    ? { marginTop: insets.top + toolbarHeight, marginBottom: insets.bottom + progressHeight }
    : undefined;
  const controls = { overlay, toggleControls, reduceMotion, pageMargins };
  useEffect(() => {
    let current = true;
    async function load() {
      try {
        if (book.online) {
          const { title, author, cover, summary, chapters } = book.online;
          const content = downloadedChapters(book.id);
          if (!content.size) throw new Error('Download a chapter from Book Details first.');
          setPublication({ format: 'epub', epub: { title, author, cover, summary, count: chapters.length,
            chapterBody: (index) => content.get(chapters[index].id) ?? '<p>This chapter has not been downloaded.</p>' } });
          recordBookOpened(book.id);
          return;
        }
        const file = await book.file();
        if (!current) return;
        if (book.format === 'epub' && file.size > maxEpubBytes) throw new Error('This EPUB is too large to open.');
        const content: Publication = book.format === 'epub'
          ? { format: 'epub', epub: openEpub(await file.bytes()) }
          : { format: 'pdf', uri: file.uri };
        if (current) {
          recordBookOpened(book.id);
          setPublication(content);
        }
      } catch (cause) {
        if (current) setError(message(cause, 'Could not open the book.'));
      }
    }
    void load();
    return () => { current = false; };
  }, [book]);

  const title = publication?.format === 'epub' ? publication.epub.title || book.title : book.title;
  return (
    <View style={styles.web} onAccessibilityEscape={controlsVisible ? close : toggleControls}>
      {Platform.OS === 'ios' && <StatusBar hidden={!controlsVisible && !pageMargins} />}
      {error ? <Text accessibilityRole="alert" style={styles.readerError}>{error}</Text>
        : !publication ? <ActivityIndicator style={styles.loading} accessibilityLabel="Opening book" />
        : publication.format === 'epub' ? <EpubReader epub={publication.epub} id={book.id} settings={settings} {...controls} />
        : <PdfReader key={`${settings.layout}:${settings.swipe}`} uri={publication.uri} id={book.id} settings={settings} {...controls} />}
      <ReaderOverlay edge="top" {...overlay}>
        <View style={styles.toolbar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to library" onPress={close} style={styles.control}>
            <Icon name="back" color={colors.ink} />
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.readerTitle}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Reading controls" onPress={onSettings} style={styles.control}>
            {book.format === 'epub' ? <Text style={styles.action}>Aa</Text> : <Icon name="more" color={colors.ink} />}
          </Pressable>
        </View>
      </ReaderOverlay>
    </View>
  );
}

function AppContent() {
  const [defaults, setDefaults] = useState(readingSettings);
  const [preferences, setPreferences] = useState(homeSettings);
  const [session, setSession] = useState<{ book: Book; settings: ReadingSettings } | undefined>(() => {
    const id = setting('last-open-book');
    if (!id) return;
    try {
      const book = allBooks().find((entry) => entry.id === id);
      if (book) return { book, settings: readingSettingsFor(id, defaults) };
      saveSetting('last-open-book', '');
    } catch {
      // The library can still open if the stored file is temporarily unavailable.
    }
  });
  const [browse, setBrowse] = useState<Novel>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const readerTransition = useRef(new Animated.Value(session ? 1 : 0)).current;
  const closingReader = useRef(false);
  const book = session?.book;
  const settings = session?.settings ?? defaults;
  const insets = useSafeAreaInsets();
  const readerSideInset = Math.max(insets.left, insets.right);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setReduceMotion(enabled); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);

  function animateReader(toValue: number, complete?: () => void) {
    Animated.timing(readerTransition, { toValue, duration: reduceMotion ? 0 : 220,
      easing: Easing.out(Easing.cubic), useNativeDriver: true })
      .start(({ finished }) => { if (finished) complete?.(); });
  }

  function openBook(selected: Book) {
    if (selected.online && !progressFor(selected.id)) {
      const available = downloadedChapterIds(selected.id);
      const index = selected.online.chapters.findIndex(({ id }) => available.has(id));
      if (index >= 0) saveProgress(selected.id, { position: index + 1, total: selected.online.chapters.length, fraction: 0 });
    }
    const preferences = readingSettingsFor(selected.id, defaults);
    saveSetting('last-open-book', selected.id);
    readerTransition.setValue(reduceMotion ? 1 : 0);
    setSession({ book: selected, settings: preferences });
  }

  function readChapter(novel: Novel, index: number) {
    const previous = progressFor(novel.id);
    if (previous?.position !== index + 1) saveProgress(novel.id, { position: index + 1, total: novel.chapters.length, fraction: 0 });
    setBrowse(undefined);
    openBook(onlineBook(novel));
  }

  function closeBook() {
    if (closingReader.current) return;
    saveSetting('last-open-book', '');
    closingReader.current = true;
    animateReader(0, () => {
      setSession(undefined);
      closingReader.current = false;
    });
  }

  function changePreference<K extends keyof HomeSettings>(key: K, value: HomeSettings[K]) {
    saveHomeSetting(key, value);
    setPreferences((current) => ({ ...current, [key]: value }));
  }

  function changeSetting<K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) {
    const next = { ...settings, [key]: value };
    if (session) {
      saveBookSettings(session.book.id, next);
      setSession({ book: session.book, settings: next });
    } else {
      saveReadingSetting(key, value);
      setDefaults(next);
    }
  }
  useEffect(() => {
    if (!book) return;
    animateReader(1);
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      closeBook();
      return true;
    });
    return () => listener.remove();
  }, [book]);
  const scheme = useColorScheme();
  const isNight = settings.appearance === 'on' || (settings.appearance === 'system' && scheme === 'dark');
  const palette = isNight ? night : day;
  const styles = isNight ? nightStyles : dayStyles;
  return (
    <PaletteContext.Provider value={palette}>
      <StatusBar barStyle={isNight ? 'light-content' : 'dark-content'} />
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen} accessibilityElementsHidden={!!book}
        importantForAccessibility={book ? 'no-hide-descendants' : 'auto'}>
        <HomeScreen active={!book && !browse && !settingsOpen} reduceMotion={reduceMotion} onOpen={openBook}
          preferences={preferences} onSettings={() => setSettingsOpen(true)} onChapters={setBrowse} onRead={readChapter} />
      </SafeAreaView>
      {book && <Animated.View style={[StyleSheet.absoluteFill, { opacity: readerTransition,
        transform: [{ translateX: readerTransition.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }] }]}>
        <View style={[styles.screen, { paddingHorizontal: readerSideInset }]}>
          <Reader key={book.id} book={book} close={closeBook} settings={settings}
            reduceMotion={reduceMotion} onSettings={() => setSettingsOpen(true)} />
        </View>
      </Animated.View>}
      {browse && <SourcesScreen initialNovel={browse}
        close={() => setBrowse(undefined)} reduceMotion={reduceMotion} onRead={readChapter} />}
      <SettingsScreen visible={settingsOpen} reduceMotion={reduceMotion} format={book?.format} settings={settings} change={changeSetting}
        preferences={preferences} changePreference={changePreference}
        reset={session ? () => {
          saveBookSettings(session.book.id, defaults);
          setSession({ book: session.book, settings: defaults });
        } : undefined} close={() => setSettingsOpen(false)} />
    </PaletteContext.Provider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

const makeStyles = ({ paper, ink, accent, border, error, surface, raised }: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: paper },
  overlay: { position: 'absolute', left: 0, right: 0, backgroundColor: `${surface}f5` },
  toolbar: { minHeight: toolbarHeight, flexDirection: 'row', alignItems: 'center', gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: border, paddingHorizontal: 4 },
  action: { ...actionText, color: ink, fontSize: 18 },
  disabled: { opacity: 0.4 },
  readerTitle: { flex: 1, fontSize: 19, color: ink },
  web: { flex: 1, backgroundColor: paper },
  pdf: { flex: 1, width: '100%', backgroundColor: raised },
  pdfFrame: { overflow: 'hidden' },
  readerError: { marginVertical: 'auto', color: error, padding: layout.gutter, textAlign: 'center' },
  loading: { flex: 1 },
  controls: { minHeight: progressHeight, paddingHorizontal: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: border },
  control,
  chevron: { height: 10, width: 10, borderColor: accent, borderTopWidth: 2, borderRightWidth: 2 },
  previousChevron: { transform: [{ translateX: 3 }, { rotate: '-135deg' }] },
  nextChevron: { transform: [{ translateX: -3 }, { rotate: '45deg' }] },
  positionGroup: { width: '100%', alignItems: 'center', gap: 6, paddingVertical: 6 },
  progressTrack: { width: '100%', height: 4, backgroundColor: raised, borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: accent, borderRadius: 2 },
  position: { color: ink, textAlign: 'center', fontSize: 12, fontVariant: ['tabular-nums'], includeFontPadding: false },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const useStyles = () => usePalette().night ? nightStyles : dayStyles;
