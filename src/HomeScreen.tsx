import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Keyboard, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackdrop, useAppAppearance } from './AppAppearance';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { optionalTabs, type HomeSettings, type OptionalTab } from './home-settings';
import { Icon } from './Icon';
import { BookDetails } from './BookDetails';
import { onlineBook, type Book } from './library';
import { type LibraryGroup } from './reader-state';
import { LibraryScreen } from './LibraryScreen';
import { HistoryScreen } from './HistoryScreen';
import { DownloadsScreen } from './DownloadsScreen';
import { SourcesScreen } from './SourcesScreen';
import { day, ePaper, night, usePalette } from './palette';
import { useNavigationMotion, useNavigationSwipe, type SwipeDirection } from './navigation-motion';
import { actionText, layout } from './ui';

type Tab = 'library' | OptionalTab | 'more';
type DetailsRoute = { book: Book; group?: LibraryGroup; fromBrowse?: boolean; parent?: DetailsRoute };

const tabs: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'library', label: 'Library' },
  ...optionalTabs,
  { id: 'more', label: 'More' },
];

export function HomeScreen({ active, onOpen, onResume, onSettings, preferences, reduceMotion }: {
  active: boolean; onOpen: (book: Book, chapter?: { index: number; total: number }) => void;
  onResume: (book: Book) => void; onSettings: () => void;
  preferences: HomeSettings; reduceMotion: boolean;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const glass = useAppAppearance().selection === 'glass' && colors !== ePaper;
  const { top, bottom, left, right } = useSafeAreaInsets();
  const libraryList = useRef<ComponentRef<typeof ScrollView>>(null);
  const [selectedTab, setSelectedTab] = useState<Tab>('library');
  const [details, setDetails] = useState<DetailsRoute>();
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const visibleTabs = tabs.filter(({ id }) => id === 'library' || id === 'more' || preferences[id]);
  const currentIndex = Math.max(0, visibleTabs.findIndex(({ id }) => id === selectedTab));
  const current = visibleTabs[currentIndex];
  const tabMotion = useNavigationMotion(currentIndex, reduceMotion);

  function swipeTab(direction: SwipeDirection) {
    const target = visibleTabs[currentIndex + direction];
    if (!target) return;
    Keyboard.dismiss();
    setSelectedTab(target.id);
  }

  // The Library grid handles its own swipes; the Browse source rail keeps native horizontal scrolling.
  const tabSwipe = useNavigationSwipe('horizontal', swipeTab, active && !details && !downloadsOpen && current.id !== 'library',
    current.id !== 'browse');

  useEffect(() => {
    if (current.id !== selectedTab) setSelectedTab(current.id);
  }, [current.id, selectedTab]);

  useEffect(() => {
    if (!active || details || downloadsOpen || current.id === 'library' || current.id === 'browse') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelectedTab('library');
      return true;
    });
    return () => listener.remove();
  }, [active, current.id, details, downloadsOpen]);

  return (
    <>
      <Animated.View {...tabSwipe} style={[styles.screen, styles.tabViewport, { paddingTop: top, paddingLeft: left, paddingRight: right }, tabMotion]}
        pointerEvents={details ? 'none' : 'auto'} accessibilityElementsHidden={!!details}
        importantForAccessibility={details ? 'no-hide-descendants' : 'auto'}>
        <View style={current.id === 'library' ? styles.screen : styles.hidden}>
          <LibraryScreen active={active && current.id === 'library' && !details} reduceMotion={reduceMotion}
            onDetails={(book, group) => {
              Keyboard.dismiss();
              setDetails({ book, group });
            }} preferences={preferences} listRef={libraryList} onSwipeAtEdge={swipeTab} />
        </View>
        {preferences.browse && <View style={current.id === 'browse' ? styles.screen : styles.hidden}>
          <SourcesScreen active={active && current.id === 'browse' && !details} reduceMotion={reduceMotion}
            close={() => setSelectedTab('library')} onSelect={(novel) => {
              Keyboard.dismiss();
              setDetails({ book: onlineBook(novel), fromBrowse: true });
            }} />
        </View>}
        {current.id === 'history' && <HistoryScreen active={active && !details}
          onDetails={(book) => {
            Keyboard.dismiss();
            setDetails({ book, fromBrowse: !!book.online });
          }} onResume={onResume} />}
        {current.id === 'more' && <View style={styles.screen}>
          <Text accessibilityRole="header" style={styles.title}>More</Text>
          <Pressable accessibilityRole="button" onPress={() => setDownloadsOpen(true)} style={styles.moreRow}>
            <Text style={styles.moreLabel}>Downloads</Text>
            <View style={styles.chevron} />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onSettings} style={styles.moreRow}>
            <Text style={styles.moreLabel}>Settings</Text>
            <View style={styles.chevron} />
          </Pressable>
        </View>}
      </Animated.View>
      <View pointerEvents={details ? 'none' : 'auto'} accessibilityElementsHidden={!!details}
        importantForAccessibility={details ? 'no-hide-descendants' : 'auto'}
        style={[styles.navigationInset, { paddingLeft: left, paddingRight: right,
        paddingBottom: Platform.OS === 'ios' ? Math.max(2, bottom - 6) : bottom },
        glass && styles.glassNavigationInset]}>
        <View style={[styles.navigation, glass && styles.glassNavigation]}>
          {glass && <GlassBackdrop radius={28} />}
          {visibleTabs.map(({ id, label }) => {
            const selected = current.id === id;
            return <Pressable accessibilityRole="tab" accessibilityState={{ selected }} key={id}
              onPress={() => {
                if (id === 'library' && selected) libraryList.current?.scrollTo({ y: 0, animated: !reduceMotion });
                setSelectedTab(id);
              }} style={[styles.destination, glass && styles.glassDestination]}>
              {glass && selected && <View style={styles.glassSelected} />}
              <View style={styles.navIcon}>
                {!glass && selected && <View style={styles.navSelected} />}
                <Icon name={id} color={selected ? (glass ? colors.accent : colors.onIndicator) : colors.muted} />
              </View>
              <Text style={[styles.navLabel, selected && styles.navLabelSelected]}>{label}</Text>
            </Pressable>;
          })}
        </View>
      </View>
      {active && downloadsOpen && !details && <DownloadsScreen reduceMotion={reduceMotion}
        close={() => setDownloadsOpen(false)} onDetails={(novel) => setDetails({ book: onlineBook(novel), fromBrowse: true })} />}
      {details && <BookDetails key={`${details.book.id}:${details.book.online?.kavita?.bookId ?? ''}`}
        active={active} book={details.book} group={details.group} fromBrowse={details.fromBrowse}
        reduceMotion={reduceMotion} close={() => setDetails(details.parent)}
        onSelectBook={(book, fromSeriesList) => setDetails({
          book, fromBrowse: true, parent: fromSeriesList ? details : details.parent,
        })} onRead={(book, chapter) => {
          Keyboard.dismiss();
          onOpen(book, chapter);
        }} />}
    </>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1 },
  tabViewport: { overflow: 'hidden' },
  hidden: { display: 'none' },
  title: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', padding: layout.gutter,
    minHeight: 56, fontSize: 22, color: colors.ink },
  moreRow: { width: '100%', maxWidth: layout.contentWidth, minHeight: 60, alignSelf: 'center',
    paddingHorizontal: layout.gutter, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  moreLabel: { fontSize: 16, color: colors.ink },
  chevron: { width: 8, height: 8, marginRight: 5, borderTopWidth: 2, borderRightWidth: 2,
    borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
  navigationInset: { backgroundColor: colors.surface },
  navigation: { flexDirection: 'row', justifyContent: 'center', paddingTop: 4,
    backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  glassNavigationInset: { backgroundColor: 'transparent' },
  glassNavigation: { width: '94%', maxWidth: 660, alignSelf: 'center', padding: 5,
    backgroundColor: 'transparent', borderTopWidth: 0, marginVertical: 5 },
  destination: { flex: 1, maxWidth: 144, alignItems: 'center', justifyContent: 'flex-end',
    minHeight: 48, paddingHorizontal: 4, paddingBottom: 2, gap: 2 },
  navIcon: { width: '100%', maxWidth: 64, height: 28, alignItems: 'center', justifyContent: 'center' },
  navSelected: { ...StyleSheet.absoluteFill, borderRadius: 16, backgroundColor: colors.indicator },
  glassDestination: { justifyContent: 'center', paddingBottom: 0 },
  glassSelected: { ...StyleSheet.absoluteFill, left: 2, right: 2, borderRadius: 23, backgroundColor: `${colors.indicator}bb` },
  navLabel: { ...actionText, color: colors.muted, fontSize: 12, textAlign: 'center' },
  navLabelSelected: { color: colors.ink },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const paperStyles = makeStyles(ePaper);
