import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, AppState, BackHandler, Easing, PixelRatio, Platform, StatusBar, StyleSheet, Text, useColorScheme, View } from 'react-native';
import Pdf, { type PdfRef } from 'react-native-pdf';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { AppAppearanceProvider, AppearanceSetup, GlassBackdrop, useAppAppearance } from './src/AppAppearance';
import { CenteredBar } from './src/CenteredBar';
import { type Location, epubPage } from './src/epub-page';
import { maxEpubBytes, openEpub } from './src/epub';
import { FeedbackPressable as Pressable } from './src/FeedbackPressable';
import { HomeScreen } from './src/HomeScreen';
import { type HomeSettings, homeSettings, saveHomeSetting } from './src/home-settings';
import { Icon } from './src/Icon';
import { type Book, allBooks } from './src/library';
import { errorMessage as message } from './src/LibraryScreen';
import { checkReadingAccess, ExtensionHost } from './src/plugin-runtime';
import { downloadedChapter, progressFor, recordBookOpened, saveProgress, saveSetting, setChaptersRead, setting } from './src/reader-state';
import { type ReadingSettings, readingSettings, readingSettingsFor, saveBookSettings, saveReadingSetting } from './src/reading-settings';
import { SettingsScreen } from './src/SettingsScreen';
import { day, ePaper, night, PaletteContext, usePalette } from './src/palette';
import { fetchNovelChapter, type Chapter, type Novel } from './src/sources';
import { actionText, control, layout } from './src/ui';

type Epub = ReturnType<typeof openEpub>;
type Publication = { format: 'epub'; epub: Epub } | { format: 'pdf'; uri: string };
type Overlay = { visible: boolean; opacity: Animated.Value };
type ChapterPosition = { index: number; total: number };
const toolbarHeight = 56;
const progressHeight = 56;

function ReaderOverlay({ edge, visible, opacity, children }: Overlay & {
  edge: 'top' | 'bottom'; children: ReactNode;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const glass = useAppAppearance().selection === 'glass' && colors !== ePaper;
  const placement = edge === 'top' ? { top: 0, paddingTop: insets.top } : { bottom: 0, paddingBottom: insets.bottom };
  return (
    <Animated.View style={[styles.overlay, glass && styles.glassOverlay, placement, { opacity }]}
      pointerEvents={visible ? 'auto' : 'none'} accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
      {glass ? <View style={styles.glassControls}>
        <GlassBackdrop radius={26} dense />
        {children}
      </View> : children}
    </Animated.View>
  );
}

function ReaderProgress({ overlay, position, chapter, previous, next, first, last }: {
  overlay: Overlay;
  position?: { page: number; total: number };
  chapter?: ChapterPosition;
  previous?: () => void;
  next?: () => void;
  first?: boolean;
  last?: boolean;
}) {
  const styles = useStyles();
  const colors = usePalette();
  const glass = useAppAppearance().selection === 'glass' && colors !== ePaper;
  return (
    <ReaderOverlay edge="bottom" {...overlay}>
      <CenteredBar
        style={[styles.controls, glass && styles.unruled]}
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
        {(position || chapter) && (
          <View style={styles.positionGroup}>
            {position && <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${(100 * position.page) / position.total}%` }]} />
            </View>}
            <Text style={styles.position}>{[
              chapter && `Chapter ${chapter.index + 1} of ${chapter.total}`,
              position && `Page ${position.page} of ${position.total}`,
            ].filter(Boolean).join(' · ')}</Text>
          </View>
        )}
      </CenteredBar>
    </ReaderOverlay>
  );
}

function ReaderLoading({ label, reduceMotion }: { label: string; reduceMotion: boolean }) {
  const styles = useStyles();
  return reduceMotion ? <View style={styles.chapterError}>
    <Text style={styles.position} accessibilityLiveRegion="polite">{label}…</Text>
  </View> : <ActivityIndicator style={styles.loading} accessibilityLabel={label} />;
}

type ReaderControls = {
  overlay: Overlay; toggleControls: () => void; reduceMotion: boolean;
  pageMargins?: { marginTop: number; marginBottom: number };
};

type OnlineChapter = ChapterPosition & {
  fraction: number; turn: (delta: -1 | 1) => void; ids: readonly Pick<Chapter, 'id'>[];
};
type ChapterStream = { bodies: readonly string[]; prefetch: (index: number, atEnd: boolean) => void };

function chapterSection(body: string) {
  return `<section class="ln-page-group"><div class="ln-section">${body}</div></section>`;
}

function EpubReader({ epub, id, settings, overlay, toggleControls, pageMargins, chapter, stream, reduceMotion }: {
  epub: Pick<Epub, 'count' | 'chapterBody'>; id: string; settings: ReadingSettings; chapter?: OnlineChapter; stream?: ChapterStream;
} & ReaderControls) {
  const styles = useStyles();
  const [saved] = useState(() => chapter ? undefined : progressFor(id));
  const [initialIndex] = useState(() => Math.min(epub.count - 1, Math.max(0, (saved?.position ?? 1) - 1)));
  const location = useRef<Location>({ index: initialIndex, fraction: chapter?.fraction ?? (saved?.position === initialIndex + 1 ? saved.fraction : 0) });
  const [pagination, setPagination] = useState<{ index: number; page: number; total: number; atStart: boolean; atEnd: boolean }>();
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const web = useRef<WebView<unknown>>(null);
  const ready = useRef(false);
  const bridgeReady = useRef(false);
  const sent = useRef(0);
  const finished = useRef(new Set<number>());
  const theme = usePalette();
  const chapterOffset = chapter?.index ?? 0;
  const chapterCount = chapter?.total ?? epub.count;

  function flush() {
    if (pending.current) clearTimeout(pending.current);
    pending.current = undefined;
    saveProgress(id, {
      position: chapterOffset + location.current.index + 1,
      total: chapterCount,
      fraction: location.current.fraction,
    });
  }

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && pending.current) flush();
    });
    return () => {
      listener.remove();
      if (pending.current) flush();
    };
  }, [id, epub, chapter?.index, chapter?.total]);

  function move(delta: -1 | 1) {
    if (!ready.current) return;
    web.current?.injectJavaScript(`window.lnTurn(${delta}); true;`);
  }

  function syncStream() {
    if (!stream || !bridgeReady.current || sent.current >= stream.bodies.length) return;
    const markup = stream.bodies.slice(sent.current).map(chapterSection).join('');
    sent.current = stream.bodies.length;
    web.current?.injectJavaScript(`window.lnAppend(${JSON.stringify(markup)}); true;`);
  }

  useEffect(syncStream, [stream?.bodies]);

  function finishChapters(from: number, to: number) {
    const ids: string[] = [];
    for (let index = from; index < to; index++) {
      if (finished.current.has(index)) continue;
      ids.push(chapter ? chapter.ids[chapterOffset + index].id : String(index));
      finished.current.add(index);
    }
    setChaptersRead(id, ids, true);
  }

  function receive(data: string) {
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    if (event?.type === 'bridge-ready') {
      bridgeReady.current = true;
      syncStream();
    }
    if (event?.type === 'toggle-chrome' && ready.current) toggleControls();
    if (event?.type === 'chapter-boundary' && ready.current && (event.delta === -1 || event.delta === 1)) {
      if (event.delta > 0 && (!stream || chapterOffset + location.current.index === chapterCount - 1)) {
        finishChapters(location.current.index, location.current.index + 1);
      }
      if (event.delta < 0 || !stream) chapter?.turn(event.delta);
    }
    if (event?.type === 'position' && Number.isInteger(event.page) && Number.isInteger(event.total) &&
      event.page >= 1 && event.page <= event.total &&
      Number.isInteger(event.index) && event.index >= 0 && event.index < epub.count + (stream?.bodies.length ?? 0) &&
      Number.isFinite(event.fraction) && event.fraction >= 0 && event.fraction <= 1) {
      ready.current = true;
      const { index, page, total, atStart, atEnd } = event;
      setPagination((current) => current && current.index === index && current.page === page && current.total === total &&
        current.atStart === atStart && current.atEnd === atEnd ? current : { index, page, total, atStart, atEnd });
      stream?.prefetch(chapterOffset + index + 1, atEnd === true);
      const previous = location.current;
      if (index > previous.index) finishChapters(previous.index, index);
      if (atEnd && chapterOffset + index === chapterCount - 1 &&
        (index > previous.index || event.fraction > previous.fraction)) finishChapters(index, index + 1);
      if (previous.index === index && previous.fraction === event.fraction && saved) return;
      location.current = { index, fraction: event.fraction };
      if (previous.index !== index) flush();
      else if (!pending.current) pending.current = setTimeout(flush, 220);
    }
  }

  const contents = useMemo(() => {
    try {
      const sections = Array.from({ length: epub.count }, (_, section) => {
        let body;
        try { body = epub.chapterBody(section); }
        catch { body = '<p>This section could not be displayed.</p>'; }
        return chapterSection(body);
      });
      return { body: sections.join('') };
    } catch (cause) {
      return { error: message(cause, 'Could not open this section.') };
    }
  }, [epub]);
  const online = !!chapter;
  const source = useMemo(() => contents.body === undefined ? undefined
    : { html: epubPage(contents.body, settings, location.current, theme, online, reduceMotion) },
  [contents, settings, theme, online, reduceMotion]);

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
          showsVerticalScrollIndicator={false}
          originWhitelist={['about:blank']}
          onShouldStartLoadWithRequest={({ url }) => url === 'about:blank'}
          onLoadStart={() => {
            ready.current = false;
            bridgeReady.current = false;
            sent.current = 0;
            setPagination(undefined);
          }}
          onMessage={({ nativeEvent }) => receive(nativeEvent.data)}
          style={[styles.web, pageMargins, { backgroundColor: theme.paper }]}
        />
      ) : <Text accessibilityRole="alert" style={styles.readerError}>{contents.error}</Text>}
      <ReaderProgress overlay={overlay} position={pagination}
        chapter={chapter && { index: chapterOffset + (pagination?.index ?? 0), total: chapterCount }}
        previous={pagination ? () => move(-1) : undefined} next={pagination ? () => move(1) : undefined}
        first={pagination?.atStart && chapterOffset === 0}
        last={pagination?.atEnd && chapterOffset + pagination.index === chapterCount - 1} />
    </>
  );
}

type OnlineReaderProps = {
  novel: Novel; settings: ReadingSettings; setControlsVisible: (visible: boolean) => void;
} & ReaderControls;

function onlineLocation(novel: Novel): Location {
  const saved = progressFor(novel.id);
  const index = Math.max(0, Math.min(novel.chapters.length - 1, (saved?.position ?? 1) - 1));
  return { index, fraction: saved?.position === index + 1 ? saved.fraction : 0 };
}

async function readOnlineChapter(novel: Novel, chapter: Chapter, signal: AbortSignal) {
  // Also enforce content restrictions when reading a previously downloaded chapter.
  checkReadingAccess(novel.plugin);
  return downloadedChapter(novel.id, chapter.id) ?? fetchNovelChapter(novel, chapter, signal);
}

function OnlineReader({ novel, settings, setControlsVisible, ...controls }: OnlineReaderProps) {
  const styles = useStyles();
  const total = novel.chapters.length;
  const [location, setLocation] = useState(() => onlineLocation(novel));
  const [attempt, setAttempt] = useState(0);
  const turning = useRef(false);
  const [result, setResult] = useState<{ epub: Pick<Epub, 'count' | 'chapterBody'> } | { error: string }>();
  const chapter = novel.chapters[location.index];

  useEffect(() => {
    if (!chapter) return;
    const controller = new AbortController();
    async function load() {
      try {
        const body = await readOnlineChapter(novel, chapter, controller.signal);
        if (controller.signal.aborted) return;
        turning.current = false;
        recordBookOpened(novel.id, novel);
        setResult({ epub: { count: 1, chapterBody: () => body } });
      } catch (cause) {
        if (controller.signal.aborted) return;
        turning.current = false;
        setControlsVisible(true);
        setResult({ error: message(cause, 'Could not load this chapter.') });
      }
    }
    void load();
    return () => controller.abort();
  }, [novel, chapter, attempt, setControlsVisible]);

  function turn(delta: -1 | 1) {
    const index = location.index + delta;
    if (turning.current || index < 0 || index >= total) return;
    turning.current = true;
    setResult(undefined);
    setLocation({ index, fraction: delta < 0 ? 1 : 0 });
  }

  const position = { index: location.index, total };
  if (result && 'epub' in result) {
    return <EpubReader key={chapter.id} epub={result.epub} id={novel.id} settings={settings}
      chapter={{ ...position, fraction: location.fraction, turn, ids: novel.chapters }} {...controls} />;
  }
  const error = !chapter ? 'This book has no chapters.' : result && 'error' in result ? result.error : undefined;
  return (
    <>
      {error ? <View style={styles.chapterError}>
        <Text accessibilityRole="alert" style={[styles.readerError, styles.chapterErrorText]}>{error}</Text>
        {chapter && <Pressable accessibilityRole="button" style={styles.control} onPress={() => {
          setResult(undefined);
          setAttempt((previous) => previous + 1);
        }}>
          <Text style={styles.action}>Retry</Text>
        </Pressable>}
      </View> : <ReaderLoading label="Loading chapter" reduceMotion={controls.reduceMotion} />}
      {chapter && <ReaderProgress overlay={controls.overlay} chapter={position}
        previous={error ? () => turn(-1) : undefined} next={error ? () => turn(1) : undefined}
        first={location.index === 0} last={location.index === total - 1} />}
    </>
  );
}

function ContinuousOnlineReader(props: OnlineReaderProps) {
  const [location, setLocation] = useState(() => onlineLocation(props.novel));
  return <ContinuousChapterRun key={location.index} {...props} location={location} previous={() => {
    if (location.index > 0) setLocation({ index: location.index - 1, fraction: 1 });
  }} />;
}

function ContinuousChapterRun({ novel, location, previous, settings, setControlsVisible, ...controls }: OnlineReaderProps & {
  location: Location; previous: () => void;
}) {
  const styles = useStyles();
  const { bottom } = useSafeAreaInsets();
  const [bodies, setBodies] = useState<string[]>([]);
  const [boundary, setBoundary] = useState<number>();
  const [wanted, setWanted] = useState(location.index + 1);
  const [error, setError] = useState<string>();
  const next = location.index + bodies.length;
  const chapter = novel.chapters[next];
  const requested = next <= wanted;

  useEffect(() => {
    if (!chapter || !requested || error) return;
    const controller = new AbortController();
    async function load() {
      try {
        const body = await readOnlineChapter(novel, chapter, controller.signal);
        if (controller.signal.aborted) return;
        if (next === location.index) recordBookOpened(novel.id, novel);
        setBodies((current) => [...current, body]);
      } catch (cause) {
        if (controller.signal.aborted) return;
        if (next === location.index) setControlsVisible(true);
        setError(message(cause, 'Could not load this chapter.'));
      }
    }
    void load();
    return () => controller.abort();
  }, [novel, chapter, next, requested, error, location.index, setControlsVisible]);

  const firstBody = bodies[0];
  const epub = useMemo(() => firstBody === undefined ? undefined
    : { count: 1, chapterBody: () => firstBody }, [firstBody]);
  const appended = useMemo(() => bodies.slice(1), [bodies]);
  const total = novel.chapters.length;
  const position = { index: location.index, total };
  const loadingStart = !epub && !error && total > 0;
  // A failed lookahead must not cover a downloaded chapter while it is being read.
  const failure = epub
    ? error && boundary === next ? 'The next chapter could not be loaded.' : undefined
    : error ?? (total === 0 ? 'This book has no chapters.' : undefined);
  return (
    <>
      {epub ? <EpubReader epub={epub} id={novel.id} settings={settings}
        stream={{ bodies: appended, prefetch: (index, atEnd) => {
          setBoundary(atEnd ? index : undefined);
          setWanted((current) => Math.max(current, index));
        } }}
        chapter={{ ...position, fraction: location.fraction, ids: novel.chapters, turn: previous }} {...controls} />
        : loadingStart ? <ReaderLoading label="Loading chapter" reduceMotion={controls.reduceMotion} /> : null}
      {failure && <View style={epub
        ? [styles.streamError, { bottom: Math.max(12, bottom) + (controls.overlay.visible ? progressHeight : 0) }]
        : styles.chapterError}>
        <Text accessibilityRole="alert" style={[styles.readerError, styles.chapterErrorText]}>{failure}</Text>
        {error && <Pressable accessibilityRole="button" style={styles.control} onPress={() => setError(undefined)}>
          <Text style={styles.action}>Retry</Text>
        </Pressable>}
      </View>}
      {!epub && total > 0 && <ReaderProgress overlay={controls.overlay} chapter={position}
        previous={error ? previous : undefined} first={location.index === 0} />}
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
  const pageOpacity = useRef(new Animated.Value(1)).current;

  function move(delta: -1 | 1) {
    if (!position || !pdf.current) return;
    const target = position.page + delta;
    if (target < 1 || target > position.total) return;
    pdf.current.setPage(target);
    if (horizontal && !reduceMotion) {
      pageOpacity.setValue(0.72);
      Animated.timing(pageOpacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    }
  }

  if (error) return <Text accessibilityRole="alert" style={styles.readerError}>{error}</Text>;
  return (
    <View style={styles.web}>
      <Animated.View style={[styles.web, styles.pdfFrame, pageMargins, { opacity: pageOpacity }]}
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

function Reader({ book, close, backLabel, settings, onSettings, reduceMotion }: {
  book: Book; close: () => void; backLabel: string; settings: ReadingSettings; onSettings: () => void; reduceMotion: boolean;
}) {
  const styles = useStyles();
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const glass = useAppAppearance().selection === 'glass' && colors !== ePaper;
  const [publication, setPublication] = useState<Publication>();
  const [error, setError] = useState<string>();
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsOpacity = useRef(new Animated.Value(1)).current;
  function toggleControls() {
    setControlsVisible((visible) => !visible);
  }
  useEffect(() => {
    if (reduceMotion) {
      controlsOpacity.setValue(controlsVisible ? 1 : 0);
      return;
    }
    const animation = Animated.timing(controlsOpacity, {
      toValue: controlsVisible ? 1 : 0, duration: 180, useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [controlsVisible, controlsOpacity, reduceMotion]);
  const overlay = { visible: controlsVisible, opacity: controlsOpacity };
  const paged = settings.layout === 'horizontal';
  const pageMargins = paged ? {
    marginTop: insets.top + toolbarHeight,
    marginBottom: insets.bottom + progressHeight,
  } : undefined;
  const controls = { overlay, toggleControls, reduceMotion, pageMargins };
  useEffect(() => {
    let current = true;
    async function load() {
      try {
        if (book.online) return;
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
  const SourceReader = paged ? OnlineReader : ContinuousOnlineReader;
  return (
    <View style={styles.web} onAccessibilityEscape={controlsVisible ? close : toggleControls}>
      {Platform.OS === 'ios' && <StatusBar hidden={!controlsVisible && !pageMargins} />}
      {book.online ? <SourceReader novel={book.online} settings={settings}
        setControlsVisible={setControlsVisible} {...controls} />
        : error ? <Text accessibilityRole="alert" style={styles.readerError}>{error}</Text>
        : !publication ? <ReaderLoading label="Opening book" reduceMotion={reduceMotion} />
        : publication.format === 'epub' ? <EpubReader epub={publication.epub} id={book.id} settings={settings} {...controls} />
        : <PdfReader key={`${settings.layout}:${settings.swipe}`} uri={publication.uri} id={book.id} settings={settings} {...controls} />}
      <ReaderOverlay edge="top" {...overlay}>
        <View style={[styles.toolbar, glass && styles.unruled]}>
          <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={close} style={styles.control}>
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
  const { selection } = useAppAppearance();
  const [defaults, setDefaults] = useState(readingSettings);
  const [preferences, setPreferences] = useState(homeSettings);
  const [session, setSession] = useState<{ book: Book; settings: ReadingSettings; backLabel?: string } | undefined>(() => {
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);
  const reduceMotion = preferences.ePaper || preferences.reduceMotion || systemReduceMotion;
  const screenReduceMotion = reduceMotion || preferences.screenAnimation === 'none';
  const readerTransition = useRef(new Animated.Value(session ? 1 : 0)).current;
  const closingReader = useRef(false);
  const book = session?.book;
  const settings = session?.settings ?? defaults;
  const readerSettings = useMemo(() => preferences.ePaper && settings.layout !== 'horizontal'
    ? { ...settings, layout: 'horizontal' as const } : settings, [preferences.ePaper, settings]);
  const insets = useSafeAreaInsets();
  const readerSideInset = Math.max(insets.left, insets.right);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setSystemReduceMotion(enabled); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);

  function animateReader(toValue: number, complete?: () => void) {
    if (reduceMotion) {
      readerTransition.setValue(toValue);
      complete?.();
      return;
    }
    Animated.timing(readerTransition, { toValue, duration: 220,
      easing: Easing.out(Easing.cubic), useNativeDriver: true })
      .start(({ finished }) => { if (finished) complete?.(); });
  }

  function openBook(selected: Book, chapter?: ChapterPosition, backLabel = 'Back to book details') {
    if (chapter && progressFor(selected.id)?.position !== chapter.index + 1) {
      saveProgress(selected.id, { position: chapter.index + 1, total: chapter.total, fraction: 0 });
    }
    const preferences = readingSettingsFor(selected.id, defaults);
    saveSetting('last-open-book', selected.id);
    readerTransition.setValue(reduceMotion ? 1 : 0);
    setSession({ book: selected, settings: preferences, backLabel });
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
      setSession({ ...session, settings: next });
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
  const isNight = !preferences.ePaper && (settings.appearance === 'on' || (settings.appearance === 'system' && scheme === 'dark'));
  const palette = preferences.ePaper ? ePaper : isNight ? night : day;
  const styles = preferences.ePaper ? paperStyles : isNight ? nightStyles : dayStyles;
  if (!selection) {
    return <PaletteContext.Provider value={palette}>
      <StatusBar barStyle={isNight ? 'light-content' : 'dark-content'} />
      <AppearanceSetup />
    </PaletteContext.Provider>;
  }
  return (
    <PaletteContext.Provider value={palette}>
      <StatusBar barStyle={isNight ? 'light-content' : 'dark-content'} />
      <View style={styles.screen} accessibilityElementsHidden={!!book}
        importantForAccessibility={book ? 'no-hide-descendants' : 'auto'}>
        <HomeScreen active={!book && !settingsOpen} reduceMotion={screenReduceMotion} onOpen={openBook}
          onResume={(entry) => openBook(entry, undefined, 'Back to history')}
          preferences={preferences} onSettings={() => setSettingsOpen(true)} />
      </View>
      {book && <Animated.View style={[StyleSheet.absoluteFill, { opacity: readerTransition }]}>
        <View style={[styles.screen, { paddingHorizontal: readerSideInset }]}>
          <Reader key={book.id} book={book} close={closeBook} settings={readerSettings}
            backLabel={session?.backLabel ?? 'Back to library'}
            reduceMotion={reduceMotion} onSettings={() => setSettingsOpen(true)} />
        </View>
      </Animated.View>}
      <SettingsScreen visible={settingsOpen} reduceMotion={screenReduceMotion} format={book?.format} settings={settings} change={changeSetting}
        preferences={preferences} changePreference={changePreference}
        reset={session ? () => {
          saveBookSettings(session.book.id, defaults);
          setSession({ ...session, settings: defaults });
        } : undefined} close={() => setSettingsOpen(false)} />
    </PaletteContext.Provider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      {ExtensionHost && <ExtensionHost />}
      <AppAppearanceProvider>
        <AppContent />
      </AppAppearanceProvider>
    </SafeAreaProvider>
  );
}

const makeStyles = ({ paper, ink, accent, border, error, surface, raised }: typeof day, opaque = false) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: paper },
  overlay: { position: 'absolute', left: 0, right: 0, backgroundColor: opaque ? surface : `${surface}f5` },
  glassOverlay: { backgroundColor: 'transparent' },
  glassControls: { width: '94%', maxWidth: layout.contentWidth, alignSelf: 'center' },
  unruled: { borderTopWidth: 0, borderBottomWidth: 0 },
  toolbar: { minHeight: toolbarHeight, flexDirection: 'row', alignItems: 'center', gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: border, paddingHorizontal: 4 },
  action: { ...actionText, color: ink, fontSize: 18 },
  disabled: { opacity: 0.4 },
  readerTitle: { flex: 1, fontSize: 19, color: ink },
  web: { flex: 1, backgroundColor: paper },
  pdf: { flex: 1, width: '100%', backgroundColor: raised },
  pdfFrame: { overflow: 'hidden' },
  chapterErrorText: { marginVertical: 0, flexShrink: 1 },
  chapterError: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  streamError: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    backgroundColor: surface, borderRadius: 12, maxWidth: '90%' },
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
const paperStyles = makeStyles(ePaper, true);
function useStyles() {
  const colors = usePalette();
  return colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
}
