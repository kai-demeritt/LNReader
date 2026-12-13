import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, AppState, BackHandler, Easing, PixelRatio, Platform, StatusBar, StyleSheet, Text, useColorScheme, View } from 'react-native';
import Pdf, { type PdfRef } from 'react-native-pdf';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { CenteredBar } from './src/CenteredBar';
import { type Location, epubPage } from './src/epub-page';
import { maxEpubBytes, openEpub } from './src/epub';
import { FeedbackPressable as Pressable } from './src/FeedbackPressable';
import { type Book, localBooks, samples } from './src/library';
import { LibraryScreen, errorMessage as message } from './src/LibraryScreen';
import { progressFor, recordBookOpened, saveProgress, saveSetting, setting } from './src/reader-state';
import { type ReadingSettings, readingSettings, readingSettingsFor, saveBookSettings, saveReadingSetting } from './src/reading-settings';
import { SettingsScreen } from './src/SettingsScreen';
import { day, night, PaletteContext, usePalette } from './src/palette';

type Epub = ReturnType<typeof openEpub>;
type Publication = { format: 'epub'; epub: Epub } | { format: 'pdf'; uri: string };
type Overlay = { visible: boolean; opacity: Animated.Value };
const toolbarHeight = 60;
const progressHeight = 54;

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

function ReaderProgress({ overlay, label, previous, next, pages, first, last }: {
  overlay: Overlay;
  label?: string;
  previous?: () => void;
  next?: () => void;
  pages?: boolean;
  first?: boolean;
  last?: boolean;
}) {
  const styles = useStyles();
  return (
    <ReaderOverlay edge="bottom" {...overlay}>
      <CenteredBar
        style={styles.controls}
        leading={previous && (
          <Pressable accessibilityRole="button" accessibilityLabel={pages ? 'Previous page' : 'Previous section'}
            accessibilityState={{ disabled: first }}
            disabled={first} onPress={previous} style={styles.control}>
            <View style={[styles.chevron, styles.previousChevron, first && styles.disabled]} />
          </Pressable>
        )}
        trailing={next && (
          <Pressable accessibilityRole="button" accessibilityLabel={pages ? 'Next page' : 'Next section'}
            accessibilityState={{ disabled: last }}
            disabled={last} onPress={next} style={styles.control}>
            <View style={[styles.chevron, styles.nextChevron, last && styles.disabled]} />
          </Pressable>
        )}
      >
        {label && (
          <View style={styles.positionPill}>
            <Text style={styles.position}>{label}</Text>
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
  const [index, setIndex] = useState(() => Math.min(epub.count - 1, Math.max(0, (saved?.position ?? 1) - 1)));
  const location = useRef<Location>({ index, fraction: saved?.position === index + 1 ? saved.fraction : 0 });
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const web = useRef<WebView<unknown>>(null);
  const ready = useRef(false);
  const chapterTurn = useRef(0);
  const theme = usePalette();
  const horizontal = settings.layout === 'horizontal';
  const sourceIndex = horizontal ? index : -1;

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
    if (horizontal) {
      web.current?.injectJavaScript(`window.lnTurn(${delta}); true;`);
    } else {
      const next = location.current.index + delta;
      if (next >= 0 && next < epub.count) {
        web.current?.injectJavaScript(`window.lnJump(${next}, 0, true); true;`);
      }
    }
  }

  function receive(data: string) {
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    if (event?.type === 'ready') ready.current = true;
    if (!ready.current || (horizontal && location.current.index !== index)) return;
    if (event?.type === 'toggle-chrome') toggleControls();
    if (event?.type === 'turn' && horizontal && (event.delta === -1 || event.delta === 1)) {
      const next = index + event.delta;
      if (next >= 0 && next < epub.count) {
        chapterTurn.current = event.delta * (settings.swipe === 'right' ? -1 : 1);
        location.current = { index: next, fraction: event.delta === -1 ? 1 : 0 };
        flush();
        setIndex(next);
      }
    }
    if (event?.type === 'scroll' && Number.isInteger(event.index) && event.index >= 0 && event.index < epub.count &&
      Number.isFinite(event.fraction) && event.fraction >= 0 && event.fraction <= 1) {
      if (horizontal && event.index !== index) return;
      const changedSection = location.current.index !== event.index;
      location.current = { index: event.index, fraction: event.fraction };
      setIndex(event.index);
      if (changedSection) flush();
      else if (!pending.current) pending.current = setTimeout(flush, 220);
    }
  }

  const contents = useMemo(() => {
    try {
      if (sourceIndex >= 0) return { body: epub.chapterBody(sourceIndex) };
      const sections = Array.from({ length: epub.count }, (_, section) => {
        let body;
        try { body = epub.chapterBody(section); }
        catch { body = '<p>This section could not be displayed.</p>'; }
        return `<section class="ln-section">${body}</section>`;
      });
      return { body: sections.join('') };
    } catch (cause) {
      return { error: message(cause, 'Could not open this section.') };
    }
  }, [epub, sourceIndex]);
  const source = useMemo(() => contents.body === undefined ? undefined
    : { html: epubPage(contents.body, settings, location.current, theme.night, chapterTurn.current) }, [contents, settings, theme.night]);

  return (
    <>
      {source ? (
        <WebView
          ref={web}
          key={`${sourceIndex}:${settings.layout}:${theme.night}:${settings.swipe}:${settings.tap}:${settings.fontSize}:${settings.fontFamily}:${settings.lineSpacing}`}
          source={source}
          javaScriptEnabled
          domStorageEnabled={false}
          allowFileAccess={false}
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          originWhitelist={['about:blank']}
          onShouldStartLoadWithRequest={({ url }) => url === 'about:blank'}
          onLoadStart={() => { ready.current = false; }}
          onLoadEnd={() => { chapterTurn.current = 0; }}
          onMessage={({ nativeEvent }) => receive(nativeEvent.data)}
          style={[styles.web, pageMargins, { backgroundColor: theme.paper }]}
        />
      ) : <Text accessibilityRole="alert" style={styles.readerError}>{contents.error}</Text>}
      <ReaderProgress overlay={overlay} label={`${index + 1} of ${epub.count}`} previous={() => move(-1)} next={() => move(1)}
        pages={horizontal} first={!horizontal && index === 0} last={!horizontal && index + 1 === epub.count} />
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
      <ReaderProgress overlay={overlay} label={position ? `Page ${position.page} of ${position.total}` : undefined}
        previous={position ? () => move(-1) : undefined} next={position ? () => move(1) : undefined}
        pages first={position?.page === 1} last={position?.page === position?.total} />
    </View>
  );
}

function Reader({ book, close, settings, onSettings, reduceMotion }: {
  book: Book; close: () => void; settings: ReadingSettings; onSettings: () => void; reduceMotion: boolean;
}) {
  const styles = useStyles();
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
        <CenteredBar
          style={styles.toolbar}
          leading={
            <Pressable accessibilityRole="button" accessibilityLabel="Back to library" onPress={close} style={styles.back}>
              <Text style={styles.action}>‹ Library</Text>
            </Pressable>
          }
          trailing={
            <Pressable accessibilityRole="button" accessibilityLabel="Reading controls" onPress={onSettings} style={styles.settings}>
              <Text style={styles.settingsLabel}>{book.format === 'epub' ? 'Aa' : 'Menu'}</Text>
            </Pressable>
          }
        >
          <Text accessibilityRole="header" numberOfLines={1} style={styles.readerTitle}>{title}</Text>
        </CenteredBar>
      </ReaderOverlay>
    </View>
  );
}

function AppContent() {
  const [defaults, setDefaults] = useState(readingSettings);
  const [session, setSession] = useState<{ book: Book; settings: ReadingSettings } | undefined>(() => {
    const id = setting('last-open-book');
    if (!id) return;
    try {
      const book = samples.find((sample) => sample.id === id) ?? localBooks().find((entry) => entry.id === id);
      if (book) return { book, settings: readingSettingsFor(id, defaults) };
      saveSetting('last-open-book', '');
    } catch {
      // The library can still open if the stored file is temporarily unavailable.
    }
  });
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
    const preferences = readingSettingsFor(selected.id, defaults);
    saveSetting('last-open-book', selected.id);
    readerTransition.setValue(reduceMotion ? 1 : 0);
    setSession({ book: selected, settings: preferences });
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
      <SafeAreaView style={styles.screen} accessibilityElementsHidden={!!book}
        importantForAccessibility={book ? 'no-hide-descendants' : 'auto'}>
        <LibraryScreen active={!book} reduceMotion={reduceMotion} onOpen={openBook} onSettings={() => setSettingsOpen(true)} />
      </SafeAreaView>
      {book && <Animated.View style={[StyleSheet.absoluteFill, { opacity: readerTransition,
        transform: [{ translateX: readerTransition.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }] }]}>
        <View style={[styles.screen, { paddingHorizontal: readerSideInset }]}>
          <Reader key={book.id} book={book} close={closeBook} settings={settings}
            reduceMotion={reduceMotion} onSettings={() => setSettingsOpen(true)} />
        </View>
      </Animated.View>}
      <SettingsScreen visible={settingsOpen} reduceMotion={reduceMotion} format={book?.format} settings={settings} change={changeSetting}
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

const makeStyles = ({ paper, ink, green, border, error, readerFooter, pdfBackground }: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: paper },
  overlay: { position: 'absolute', left: 0, right: 0, backgroundColor: `${readerFooter}f5` },
  toolbar: { minHeight: toolbarHeight, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: border, paddingHorizontal: 14 },
  settings: { justifyContent: 'center', alignItems: 'center', minWidth: 46, minHeight: 44, paddingHorizontal: 10, borderRadius: 14, backgroundColor: pdfBackground },
  settingsLabel: { color: ink, fontSize: 16, fontWeight: '700' },
  back: { justifyContent: 'center', minHeight: 48 },
  action: { color: green, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  readerTitle: { width: '100%', textAlign: 'center', fontSize: 16, color: ink, fontWeight: '600' },
  web: { flex: 1, backgroundColor: paper },
  pdf: { flex: 1, width: '100%', backgroundColor: pdfBackground },
  pdfFrame: { overflow: 'hidden' },
  readerError: { marginVertical: 'auto', color: error, padding: 22, textAlign: 'center' },
  loading: { flex: 1 },
  controls: { minHeight: progressHeight, paddingHorizontal: 14, borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: border },
  control: { alignItems: 'center', justifyContent: 'center', height: 44, width: 44,
    borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: border },
  chevron: { height: 10, width: 10, borderColor: green, borderTopWidth: 2, borderRightWidth: 2 },
  previousChevron: { transform: [{ translateX: 3 }, { rotate: '-135deg' }] },
  nextChevron: { transform: [{ translateX: -3 }, { rotate: '45deg' }] },
  positionPill: { minHeight: 30, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 20, backgroundColor: pdfBackground },
  position: { color: ink, textAlign: 'center', fontSize: 14, fontVariant: ['tabular-nums'], includeFontPadding: false },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const useStyles = () => usePalette().night ? nightStyles : dayStyles;
