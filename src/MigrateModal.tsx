import type { FilterSelection } from './browse-filters';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BookCover } from './BookCover';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { hapticImpact, hapticSelection, hapticSuccess } from './haptics';
import { kavitaSeriesBooks } from './kavita';
import { ModalHeader } from './ModalHeader';
import { useModalSwipe } from './navigation-motion';
import { day, ePaper, night, usePalette } from './palette';
import { migrateNovel, planMigration } from './reader-state';
import { resolveNovel, type Novel } from './sources';
import { actionText, control, layout } from './ui';

export type SearchableSource = {
  id: string;
  label: string;
  paged?: boolean;
  search: (query: string, signal: AbortSignal, page?: number, filters?: FilterSelection) => Promise<Novel[]>;
};

type SourceSectionState = { loading: boolean; books: Novel[]; error?: string };

export function MigrateModal({ book, library, sources, reduceMotion, close, onMigrated }: {
  book: Novel;
  library: Novel[];
  sources: SearchableSource[];
  reduceMotion: boolean;
  close: () => void;
  onMigrated: (migrated: Novel) => void;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, left, right } = useSafeAreaInsets();
  const savedBooks = useMemo(() => new Map(library.map(novel => [novel.id, novel])), [library]);
  const [query, setQuery] = useState(book.title);
  const [sections, setSections] = useState<Record<string, SourceSectionState>>({});
  const [focusedSourceId, setFocusedSourceId] = useState<string>();
  const [series, setSeries] = useState<{ title: string; books: Novel[] }>();
  const [migrating, setMigrating] = useState(false);
  const [selection, setSelection] = useState<{ book: Novel; plan: ReturnType<typeof planMigration> }>();
  const selected = selection?.book;
  const plan = selection?.plan;
  const [error, setError] = useState<string>();

  const busy = migrating;
  function back() {
    if (busy) return;
    setError(undefined);
    if (selection) setSelection(undefined);
    else if (series) setSeries(undefined);
    else if (focusedSourceId) setFocusedSourceId(undefined);
    else close();
  }
  const swipe = useModalSwipe('back', back, !busy);

  useEffect(() => {
    const term = query.trim();
    if (!term || !sources.length) {
      setSections({});
      return;
    }
    const controller = new AbortController();
    const initial: Record<string, SourceSectionState> = {};
    for (const source of sources) {
      initial[source.id] = { loading: true, books: [] };
    }
    setSections(initial);
    setError(undefined);

    const timer = setTimeout(() => {
      for (const source of sources) {
        void source.search(term, controller.signal)
          .then((books) => {
            if (controller.signal.aborted) return;
            setSections((prev) => ({
              ...prev,
              [source.id]: { loading: false, books: books.filter(item =>
                item.id !== book.id || (item.kavita && item.kavita.bookId === undefined)) },
            }));
          })
          .catch((cause) => {
            if (controller.signal.aborted) return;
            setSections((prev) => ({
              ...prev,
              [source.id]: {
                loading: false,
                books: [],
                error: cause instanceof Error ? cause.message : 'Search failed.',
              },
            }));
          });
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [book.id, query, sources]);

  async function pickCandidate(candidate: Novel) {
    if (migrating) return;
    hapticImpact('light');
    setMigrating(true);
    setError(undefined);
    try {
      let target = candidate;
      if (candidate.kavita && candidate.kavita.bookId === undefined) {
        const books = await kavitaSeriesBooks(candidate, savedBooks.get(candidate.id));
        if (books.length > 1) {
          setSeries({ title: candidate.title, books });
          return;
        }
        target = books[0];
      }
      if (savedBooks.has(target.id)) throw new Error('This book is already in your library.');
      const resolved = await resolveNovel(target);
      setSelection({ book: resolved, plan: planMigration(book.id, resolved) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load target book details.');
    } finally {
      setMigrating(false);
    }
  }

  function confirmMigration() {
    if (!selected || migrating) return;
    setMigrating(true);
    try {
      migrateNovel(book.id, selected);
      hapticSuccess();
      onMigrated(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not migrate book.');
      setMigrating(false);
    }
  }

  const focusedSource = sources.find((s) => s.id === focusedSourceId);

  return (
    // Keep the underlying WKWebView attached while a plugin runs inside this dialog.
    <EdgeModal presentationStyle="overFullScreen" onRequestClose={back} animationType={reduceMotion ? 'none' : 'fade'}>
      <View accessibilityViewIsModal {...swipe} style={[styles.screen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>
        <ModalHeader
          title={series ? 'Choose a book' : focusedSource ? focusedSource.label : `Migrate ${book.title}`}
          close={back}
          disabled={busy}
        />
        <ModalScrollView key={selected ? 'preview' : series ? 'series' : 'search'} contentContainerStyle={styles.content}>
          <Text style={styles.secondary}>
            From {book.source} · {book.chapters.length} chapters
          </Text>
          {migrating && (
            reduceMotion ? <Text style={styles.secondary}>Loading target book…</Text>
              : <ActivityIndicator accessibilityLabel="Loading target book" color={colors.accent} />
          )}
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {selected && plan ? (
            <View style={styles.confirmCard}>
              <View style={styles.row}>
                <View style={styles.thumb}><BookCover cover={selected.cover} /></View>
                <View style={styles.copy}>
                  <Text style={styles.title}>{selected.title}</Text>
                  <Text style={styles.secondary}>{[selected.author, selected.source].filter(Boolean).join(' · ')}</Text>
                  <Text style={styles.secondary}>{selected.chapters.length} chapters</Text>
                </View>
              </View>
              <Text style={styles.secondary}>
                Replace this edition in all your libraries. Keep your settings, history and matching chapter marks.
              </Text>
              {plan.progress && <Text style={styles.title}>Resume at chapter {plan.progress.position} of {plan.progress.total}</Text>}
              {plan.positional && <Text style={styles.secondary}>Some chapters matched by order only. Check that both editions use the same order.</Text>}
              {plan.missingPosition && <Text style={styles.error}>Your current chapter has no match. You’ll lose your reading position.</Text>}
              {plan.unmatched > 0 && <Text style={styles.error}>
                {plan.unmatched} unmatched chapter {plan.unmatched === 1 ? 'mark' : 'marks'} will be lost.
              </Text>}
              {plan.downloads > 0 && <Text style={styles.error}>
                This deletes {plan.downloads} downloaded {plan.downloads === 1 ? 'chapter' : 'chapters'}. Download again from the new source to read offline.
              </Text>}
              <View style={styles.actions}>
                <FeedbackPressable accessibilityRole="button" disabled={busy} onPress={confirmMigration}
                  style={[styles.button, styles.primary, busy && styles.disabled]}>
                  <Text style={[styles.buttonText, styles.primaryText]}>Confirm migration</Text>
                </FeedbackPressable>
                <FeedbackPressable accessibilityRole="button" disabled={busy} onPress={back}
                  style={[styles.button, busy && styles.disabled]}>
                  <Text style={styles.buttonText}>Choose another</Text>
                </FeedbackPressable>
              </View>
            </View>
          ) : series ? <>
            <Text style={styles.title}>{series.title}</Text>
            <Text style={styles.secondary}>Kavita · {series.books.length} books</Text>
            {series.books.map((volume, index) => {
              const saved = savedBooks.has(volume.id);
              return <FeedbackPressable key={volume.id} accessibilityRole="button"
                accessibilityState={{ disabled: busy || saved }} disabled={busy || saved}
                onPress={() => void pickCandidate(volume)} style={styles.entry}>
                <View style={styles.copy}>
                  <Text style={styles.secondary}>Book {index + 1}{saved ? ' · In library' : ''}</Text>
                  <Text style={styles.title}>{volume.title}</Text>
                </View>
                {!saved && <View style={styles.chevron} />}
              </FeedbackPressable>;
            })}
          </> : <>
            <TextInput accessibilityLabel="Search target sources" value={query} onChangeText={setQuery}
              style={styles.input} placeholder="Search title across enabled sources"
              placeholderTextColor={colors.muted} autoCorrect={false} editable={!busy} />
            {!sources.length && (
              <Text style={styles.secondary}>Enable at least one source in Extensions to migrate.</Text>
            )}
            {focusedSource ? (() => {
              const state = sections[focusedSource.id] ?? { loading: false, books: [] };
              return <>
                <FeedbackPressable accessibilityRole="button" onPress={() => { hapticSelection(); setFocusedSourceId(undefined); }}
                  style={styles.backPill}>
                  <Text style={styles.buttonText}>‹ All sources</Text>
                </FeedbackPressable>
                {state.loading && (reduceMotion ? <Text style={styles.secondary}>Searching…</Text>
                  : <ActivityIndicator accessibilityLabel={`Searching ${focusedSource.label}`} color={colors.accent} />)}
                {state.error && <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text>}
                {!state.loading && !state.error && !state.books.length && (
                  <Text style={styles.secondary}>No matching titles found.</Text>
                )}
                {state.books.map((item) => (
                  <FeedbackPressable key={item.id} accessibilityRole="button" disabled={busy}
                    onPress={() => void pickCandidate(item)} style={styles.entry}>
                    <View style={styles.thumb}><BookCover cover={item.cover} /></View>
                    <View style={styles.copy}>
                      <Text style={styles.title}>{item.title}</Text>
                      <Text style={styles.secondary}>{[item.author, item.source].filter(Boolean).join(' · ')}</Text>
                    </View>
                  </FeedbackPressable>
                ))}
              </>;
            })() : sources.map((source) => {
              const state = sections[source.id] ?? { loading: false, books: [] };
              return (
                <View key={source.id} style={styles.carouselSection}>
                  <FeedbackPressable accessibilityRole="button" accessibilityLabel={`Browse ${source.label} matches`}
                    onPress={() => { hapticSelection(); setFocusedSourceId(source.id); }} style={styles.carouselHeader}>
                    <Text style={styles.title}>{source.label}</Text>
                    <View style={styles.chevron} />
                  </FeedbackPressable>
                  {state.loading && (reduceMotion ? <Text style={styles.secondary}>Searching…</Text>
                    : <ActivityIndicator accessibilityLabel={`Searching ${source.label}`} color={colors.accent}
                      style={styles.carouselSpinner} />)}
                  {state.error && <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text>}
                  {!state.loading && !state.error && !state.books.length && (
                    <Text style={styles.secondary}>No matches.</Text>
                  )}
                  {!!state.books.length && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}
                      style={styles.carouselEdge}
                      contentContainerStyle={styles.carouselContent} keyboardShouldPersistTaps="handled">
                      {state.books.map((item) => (
                        <FeedbackPressable key={item.id} accessibilityRole="button" disabled={busy}
                          accessibilityLabel={`Migrate to ${item.title}`}
                          onPress={() => void pickCandidate(item)} style={styles.carouselCard}>
                          <View style={styles.carouselCover}><BookCover cover={item.cover} /></View>
                          <Text numberOfLines={2} style={styles.carouselTitle}>{item.title}</Text>
                        </FeedbackPressable>
                      ))}
                    </ScrollView>
                  )}
                </View>
              );
            })}
          </>}
        </ModalScrollView>
      </View>
    </EdgeModal>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', padding: layout.gutter, gap: 12 },
  input: { ...control, color: colors.ink, backgroundColor: colors.surface, borderColor: colors.border,
    borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, paddingTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 44, height: 64, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surface },
  copy: { flex: 1, gap: 3 },
  title: { fontSize: 16, fontWeight: '600', color: colors.ink },
  secondary: { fontSize: 14, lineHeight: 20, color: colors.muted },
  error: { fontSize: 14, color: colors.error },
  confirmCard: { padding: 14, borderRadius: 12, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, gap: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { ...control, paddingHorizontal: 14, backgroundColor: colors.paper },
  backPill: { ...control, alignSelf: 'flex-start', paddingHorizontal: 12, backgroundColor: colors.surface },
  primary: { backgroundColor: colors.accent },
  buttonText: { ...actionText, color: colors.accent },
  primaryText: { color: colors.selectedText },
  disabled: { opacity: 0.5 },
  carouselSection: { gap: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  carouselHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
  carouselSpinner: { alignSelf: 'flex-start' },
  carouselEdge: { marginHorizontal: -layout.gutter },
  carouselContent: { paddingHorizontal: layout.gutter, gap: 12, paddingVertical: 2 },
  carouselCard: { width: 104, gap: 6 },
  carouselCover: { width: 104, height: 152, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surface },
  carouselTitle: { fontSize: 13, lineHeight: 17, fontWeight: '500', color: colors.ink },
  chevron: { width: 8, height: 8, marginRight: 5, borderTopWidth: 2, borderRightWidth: 2,
    borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const paperStyles = makeStyles(ePaper);
