import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import Pdf from 'react-native-pdf';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { maxEpubBytes, openEpub } from './src/epub';
import { type Book } from './src/library';
import { LibraryScreen, colors, errorMessage as message } from './src/LibraryScreen';
import { progressFor, saveProgress } from './src/reader-state';

type Epub = ReturnType<typeof openEpub>;
type Publication = { format: 'epub'; epub: Epub } | { format: 'pdf'; uri: string };

function EpubReader({ epub, id }: { epub: Epub; id: string }) {
  const [index, setIndex] = useState(() => Math.min(epub.count - 1, Math.max(0, (progressFor(id)?.position ?? 1) - 1)));
  function select(next: number) {
    saveProgress(id, { position: next + 1, total: epub.count, fraction: 0 });
    setIndex(next);
  }
  let html: string;
  try {
    html = epub.chapter(index);
  } catch (cause) {
    return (
      <>
        <Text accessibilityRole="alert" style={styles.readerError}>{message(cause, 'Could not open this section.')}</Text>
        <ChapterControls index={index} total={epub.count} select={select} />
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
      <ChapterControls index={index} total={epub.count} select={select} />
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

function PdfReader({ uri, id }: { uri: string; id: string }) {
  const [initialPage] = useState(() => progressFor(id)?.position ?? 1);
  const [position, setPosition] = useState<{ page: number; total: number }>();
  const [error, setError] = useState<string>();
  if (error) return <Text accessibilityRole="alert" style={styles.readerError}>{error}</Text>;
  return (
    <View style={styles.web}>
      <Pdf
        source={{ uri }}
        page={initialPage}
        onLoadComplete={(total) => setPosition((current) => current ?? { page: Math.min(initialPage, total), total })}
        onPageChanged={(page, total) => {
          if (page < 1 || page > total) return;
          setPosition({ page, total });
          saveProgress(id, { position: page, total, fraction: 0 });
        }}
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
        if (book.format === 'epub' && file.size > maxEpubBytes) throw new Error('This EPUB is too large to open.');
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
        : publication.format === 'epub' ? <EpubReader epub={publication.epub} id={book.id} />
        : <PdfReader uri={publication.uri} id={book.id} />}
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
        {book ? <Reader key={book.id} book={book} close={() => setBook(undefined)} /> : <LibraryScreen onOpen={setBook} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const { paper, ink, green, border } = colors;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: paper },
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
