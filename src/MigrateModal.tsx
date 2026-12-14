import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BookCover } from './BookCover';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { ModalHeader } from './ModalHeader';
import { useModalSwipe } from './navigation-motion';
import { day, ePaper, night, usePalette } from './palette';
import { migrateNovel } from './reader-state';
import { resolveNovel, type Novel } from './sources';
import { actionText, control, layout } from './ui';

export type SearchableSource = {
  id: string;
  label: string;
  search: (query: string, signal: AbortSignal) => Promise<Novel[]>;
};

export function MigrateModal({ book, sources, reduceMotion, close, onMigrated }: {
  book: Novel;
  sources: SearchableSource[];
  reduceMotion: boolean;
  close: () => void;
  onMigrated: (migrated: Novel) => void;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, left, right } = useSafeAreaInsets();
  const [query, setQuery] = useState(book.title);
  const [searching, setSearching] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [results, setResults] = useState<Novel[]>([]);
  const [selected, setSelected] = useState<Novel>();
  const [error, setError] = useState<string>();

  const busy = migrating;
  const swipe = useModalSwipe('back', () => { if (!busy) close(); }, !busy);

  useEffect(() => {
    const term = query.trim();
    if (!term || !sources.length) {
      setResults([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    setError(undefined);
    const timer = setTimeout(() => {
      void Promise.allSettled(sources.map((source) => source.search(term, controller.signal)))
        .then((outcomes) => {
          if (controller.signal.aborted) return;
          const matches = outcomes
            .flatMap((outcome) => outcome.status === 'fulfilled' ? outcome.value : [])
            .filter((item) => item.id !== book.id);
          setResults(matches);
          if (!matches.length) {
            const failed = outcomes.find((outcome) => outcome.status === 'rejected') as PromiseRejectedResult | undefined;
            if (failed) setError(failed.reason instanceof Error ? failed.reason.message : 'Search failed.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [book.id, query, sources]);

  async function pickCandidate(candidate: Novel) {
    if (migrating) return;
    setMigrating(true);
    setError(undefined);
    try {
      const resolved = await resolveNovel(candidate);
      if (!resolved.chapters.length) throw new Error('Target source returned no chapters for this book.');
      setSelected(resolved);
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
      onMigrated(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not migrate book.');
      setMigrating(false);
    }
  }

  return (
    <EdgeModal onRequestClose={() => { if (!busy) close(); }} animationType={reduceMotion ? 'none' : 'fade'}>
      <View {...swipe} style={[styles.screen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>
        <ModalHeader title={`Migrate ${book.title}`} close={() => { if (!busy) close(); }} disabled={busy} />
        <ModalScrollView contentContainerStyle={styles.content}>
          <Text style={styles.secondary}>
            Current source: {book.source} · {book.chapters.length} chapters
          </Text>
          {selected ? (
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
                Migrating transfers your reading progress and library shelf to {selected.source} and replaces the old source entry.
              </Text>
              <View style={styles.actions}>
                <FeedbackPressable accessibilityRole="button" disabled={busy} onPress={confirmMigration}
                  style={[styles.button, styles.primary, busy && styles.disabled]}>
                  <Text style={[styles.buttonText, styles.primaryText]}>Confirm migration</Text>
                </FeedbackPressable>
                <FeedbackPressable accessibilityRole="button" disabled={busy} onPress={() => setSelected(undefined)}
                  style={[styles.button, busy && styles.disabled]}>
                  <Text style={styles.buttonText}>Choose another</Text>
                </FeedbackPressable>
              </View>
            </View>
          ) : <>
            <TextInput accessibilityLabel="Search target sources" value={query} onChangeText={setQuery}
              style={styles.input} placeholder="Search title across enabled sources"
              placeholderTextColor={colors.muted} autoCorrect={false} editable={!busy} />
            {(searching || migrating) && (
              reduceMotion ? <Text style={styles.secondary}>Searching enabled sources…</Text>
                : <ActivityIndicator accessibilityLabel="Searching enabled sources" color={colors.accent} />
            )}
            {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            {!searching && !results.length && !error && (
              <Text style={styles.secondary}>
                {sources.length ? 'No matching titles found in enabled sources.' : 'Enable at least one source in Extensions to migrate.'}
              </Text>
            )}
            {results.map((item) => (
              <FeedbackPressable key={item.id} accessibilityRole="button" disabled={busy}
                onPress={() => void pickCandidate(item)} style={styles.entry}>
                <View style={styles.thumb}><BookCover cover={item.cover} /></View>
                <View style={styles.copy}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.secondary}>{[item.author, item.source].filter(Boolean).join(' · ')}</Text>
                </View>
              </FeedbackPressable>
            ))}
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
  primary: { backgroundColor: colors.accent },
  buttonText: { ...actionText, color: colors.accent },
  primaryText: { color: colors.selectedText },
  disabled: { opacity: 0.5 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const paperStyles = makeStyles(ePaper);
