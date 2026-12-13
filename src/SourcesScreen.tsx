import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { ModalHeader } from './ModalHeader';
import { day, night, usePalette } from './palette';
import {
  downloadedChapters, refreshSavedNovel, removeSourceRepository, savedNovels, saveDownloadedChapter,
  saveNovel, saveSourceRepository, sourceRepositories,
} from './reader-state';
import { catalogSource, fetchNovelChapter, fetchRepository, gutenbergSource, type Chapter, type Novel } from './sources';
import { actionText, control, layout } from './ui';

export function SourcesScreen({ initialNovel, close, reduceMotion, onRead }: {
  initialNovel?: Novel; close: () => void; reduceMotion: boolean; onRead: (novel: Novel, index: number) => void;
}) {
  const colors = usePalette();
  const styles = colors.night ? nightStyles : dayStyles;
  const { top } = useSafeAreaInsets();
  const [repositories, setRepositories] = useState(sourceRepositories);
  const [manage, setManage] = useState(false);
  const [query, setQuery] = useState('');
  const [sourceUrl, setSourceUrl] = useState<string>();
  const [url, setUrl] = useState('');
  const [results, setResults] = useState<Novel[]>([]);
  const [novel, setNovel] = useState(initialNovel);
  const [inLibrary, setInLibrary] = useState(!!initialNovel);
  const [available, setAvailable] = useState(() => initialNovel ? downloadedChapters(initialNovel.id) : new Map<string, string>());
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let current = true;
    const selected = repositories.find((entry) => entry.url === sourceUrl);
    const sources = selected ? [catalogSource(selected)]
      : sourceUrl === 'gutenberg' ? [gutenbergSource] : [gutenbergSource, ...repositories.map(catalogSource)];
    void Promise.all(sources.map((source) => source.search(query))).then((books) => {
      if (current) setResults(books.flat());
    });
    return () => { current = false; };
  }, [repositories, query, sourceUrl]);

  function back() {
    if (busy) return;
    setError(undefined);
    if (manage) setManage(false);
    else if (novel && !initialNovel) setNovel(undefined);
    else close();
  }

  async function run(label: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError(undefined);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'The source could not be reached.');
    } finally {
      setBusy(undefined);
    }
  }

  function select(book: Novel) {
    void run('Opening title…', async () => {
      const saved = savedNovels().find(({ novel }) => novel.id === book.id)?.novel;
      const details = saved ? (book.epub ? saved : refreshSavedNovel(saved, book))
        : book.epub ? await gutenbergSource.details(book) : book;
      setNovel(details);
      setInLibrary(!!saved);
      setAvailable(downloadedChapters(details.id));
    });
  }

  function download(book: Novel, chapter: Chapter) {
    void run(`Downloading ${chapter.title}…`, async () => {
      const body = await fetchNovelChapter(book, chapter);
      saveDownloadedChapter(book.id, chapter.id, body);
      setAvailable(downloadedChapters(book.id));
    });
  }

  function addRepository(address: string) {
    void run('Loading repository…', async () => {
      saveSourceRepository(await fetchRepository(address));
      setRepositories(sourceRepositories());
      setUrl('');
    });
  }

  function button(label: string, action: () => void, primary = false) {
    return <FeedbackPressable accessibilityRole="button" disabled={!!busy} onPress={action}
      style={[styles.button, primary && styles.primary, busy && styles.disabled]}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </FeedbackPressable>;
  }

  return (
    <EdgeModal onRequestClose={back} animationType={reduceMotion ? 'none' : 'slide'}>
      <View style={[styles.screen, { paddingTop: top }]}>
        <ModalHeader title={manage ? 'Source repositories' : novel ? 'Chapters' : 'Browse'}
          close={back} disabled={!!busy} />
        <ModalScrollView contentContainerStyle={styles.content}>
          {busy && <View style={styles.status} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.green} /><Text style={styles.secondary}>{busy}</Text>
          </View>}
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {manage ? <>
            <Text style={styles.secondary}>Add an HTTPS catalog for books you have permission to distribute.</Text>
            <TextInput accessibilityLabel="Repository URL" value={url} onChangeText={setUrl}
              style={styles.input} keyboardType="url" autoCapitalize="none" autoCorrect={false}
              placeholder="https://example.org/catalog.json" placeholderTextColor={colors.muted} />
            {button('Add repository', () => addRepository(url), true)}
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
            {inLibrary ? <Text style={styles.secondary}>{available.size} of {novel.chapters.length} chapters available offline</Text>
              : button('Add to library', () => { saveNovel(novel); setInLibrary(true); }, true)}
            {novel.chapters.map((chapter, index) => (
              <View key={chapter.id} style={[styles.entry, styles.chapter]}>
                <Text style={[styles.title, styles.copy]}>{chapter.title}</Text>
                {available.has(chapter.id) ? button(`Read ${chapter.title}`, () => onRead(novel, index))
                  : inLibrary ? button(`Download ${chapter.title}`, () => download(novel, chapter))
                    : null}
              </View>
            ))}
          </> : <>
            <TextInput accessibilityLabel="Search novels" value={query} onChangeText={setQuery} style={styles.input}
              placeholder="Search titles or authors" placeholderTextColor={colors.muted} autoCorrect={false} />
            <View style={styles.actions}>
              {button('All sources', () => setSourceUrl(undefined), sourceUrl === undefined)}
              {button('Project Gutenberg', () => setSourceUrl('gutenberg'), sourceUrl === 'gutenberg')}
              {repositories.map((repository) => <View key={repository.url}>
                {button(repository.name, () => setSourceUrl(repository.url), sourceUrl === repository.url)}
              </View>)}
            </View>
            {button('Source repositories', () => setManage(true))}
            {results.map((item) => (
              <FeedbackPressable key={item.id} accessibilityRole="button" accessibilityLabel={`Browse ${item.title}`}
                disabled={!!busy} onPress={() => select(item)} style={styles.entry}>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.secondary}>{[item.author, item.source].filter(Boolean).join(' · ')}</Text>
              </FeedbackPressable>
            ))}
            {!results.length && <Text style={styles.secondary}>No matches.</Text>}
          </>}
        </ModalScrollView>
      </View>
    </EdgeModal>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { width: '100%', alignSelf: 'center', maxWidth: layout.contentWidth, padding: layout.gutter, gap: 12 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { ...control, color: colors.ink, backgroundColor: colors.surface, borderColor: colors.border,
    borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  button: { ...control, backgroundColor: colors.surface, alignSelf: 'flex-start', padding: 10, paddingHorizontal: 14 },
  primary: { backgroundColor: colors.green },
  buttonText: { ...actionText, color: colors.green, textAlign: 'center' },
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
