import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Book, importBooks, localBooks, readMetadata, samples } from './library';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import {
  type BookMetadata, type LibraryGroup, type Progress, createLibrary, lastOpenedBooks, libraryGroups,
  libraryMemberships, progressFor, saveSetting, setBookLibrary, setting,
} from './reader-state';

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

function BookDetails({ book, progress, groups, memberships, toggle, close, reduceMotion }: {
  book: Book; progress?: Progress; groups: LibraryGroup[]; memberships: ReturnType<typeof libraryMemberships>;
  toggle: (id: number, included: boolean) => void; close: () => void; reduceMotion: boolean;
}) {
  const styles = useStyles();
  const [error, setError] = useState<string>();
  return (
    <Modal onRequestClose={close} animationType={reduceMotion ? 'none' : 'slide'}>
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
          <View style={styles.detail}>
            <Text accessibilityRole="header" style={styles.detailLabel}>Libraries</Text>
            {groups.length === 0 && <Text style={styles.empty}>Use New library on the library screen to create one.</Text>}
            {groups.map((group) => {
              const checked = memberships.some((entry) => entry.libraryId === group.id && entry.bookId === book.id);
              return (
                <Pressable key={group.id} accessibilityRole="checkbox" accessibilityState={{ checked }}
                  accessibilityLabel={group.name} style={styles.option} onPress={() => {
                    try {
                      toggle(group.id, !checked);
                      setError(undefined);
                    } catch (cause) {
                      setError(errorMessage(cause, 'Could not update this library.'));
                    }
                  }}>
                  <Text style={styles.detailValue}>{group.name}</Text>
                  <Text importantForAccessibility="no" style={styles.link}>{checked ? '✓' : '+'}</Text>
                </Pressable>
              );
            })}
            {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const sortOptions = [
  { id: 'recently-added', label: 'Most recently added' },
  { id: 'recently-read', label: 'Most recently read' },
  { id: 'title', label: 'Title' },
  { id: 'author', label: 'Author' },
] as const;
type Sort = (typeof sortOptions)[number]['id'];

function sortSettingKey(libraryId?: number) {
  return libraryId === undefined ? 'library-sort' : `library-sort:${libraryId}`;
}

function readSort(libraryId?: number): Sort {
  const saved = setting(sortSettingKey(libraryId));
  return sortOptions.find((option) => option.id === saved)?.id ?? 'recently-added';
}

export function LibraryScreen({ active, onOpen, onSettings, reduceMotion }: {
  active: boolean; onOpen: (book: Book) => void; onSettings: () => void; reduceMotion: boolean;
}) {
  const styles = useStyles();
  const [books, setBooks] = useState<Book[]>([]);
  const [metadata, setMetadata] = useState<Record<string, BookMetadata>>({});
  const [positions, setPositions] = useState<Record<string, Progress | undefined>>({});
  const [opened, setOpened] = useState(() => new Map<string, number>());
  const [groups, setGroups] = useState(libraryGroups);
  const [memberships, setMemberships] = useState<ReturnType<typeof libraryMemberships>>([]);
  const [selectedGroup, setSelectedGroup] = useState(() => {
    const stored = Number(setting('last-library'));
    return groups.find(({ id }) => id === stored)?.id;
  });
  const [sort, setSort] = useState(() => readSort(selectedGroup));
  const [menu, setMenu] = useState<'sort' | 'create'>();
  const [name, setName] = useState('');
  const [menuError, setMenuError] = useState<string>();
  const [details, setDetails] = useState<Book>();
  const [error, setError] = useState<string>();
  const [importing, setImporting] = useState(false);

  function refresh() {
    const imported = localBooks();
    setBooks(imported);
    setPositions(Object.fromEntries([...imported, ...samples].map((book) => [book.id, progressFor(book.id)])));
    setOpened(lastOpenedBooks());
    setGroups(libraryGroups());
    setMemberships(libraryMemberships());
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
      if (result.imported.length) {
        if (selectedGroup !== undefined) for (const id of result.imported) setBookLibrary(id, selectedGroup, true);
        refresh();
      }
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

  function openMenu(next: 'sort' | 'create') {
    setName('');
    setMenuError(undefined);
    setMenu(next);
  }

  function selectLibrary(id?: number) {
    saveSetting('last-library', id === undefined ? '' : String(id));
    setSort(readSort(id));
    setSelectedGroup(id);
  }

  function addLibrary() {
    try {
      const group = createLibrary(name);
      setGroups((current) => [...current, group]);
      selectLibrary(group.id);
      setMenu(undefined);
    } catch (cause) {
      setMenuError(errorMessage(cause, 'Could not create the library.'));
    }
  }

  const group = groups.find(({ id }) => id === selectedGroup);
  const memberIds = new Set(memberships.filter(({ libraryId }) => libraryId === group?.id).map(({ bookId }) => bookId));
  const displayedBooks = [...books, ...samples].filter(({ id }) => !group || memberIds.has(id)).map((book) => {
    const info = metadata[book.id];
    return { ...book, title: info?.title || book.title, author: info?.author || book.author, cover: info?.cover };
  }).sort((left, right) => {
    let order = 0;
    if (sort === 'recently-read') {
      order = (opened.get(right.id) ?? Number(!!positions[right.id])) -
        (opened.get(left.id) ?? Number(!!positions[left.id]));
    } else if (sort === 'recently-added') {
      order = (right.addedAt ?? 0) - (left.addedAt ?? 0);
    } else if (sort === 'author') {
      order = Number(!left.author) - Number(!right.author) || (left.author ?? '').localeCompare(right.author ?? '');
    }
    return order || left.title.localeCompare(right.title) || left.filename.localeCompare(right.filename);
  });
  const editions = new Map<string, number>();
  const editionKey = (book: Book) => `${book.format}:${book.title}`;
  for (const book of displayedBooks) {
    const key = editionKey(book);
    editions.set(key, (editions.get(key) ?? 0) + 1);
  }
  const row = (book: Book, showFilename: boolean) => (
    <BookRow key={book.id} book={book} progress={positions[book.id]} showFilename={showFilename}
      onOpen={() => onOpen(book)} onDetails={() => setDetails(book)} />
  );

  return (
    <>
      <ScrollView style={styles.bookList} contentContainerStyle={styles.library}>
        <Text accessibilityRole="header" style={styles.heading}>{group?.name ?? 'Your library'}</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={addBooks} disabled={importing} style={styles.importButton}>
            <Text style={styles.importLabel}>{importing ? 'Importing…' : '+  Import books'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Sort books" onPress={() => openMenu('sort')} style={styles.sortButton}>
            <Text style={styles.link}>Sort</Text>
          </Pressable>
        </View>
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {displayedBooks.length ? displayedBooks.map((book) => row(book, (editions.get(editionKey(book)) ?? 0) > 1))
          : <Text style={styles.empty}>Import books here or add them from a book’s Details.</Text>}
      </ScrollView>
      <View style={styles.tabBar}>
        <ScrollView horizontal style={styles.tabs} contentContainerStyle={styles.tabStrip} showsHorizontalScrollIndicator={false}>
          {[{ id: undefined, name: 'All books' }, ...groups].map((item) => (
            <Pressable key={item.id ?? 'all'} accessibilityRole="tab" accessibilityState={{ selected: item.id === group?.id }}
              onPress={() => selectLibrary(item.id)} style={[styles.tab, item.id === group?.id && styles.selectedTab]}>
              <Text numberOfLines={1} style={[styles.link, item.id === group?.id && styles.selectedTabText]}>{item.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel="New library" onPress={() => openMenu('create')} style={styles.tab}>
          <Text style={styles.addTab}>+</Text>
        </Pressable>
        <Pressable accessibilityRole="tab" onPress={onSettings} style={styles.tab}>
          <Text style={styles.link}>Settings</Text>
        </Pressable>
      </View>
      {details && <BookDetails book={details} progress={positions[details.id]} groups={groups} memberships={memberships}
        reduceMotion={reduceMotion} close={() => setDetails(undefined)} toggle={(id, included) => {
          setBookLibrary(details.id, id, included);
          setMemberships(libraryMemberships());
        }} />}
      <Modal visible={menu !== undefined} transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={() => setMenu(undefined)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.menuOverlay, menu === 'create' && Platform.OS === 'android' && styles.centerMenu]}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setMenu(undefined)} />
          <SafeAreaView edges={['bottom']} style={styles.menuCard} accessibilityViewIsModal>
            <View style={styles.menuHeader}>
              <Text accessibilityRole="header" style={styles.menuTitle}>{menu === 'create' ? 'New library' : 'Sort books'}</Text>
              <Pressable accessibilityRole="button" onPress={() => setMenu(undefined)} style={styles.plainButton}>
                <Text style={styles.link}>Cancel</Text>
              </Pressable>
            </View>
            {menu === 'create' ? <>
              <TextInput value={name} onChangeText={setName} accessibilityLabel="Library name" placeholder="Library name"
                placeholderTextColor={styles.empty.color} style={styles.input} maxLength={60} returnKeyType="done" onSubmitEditing={addLibrary} />
              {menuError && <Text accessibilityRole="alert" style={styles.error}>{menuError}</Text>}
              <Pressable accessibilityRole="button" onPress={addLibrary} style={styles.importButton}>
                <Text style={styles.importLabel}>Create library</Text>
              </Pressable>
            </> : sortOptions.map((option) => (
              <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: option.id === sort }}
                accessibilityLabel={option.label} style={styles.option} onPress={() => {
                  saveSetting(sortSettingKey(selectedGroup), option.id);
                  setSort(option.id);
                  setMenu(undefined);
                }}>
                <Text style={styles.detailValue}>{option.label}</Text>
                {option.id === sort && <Text importantForAccessibility="no" style={styles.link}>✓</Text>}
              </Pressable>
            ))}
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  bookList: { flex: 1 },
  library: { width: '100%', alignSelf: 'center', maxWidth: 680, padding: 24, paddingTop: 24 },
  heading: { color: colors.ink, fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }), fontSize: 39, marginTop: 8, marginBottom: 22 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, gap: 12 },
  importButton: { borderRadius: 12, backgroundColor: colors.green, paddingHorizontal: 15, paddingVertical: 13, alignSelf: 'flex-start' },
  importLabel: { color: colors.selectedText, fontSize: 16, fontWeight: '600' },
  sortButton: { minHeight: 44, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 12, justifyContent: 'center' },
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
  tabBar: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12,
    paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.readerFooter },
  tabs: { flex: 1, flexGrow: 1 },
  tabStrip: { gap: 4, alignItems: 'center' },
  tab: { minWidth: 44, minHeight: 44, maxWidth: 150, paddingHorizontal: 11, justifyContent: 'center',
    alignItems: 'center', borderRadius: 12 },
  selectedTab: { backgroundColor: colors.green },
  selectedTabText: { color: colors.selectedText },
  addTab: { color: colors.green, fontSize: 23, lineHeight: 26 },
  menuOverlay: { flex: 1, backgroundColor: '#0007', justifyContent: 'flex-end' },
  centerMenu: { justifyContent: 'center', paddingHorizontal: 16 },
  menuCard: { width: '100%', maxWidth: 520, alignSelf: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    backgroundColor: colors.paper, padding: 22, gap: 10 },
  menuHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  menuTitle: { color: colors.ink, fontSize: 23, fontWeight: '700' },
  input: { color: colors.ink, fontSize: 16, minHeight: 48, paddingHorizontal: 12, borderWidth: 1,
    borderColor: colors.border, borderRadius: 12, marginBottom: 6 },
  option: { minHeight: 44, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.readerFooter,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const useStyles = () => usePalette().night ? nightStyles : dayStyles;
