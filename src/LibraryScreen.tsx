import { useEffect, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Book, importBooks, localBooks, readMetadata, samples } from './library';
import { type BookMetadata, type Progress, progressFor } from './reader-state';

import { day, night, usePalette } from './palette';

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function readingPosition(book: Book, progress: Progress | undefined) {
  if (!progress) return 'Unread';
  return `${book.format === 'pdf' ? 'Page' : 'Section'} ${progress.position} of ${progress.total}`;
}

function BookRow({ book, progress, showFilename, onOpen, onDetails }: {
  book: Book; progress?: Progress; showFilename: boolean; onOpen: () => void; onDetails: () => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.book}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${book.title}, ${book.format.toUpperCase()}`}
        accessibilityHint={showFilename ? book.filename : undefined}
        onPress={onOpen}
        style={styles.bookMain}
      >
        <BookCover key={book.cover ? 'cover' : 'placeholder'} cover={book.cover} />
        <View style={styles.bookText}>
          <Text style={styles.bookTitle}>{book.title}</Text>
          {book.author && <Text style={styles.secondary}>{book.author}</Text>}
          {showFilename && <Text numberOfLines={1} style={styles.secondary}>{book.filename}</Text>}
          <Text style={styles.secondary}>{book.format.toUpperCase()} · {readingPosition(book, progress)}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Details for ${book.title}, ${book.format.toUpperCase()}`}
        onPress={onDetails} style={styles.detailsButton}>
        <Text style={styles.link}>Details</Text>
      </Pressable>
    </View>
  );
}

const placeholder = require('../assets/placeholder-cover.png');

function BookCover({ cover }: { cover?: string }) {
  const [failed, setFailed] = useState(false);
  const styles = useStyles();
  return <Image
    accessible={false}
    source={cover && !failed ? { uri: cover } : placeholder}
    onError={() => setFailed(true)}
    resizeMode="cover"
    style={styles.cover}
  />;
}

function BookDetails({ book, progress, close }: {
  book: Book; progress?: Progress; close: () => void;
}) {
  const styles = useStyles();
  return (
    <Modal onRequestClose={close} animationType="slide">
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.library}>
          <Pressable accessibilityRole="button" onPress={close} style={styles.plainButton}>
            <Text style={styles.link}>Done</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.heading}>{book.title}</Text>
          {([
            ['Author', book.author || 'Unknown'],
            ['Format', book.format.toUpperCase()],
            ['File name', book.filename],
            ['Storage', book.imported ? 'In this app' : 'Included with LNReader'],
            ['Reading progress', readingPosition(book, progress)],
          ]).map(([label, value]) => (
            <View key={label} style={styles.detail}>
              <Text style={styles.detailLabel}>{label}</Text>
              <Text selectable style={styles.detailValue}>{value}</Text>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function LibraryScreen({ active, onOpen, onSettings }: {
  active: boolean; onOpen: (book: Book) => void; onSettings?: () => void;
}) {
  const styles = useStyles();
  const [books, setBooks] = useState<Book[]>([]);
  const [metadata, setMetadata] = useState<Record<string, BookMetadata>>({});
  const [positions, setPositions] = useState<Record<string, Progress | undefined>>({});
  const [details, setDetails] = useState<Book>();
  const [error, setError] = useState<string>();
  const [importing, setImporting] = useState(false);

  function refresh() {
    const imported = localBooks();
    setBooks(imported);
    setPositions(Object.fromEntries([...imported, ...samples].map((book) => [book.id, progressFor(book.id)])));
  }

  useEffect(() => {
    if (!active) return;
    try {
      refresh();
    } catch (cause) {
      setError(errorMessage(cause, 'Could not load the library.'));
    }
  }, [active]);

  useEffect(() => {
    let current = true;
    async function enrich() {
      for (const book of [...books, ...samples]) {
        if (!current) return;
        try {
          const result = await readMetadata(book);
          if (!current) return;
          setMetadata((entries) => ({ ...entries, [book.id]: result }));
        } catch {
          // Keep files accessible by name when the metadata cache is unavailable.
        }
      }
    }
    void enrich();
    return () => { current = false; };
  }, [books]);

  async function addBooks() {
    setImporting(true);
    setError(undefined);
    try {
      const result = await importBooks();
      if (result.imported) refresh();
      if (result.failed) {
        setError(result.failed === 1
          ? 'One file could not be imported. Choose a readable EPUB or PDF.'
          : `${result.failed} files could not be imported. Choose readable EPUB or PDF files.`);
      }
    } catch (cause) {
      setError(errorMessage(cause, 'Could not import the books.'));
    } finally {
      setImporting(false);
    }
  }

  const displayedBooks = books.map((book) => {
    const info = metadata[book.id];
    return { ...book, title: info?.title || book.title, author: info?.author || book.author };
  });
  const editions = new Map<string, number>();
  const editionKey = (book: Book) => `${book.format}:${book.title}`;
  for (const book of displayedBooks) {
    const key = editionKey(book);
    editions.set(key, (editions.get(key) ?? 0) + 1);
  }
  const row = (book: Book, showFilename = false) => (
    <BookRow key={book.id} book={{ ...book, cover: metadata[book.id]?.cover }} progress={positions[book.id]} showFilename={showFilename}
      onOpen={() => onOpen(book)} onDetails={() => setDetails(book)} />
  );

  return (
    <>
      <ScrollView contentContainerStyle={styles.library}>
        <View style={styles.top}>
          <Text style={styles.brand}>LNReader</Text>
          {onSettings && <Pressable accessibilityRole="button" onPress={onSettings} style={styles.plainButton}>
            <Text style={styles.link}>Settings</Text>
          </Pressable>}
        </View>
        <Text accessibilityRole="header" style={styles.heading}>Your library</Text>
        <Pressable accessibilityRole="button" onPress={addBooks} disabled={importing} style={styles.importButton}>
          <Text style={styles.importLabel}>{importing ? 'Importing…' : '+  Import books'}</Text>
        </Pressable>
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Text accessibilityRole="header" style={styles.section}>Imported books</Text>
        {displayedBooks.length ? displayedBooks.map((book) => row(book, (editions.get(editionKey(book)) ?? 0) > 1))
          : <Text style={styles.empty}>Import EPUB or PDF files from your device to read them offline.</Text>}
        <Text accessibilityRole="header" style={styles.section}>Sample books</Text>
        {samples.map((book) => row(book))}
      </ScrollView>
      {details && <BookDetails book={details} progress={positions[details.id]} close={() => setDetails(undefined)} />}
    </>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  library: { width: '100%', alignSelf: 'center', maxWidth: 680, padding: 24, paddingTop: 24 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { color: colors.green, fontSize: 15, fontWeight: '700' },
  heading: { color: colors.ink, fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }), fontSize: 39, marginTop: 8, marginBottom: 22 },
  importButton: { borderRadius: 12, backgroundColor: colors.green, paddingHorizontal: 15, paddingVertical: 13, alignSelf: 'flex-start' },
  importLabel: { color: colors.selectedText, fontSize: 16, fontWeight: '600' },
  section: { color: colors.ink, fontSize: 19, fontWeight: '700', marginTop: 30, marginBottom: 10 },
  empty: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  error: { color: colors.error, marginTop: 12 },
  book: { flexDirection: 'row', alignItems: 'center', minHeight: 74, borderTopWidth: 1, borderColor: colors.border },
  bookMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  cover: { width: 51, height: 71, borderRadius: 5, backgroundColor: '#dce4d3' },
  bookText: { flex: 1, gap: 3 },
  bookTitle: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  secondary: { color: colors.muted, fontSize: 13 },
  detailsButton: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
  plainButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { color: colors.green, fontSize: 14, fontWeight: '700' },
  detail: { gap: 5, paddingVertical: 15, borderTopWidth: 1, borderColor: colors.border },
  detailLabel: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  detailValue: { color: colors.ink, fontSize: 16 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const useStyles = () => usePalette().night ? nightStyles : dayStyles;
