import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import Pdf from 'react-native-pdf';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { openEpub } from './src/epub';
import { type Book, importBook, localBooks, samples } from './src/library';

type Epub = ReturnType<typeof openEpub>;
type Publication = { format: 'epub'; epub: Epub } | { format: 'pdf'; uri: string };

function message(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function BookRow({ book, onOpen }: { book: Book; onOpen: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${book.title}, ${book.format.toUpperCase()}`}
      onPress={onOpen}
      style={styles.book}
    >
      <View style={styles.bookFormat}><Text style={styles.format}>{book.format.toUpperCase()}</Text></View>
      <Text style={styles.bookTitle}>{book.title}</Text>
      <Text style={styles.chevron} importantForAccessibility="no">›</Text>
    </Pressable>
  );
}

function Library({ onOpen }: { onOpen: (book: Book) => void }) {
  const [books, setBooks] = useState<Book[]>([]);
  const [error, setError] = useState<string>();
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    try {
      setBooks(localBooks());
    } catch (cause) {
      setError(message(cause, 'Could not load the library.'));
    }
  }, []);

  async function addBook() {
    setImporting(true);
    setError(undefined);
    try {
      if (await importBook()) setBooks(localBooks());
    } catch (cause) {
      setError(message(cause, 'Could not import the book.'));
    } finally {
      setImporting(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.library}>
      <Text style={styles.brand}>LNReader</Text>
      <Text accessibilityRole="header" style={styles.heading}>Your library</Text>
      <Pressable accessibilityRole="button" onPress={addBook} disabled={importing} style={styles.importButton}>
        <Text style={styles.importLabel}>{importing ? 'Importing…' : '+  Import a book'}</Text>
      </Pressable>
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Text accessibilityRole="header" style={styles.section}>Imported books</Text>
      {books.length === 0
        ? <Text style={styles.empty}>Import an EPUB or PDF from your device to read it offline.</Text>
        : books.map((book) => <BookRow key={book.id} book={book} onOpen={() => onOpen(book)} />)}
      <Text accessibilityRole="header" style={styles.section}>Sample books</Text>
      {samples.map((book) => <BookRow key={book.id} book={book} onOpen={() => onOpen(book)} />)}
    </ScrollView>
  );
}

function EpubReader({ epub }: { epub: Epub }) {
  const [index, setIndex] = useState(0);
  let html: string;
  try {
    html = epub.chapter(index);
  } catch (cause) {
    return (
      <>
        <Text accessibilityRole="alert" style={styles.readerError}>{message(cause, 'Could not open this section.')}</Text>
        <ChapterControls index={index} total={epub.count} select={setIndex} />
      </>
    );
  }
  return (
    <>
      <WebView
        key={index}
        source={{ html }}
        javaScriptEnabled={false}
        domStorageEnabled={false}
        allowFileAccess={false}
        originWhitelist={['about:blank']}
        onShouldStartLoadWithRequest={({ url }) => url === 'about:blank'}
        style={styles.web}
      />
      <ChapterControls index={index} total={epub.count} select={setIndex} />
    </>
  );
}

function ChapterControls({ index, total, select }: {
  index: number; total: number; select: (index: number) => void;
}) {
  return (
    <View style={styles.controls}>
      <Pressable accessibilityRole="button" disabled={index === 0} onPress={() => select(index - 1)} style={styles.control}>
        <Text style={[styles.action, index === 0 && styles.disabled]}>Previous</Text>
      </Pressable>
      <Text style={styles.position}>{index + 1} of {total}</Text>
      <Pressable accessibilityRole="button" disabled={index + 1 === total} onPress={() => select(index + 1)} style={styles.control}>
        <Text style={[styles.action, index + 1 === total && styles.disabled]}>Next</Text>
      </Pressable>
    </View>
  );
}

function PdfReader({ uri }: { uri: string }) {
  const [position, setPosition] = useState<{ page: number; total: number }>();
  const [error, setError] = useState<string>();
  if (error) return <Text accessibilityRole="alert" style={styles.readerError}>{error}</Text>;
  return (
    <View style={styles.web}>
      <Pdf
        source={{ uri }}
        onLoadComplete={(total) => setPosition((current) => current ?? { page: 1, total })}
        onPageChanged={(page, total) => setPosition({ page, total })}
        onError={(cause) => setError(message(cause, 'Could not render this PDF.'))}
        onPressLink={() => {}}
        style={styles.pdf}
      />
      {position && <Text style={styles.pdfPosition}>Page {position.page} of {position.total}</Text>}
    </View>
  );
}

function Reader({ book, close }: { book: Book; close: () => void }) {
  const [publication, setPublication] = useState<Publication>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const file = await book.file();
        if (!current) return;
        const content: Publication = book.format === 'epub'
          ? { format: 'epub', epub: openEpub(await file.bytes()) }
          : { format: 'pdf', uri: file.uri };
        if (current) setPublication(content);
      } catch (cause) {
        if (current) setError(message(cause, 'Could not open the book.'));
      }
    }
    void load();
    return () => { current = false; };
  }, [book]);

  const title = publication?.format === 'epub' ? publication.epub.title || book.title : book.title;
  return (
    <View style={styles.web}>
      <View style={styles.toolbar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to library" onPress={close} style={styles.back}>
          <Text style={styles.action}>‹ Library</Text>
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.readerTitle}>{title}</Text>
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.readerError}>{error}</Text>
        : !publication ? <ActivityIndicator style={styles.loading} accessibilityLabel="Opening book" />
        : publication.format === 'epub' ? <EpubReader epub={publication.epub} />
        : <PdfReader uri={publication.uri} />}
    </View>
  );
}

export default function App() {
  const [book, setBook] = useState<Book>();
  useEffect(() => {
    if (!book) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setBook(undefined);
      return true;
    });
    return () => listener.remove();
  }, [book]);
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.screen}>
        {book ? <Reader key={book.id} book={book} close={() => setBook(undefined)} /> : <Library onOpen={setBook} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const paper = '#fcf8f0';
const ink = '#26251f';
const green = '#34482e';
const border = '#e6dfd1';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: paper },
  library: { width: '100%', alignSelf: 'center', maxWidth: 680, padding: 24, paddingTop: 34 },
  brand: { color: green, fontSize: 15, fontWeight: '700' },
  heading: { color: ink, fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }), fontSize: 39, marginTop: 8, marginBottom: 22 },
  importButton: { borderRadius: 12, backgroundColor: green, paddingHorizontal: 15, paddingVertical: 13, alignSelf: 'flex-start' },
  importLabel: { color: '#fffaf0', fontSize: 16, fontWeight: '600' },
  section: { color: ink, fontSize: 19, fontWeight: '700', marginTop: 32, marginBottom: 10 },
  empty: { color: '#5c5b51', fontSize: 15, lineHeight: 22 },
  error: { color: '#922f22', marginTop: 12 },
  book: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, borderTopWidth: 1, borderColor: border },
  bookFormat: { width: 49, borderRadius: 7, paddingVertical: 7, backgroundColor: '#e8ecdf', alignItems: 'center' },
  format: { color: green, fontSize: 12, fontWeight: '700' },
  bookTitle: { flex: 1, color: ink, fontSize: 16 },
  chevron: { color: green, fontSize: 26 },
  toolbar: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderBottomWidth: 1, borderColor: border, paddingRight: 16 },
  back: { justifyContent: 'center', minHeight: 48, paddingHorizontal: 16 },
  action: { color: green, fontSize: 15, fontWeight: '700' },
  disabled: { color: '#77776b' },
  readerTitle: { flex: 1, fontSize: 16, color: ink, fontWeight: '600' },
  web: { flex: 1, backgroundColor: paper },
  pdf: { flex: 1, width: '100%', backgroundColor: '#e8e4db' },
  pdfPosition: { textAlign: 'center', color: ink, fontSize: 14, padding: 10 },
  readerError: { flex: 1, color: '#922f22', padding: 22 },
  loading: { flex: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderColor: border },
  control: { padding: 15, minHeight: 48 },
  position: { color: '#5c5b51', fontSize: 14 },
});
