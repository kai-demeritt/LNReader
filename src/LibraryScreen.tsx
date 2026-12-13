import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal, ModalScrollView } from './EdgeModal';
import { type Book, allBooks, importBooks, readMetadata, removeBook } from './library';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import {
  type BookMetadata, type LibraryGroup, type Progress, allBooksLibraryId, createLibrary, deleteLibrary, lastOpenedBooks, libraryGroups,
  libraryMemberships, librarySortKey, moveLibrary, progressFor, renameLibrary, saveSetting, setBookLibrary, setting,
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

function BookCover({ cover, large }: { cover?: string; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const styles = useStyles();
  return <Image
    accessible={false}
    source={cover && !failed ? { uri: cover } : placeholder}
    onError={() => setFailed(true)}
    resizeMode="cover"
    style={[styles.cover, large && styles.largeCover]}
  />;
}

function BookDetails({ book, progress, groups, memberships, group, toggle, remove, close, reduceMotion }: {
  book: Book; progress?: Progress; groups: LibraryGroup[]; memberships: ReturnType<typeof libraryMemberships>;
  group?: LibraryGroup; toggle: (id: number, included: boolean) => void;
  remove: () => Promise<void>; close: () => void; reduceMotion: boolean;
}) {
  const styles = useStyles();
  const { top } = useSafeAreaInsets();
  const [error, setError] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [removing, setRemoving] = useState(false);
  const removalLabel = group ? 'Remove from library' : book.imported ? 'Delete book' : 'Remove sample';

  function goBack() {
    if (removing) return;
    if (confirm) setConfirm(false);
    else close();
  }

  return (
    <EdgeModal onRequestClose={goBack} animationType={reduceMotion ? 'none' : 'slide'}>
      <View style={[styles.screen, { paddingTop: top }]}>
        <View style={styles.detailsHeader}>
          <Text style={styles.detailLabel}>Book details</Text>
          <Pressable accessibilityRole="button" disabled={removing} onPress={goBack} style={styles.plainButton}>
            <Text style={styles.link}>{confirm ? 'Cancel' : 'Done'}</Text>
          </Pressable>
        </View>
        <ModalScrollView contentContainerStyle={styles.library}>
          <View style={styles.detailsHero}>
            <BookCover key={book.cover ? 'cover' : 'placeholder'} cover={book.cover} large />
            <View style={styles.detailsCopy}>
              <Text accessibilityRole="header" style={styles.detailTitle}>{book.title}</Text>
              {book.author && <Text style={styles.secondary}>{book.author}</Text>}
            </View>
          </View>
          {confirm ? <View style={styles.detail}>
            <Text accessibilityRole="header" style={styles.menuTitle}>{removalLabel}?</Text>
            <Text style={styles.detailValue}>{group
              ? `This removes the book from ${group.name}. It will remain in All books.`
              : book.imported ? 'This deletes the copy stored in LNReader and its reading progress.'
                : 'This removes the sample from your library and clears its reading progress.'}</Text>
            <Pressable accessibilityRole="button" disabled={removing} style={styles.option} onPress={async () => {
              setRemoving(true);
              setError(undefined);
              try { await remove(); }
              catch (cause) {
                setError(errorMessage(cause, 'Could not remove this book.'));
                setRemoving(false);
              }
            }}>
              <Text style={styles.destructive}>{removing ? 'Removing…' : removalLabel}</Text>
            </Pressable>
            {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          </View> : <>
          {book.summary && <View style={styles.detail}>
            <Text style={styles.detailLabel}>Summary</Text>
            <Text style={styles.summary} numberOfLines={expanded ? undefined : 3}>{book.summary}</Text>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
              onPress={() => setExpanded(!expanded)} style={styles.plainButton}>
              <Text style={styles.link}>{expanded ? 'Show less' : 'Read full summary'}</Text>
            </Pressable>
          </View>}
          {([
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
          <Pressable accessibilityRole="button" style={[styles.option, styles.removeBook]} onPress={() => {
            setError(undefined);
            setConfirm(true);
          }}><Text style={styles.destructive}>{removalLabel}</Text></Pressable>
          </>}
        </ModalScrollView>
      </View>
    </EdgeModal>
  );
}

const sortOptions = [
  { id: 'recently-added', label: 'Most recently added' },
  { id: 'recently-read', label: 'Most recently read' },
  { id: 'title', label: 'Title' },
  { id: 'author', label: 'Author' },
] as const;
type Sort = (typeof sortOptions)[number]['id'];

function readSort(libraryId?: number): Sort {
  const saved = setting(librarySortKey(libraryId));
  return sortOptions.find((option) => option.id === saved)?.id ?? 'recently-added';
}

export function LibraryScreen({ active, onOpen, onSettings, reduceMotion }: {
  active: boolean; onOpen: (book: Book) => void; onSettings: () => void; reduceMotion: boolean;
}) {
  const styles = useStyles();
  const { bottom } = useSafeAreaInsets();
  const [books, setBooks] = useState<Book[]>([]);
  const [metadata, setMetadata] = useState<Record<string, BookMetadata>>({});
  const [positions, setPositions] = useState<Record<string, Progress | undefined>>({});
  const [opened, setOpened] = useState(() => new Map<string, number>());
  const [groups, setGroups] = useState(libraryGroups);
  const [memberships, setMemberships] = useState<ReturnType<typeof libraryMemberships>>([]);
  const [selectedGroup, setSelectedGroup] = useState(() => {
    const stored = Number(setting('last-library'));
    return groups.find(({ id }) => id !== allBooksLibraryId && id === stored)?.id;
  });
  const [sort, setSort] = useState(() => readSort(selectedGroup));
  const [menu, setMenu] = useState<'sort' | 'create' | 'manage' | 'rename' | 'delete'>();
  const [managedId, setManagedId] = useState<number>();
  const [name, setName] = useState('');
  const [menuError, setMenuError] = useState<string>();
  const [details, setDetails] = useState<Book>();
  const [error, setError] = useState<string>();
  const [importing, setImporting] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const tabs = useRef<ComponentRef<typeof ScrollView>>(null);
  const revealNewTab = useRef(false);
  const revealSavedTab = useRef(true);

  function refresh() {
    const shelf = allBooks();
    setBooks(shelf);
    setPositions(Object.fromEntries(shelf.map((book) => [book.id, progressFor(book.id)])));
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
      for (const book of books) {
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

  function manageLibrary(id: number) {
    setManagedId(id);
    setMenuError(undefined);
    setMenu('manage');
  }

  function selectLibrary(id?: number) {
    saveSetting('last-library', id === undefined ? '' : String(id));
    setSort(readSort(id));
    setSelectedGroup(id);
  }

  const managedIndex = groups.findIndex(({ id }) => id === managedId);
  const managed = groups[managedIndex];
  const canChangeManagedLibrary = managed && managed.id !== allBooksLibraryId;
  const editingName = menu === 'create' || menu === 'rename';

  function submitLibraryName() {
    try {
      if (menu === 'rename' && canChangeManagedLibrary) {
        renameLibrary(managed.id, name);
        setGroups(libraryGroups());
      } else if (menu === 'create') {
        const created = createLibrary(name);
        revealNewTab.current = true;
        setGroups(libraryGroups());
        selectLibrary(created.id);
      }
      setMenu(undefined);
    } catch (cause) {
      setMenuError(errorMessage(cause, 'Could not save the library.'));
    }
  }

  function changeLibraryOrder(direction: -1 | 1) {
    if (!managed) return;
    try {
      moveLibrary(managed.id, direction);
      setGroups(libraryGroups());
      setMenuError(undefined);
    } catch (cause) {
      setMenuError(errorMessage(cause, 'Could not move the library.'));
    }
  }

  function removeLibrary() {
    if (!canChangeManagedLibrary) return;
    try {
      deleteLibrary(managed.id);
      setGroups(libraryGroups());
      setMemberships(libraryMemberships());
      if (selectedGroup === managed.id) selectLibrary();
      setMenu(undefined);
    } catch (cause) {
      setMenuError(errorMessage(cause, 'Could not delete the library.'));
    }
  }

  const group = groups.find(({ id }) => id === selectedGroup);
  const customGroups = groups.filter(({ id }) => id !== allBooksLibraryId);
  const memberIds = new Set(memberships.filter(({ libraryId }) => libraryId === group?.id).map(({ bookId }) => bookId));
  const search = query.trim().toLocaleLowerCase();
  function withMetadata(book: Book): Book {
    const info = metadata[book.id];
    return { ...book, title: info?.title || book.title, author: info?.author || book.author,
      cover: info?.cover, summary: info?.summary };
  }

  const displayedBooks = books.filter(({ id }) => !group || memberIds.has(id)).map(withMetadata)
    .filter((book) => !search || [book.title, book.author, book.filename].some(
    (value) => value?.toLocaleLowerCase().includes(search),
  )).sort((left, right) => {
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
      <ScrollView style={styles.bookList} contentContainerStyle={styles.library} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.heading}>{group?.name ?? 'Your library'}</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={addBooks} disabled={importing} style={styles.importButton}>
            <Text style={styles.importLabel}>{importing ? 'Importing…' : '+  Import books'}</Text>
          </Pressable>
          <View style={styles.listTools}>
            <Pressable accessibilityRole="button" accessibilityLabel={searchOpen ? 'Close search' : 'Search books'}
              accessibilityState={{ expanded: searchOpen }} style={[styles.sortButton, styles.searchButton]}
              onPress={() => {
                if (searchOpen) setQuery('');
                setSearchOpen(!searchOpen);
              }}>
              <View style={styles.searchLens}><View style={styles.searchHandle} /></View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Sort books" onPress={() => openMenu('sort')} style={styles.sortButton}>
              <Text style={styles.link}>Sort</Text>
            </Pressable>
          </View>
        </View>
        {searchOpen && <TextInput accessibilityLabel="Search library" autoFocus value={query} onChangeText={setQuery}
          autoCapitalize="none" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing"
          placeholder="Search title, author, or file name" placeholderTextColor={styles.empty.color}
          style={[styles.input, styles.searchInput]} />}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {displayedBooks.length ? displayedBooks.map((book) => row(book, (editions.get(editionKey(book)) ?? 0) > 1))
          : <Text style={styles.empty}>{search ? 'No matching books.' : 'Import books here or add them from a book’s Details.'}</Text>}
      </ScrollView>
      <View style={[styles.tabBar, { paddingBottom: Math.max(6, bottom) }]}>
        <ScrollView ref={tabs} horizontal style={styles.tabs} contentContainerStyle={styles.tabStrip}
          showsHorizontalScrollIndicator={false} onContentSizeChange={() => {
            if (revealNewTab.current) {
              revealNewTab.current = false;
              tabs.current?.scrollToEnd({ animated: !reduceMotion });
            }
          }}>
          {groups.map(({ id, name: label }) => (
            <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: id === (selectedGroup ?? allBooksLibraryId) }}
              accessibilityActions={[{ name: 'manage', label: 'Manage library' }]}
              onAccessibilityAction={() => manageLibrary(id)}
              onLongPress={() => manageLibrary(id)}
              onLayout={({ nativeEvent }) => {
                if (revealSavedTab.current && id === (selectedGroup ?? allBooksLibraryId)) {
                  revealSavedTab.current = false;
                  tabs.current?.scrollTo({ x: Math.max(0, nativeEvent.layout.x - 10), animated: false });
                }
              }}
              onPress={() => selectLibrary(id === allBooksLibraryId ? undefined : id)}
              style={[styles.tab, id === (selectedGroup ?? allBooksLibraryId) && styles.selectedTab]}>
              <Text numberOfLines={1} style={[styles.link, id === (selectedGroup ?? allBooksLibraryId) && styles.selectedTabText]}>{label}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" accessibilityLabel="New library" onPress={() => openMenu('create')} style={styles.tab}>
            <Text style={styles.addTab}>+</Text>
          </Pressable>
        </ScrollView>
        <Pressable accessibilityRole="tab" onPress={onSettings} style={styles.tab}>
          <Text style={styles.link}>Settings</Text>
        </Pressable>
      </View>
      {details && <BookDetails book={withMetadata(details)} progress={positions[details.id]} groups={customGroups} memberships={memberships}
        group={group} reduceMotion={reduceMotion} close={() => setDetails(undefined)} toggle={(id, included) => {
          setBookLibrary(details.id, id, included);
          setMemberships(libraryMemberships());
        }} remove={async () => {
          if (group) setBookLibrary(details.id, group.id, false);
          else await removeBook(details);
          refresh();
          setDetails(undefined);
        }} />}
      <EdgeModal visible={menu !== undefined} transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={() => setMenu(undefined)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.menuOverlay, editingName && Platform.OS === 'android' && styles.centerMenu]}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setMenu(undefined)} />
          <View style={styles.menuCard} accessibilityViewIsModal>
            <ModalScrollView style={styles.menuScroll} contentContainerStyle={styles.menuContent}>
            <View style={styles.menuHeader}>
              <Text accessibilityRole="header" style={styles.menuTitle}>
                {menu === 'create' ? 'New library' : menu === 'rename' ? 'Rename library' : menu === 'delete' ? 'Delete library?' :
                  menu === 'manage' ? managed?.name : 'Sort books'}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setMenu(undefined)} style={styles.plainButton}>
                <Text style={styles.link}>Cancel</Text>
              </Pressable>
            </View>
            {editingName && <>
              <TextInput value={name} onChangeText={setName} accessibilityLabel="Library name" placeholder="Library name"
                placeholderTextColor={styles.empty.color} style={styles.input} maxLength={60} returnKeyType="done"
                onSubmitEditing={submitLibraryName} />
              <Pressable accessibilityRole="button" onPress={submitLibraryName} style={styles.importButton}>
                <Text style={styles.importLabel}>{menu === 'rename' ? 'Save name' : 'Create library'}</Text>
              </Pressable>
            </>}
            {menu === 'manage' && managed && <>
              {canChangeManagedLibrary && <Pressable accessibilityRole="button" style={styles.option} onPress={() => {
                setName(managed.name);
                setMenuError(undefined);
                setMenu('rename');
              }}><Text style={styles.detailValue}>Rename</Text></Pressable>}
              <Pressable accessibilityRole="button" disabled={managedIndex <= 0} onPress={() => changeLibraryOrder(-1)}
                style={[styles.option, managedIndex <= 0 && styles.disabled]}>
                <Text style={styles.detailValue}>Move left</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={managedIndex === groups.length - 1} onPress={() => changeLibraryOrder(1)}
                style={[styles.option, managedIndex === groups.length - 1 && styles.disabled]}>
                <Text style={styles.detailValue}>Move right</Text>
              </Pressable>
              {canChangeManagedLibrary && <Pressable accessibilityRole="button" style={styles.option} onPress={() => {
                setMenuError(undefined);
                setMenu('delete');
              }}><Text style={styles.destructive}>Delete library</Text></Pressable>}
            </>}
            {menu === 'delete' && managed && canChangeManagedLibrary && <>
              <Text style={styles.detailValue}>Delete “{managed.name}”? Books will remain in All books.</Text>
              <Pressable accessibilityRole="button" style={styles.option} onPress={removeLibrary}>
                <Text style={styles.destructive}>Delete library</Text>
              </Pressable>
            </>}
            {menuError && <Text accessibilityRole="alert" style={styles.error}>{menuError}</Text>}
            {menu === 'sort' && sortOptions.map((option) => (
              <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: option.id === sort }}
                accessibilityLabel={option.label} style={styles.option} onPress={() => {
                  saveSetting(librarySortKey(selectedGroup), option.id);
                  setSort(option.id);
                  setMenu(undefined);
                }}>
                <Text style={styles.detailValue}>{option.label}</Text>
                {option.id === sort && <Text importantForAccessibility="no" style={styles.link}>✓</Text>}
              </Pressable>
            ))}
            </ModalScrollView>
          </View>
        </KeyboardAvoidingView>
      </EdgeModal>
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
  listTools: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sortButton: { minHeight: 44, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 12, justifyContent: 'center' },
  searchButton: { width: 44, paddingHorizontal: 0, alignItems: 'center' },
  searchLens: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.green, marginRight: 3, marginBottom: 3 },
  searchHandle: { position: 'absolute', width: 7, height: 2, bottom: -3, right: -5, borderRadius: 1,
    backgroundColor: colors.green, transform: [{ rotate: '45deg' }] },
  searchInput: { marginBottom: 16 },
  empty: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  error: { color: colors.error, marginTop: 12 },
  book: { flexDirection: 'row', alignItems: 'center', minHeight: 74, borderTopWidth: 1, borderColor: colors.border },
  bookMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  cover: { width: 51, height: 71, borderRadius: 5, backgroundColor: '#dce4d3' },
  largeCover: { width: 94, height: 132, borderRadius: 8 },
  bookText: { flex: 1, gap: 3 },
  bookTitle: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  secondary: { color: colors.muted, fontSize: 13 },
  detailsButton: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
  plainButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { color: colors.green, fontSize: 14, fontWeight: '700' },
  detail: { gap: 5, paddingVertical: 15, borderTopWidth: 1, borderColor: colors.border },
  detailLabel: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  detailValue: { color: colors.ink, fontSize: 16 },
  detailsHeader: { width: '100%', maxWidth: 680, alignSelf: 'center', flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingHorizontal: 24, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  detailsHero: { flexDirection: 'row', alignItems: 'center', gap: 18, marginBottom: 24 },
  detailsCopy: { flex: 1, gap: 8 },
  detailTitle: { color: colors.ink, fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }), fontSize: 29 },
  summary: { color: colors.ink, fontSize: 16, lineHeight: 23, marginVertical: 3 },
  removeBook: { marginTop: 12 },
  tabBar: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12,
    paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.readerFooter },
  tabs: { flex: 1, flexGrow: 1 },
  tabStrip: { gap: 4, alignItems: 'center' },
  tab: { minWidth: 44, minHeight: 44, maxWidth: 150, paddingHorizontal: 11, justifyContent: 'center',
    alignItems: 'center', borderRadius: 12 },
  selectedTab: { backgroundColor: colors.green },
  selectedTabText: { color: colors.selectedText },
  addTab: { color: colors.green, fontSize: 23, lineHeight: 26 },
  menuOverlay: { flex: 1, backgroundColor: '#0007', justifyContent: 'flex-end' },
  centerMenu: { justifyContent: 'center', paddingHorizontal: 16 },
  menuCard: { width: '100%', maxWidth: 520, maxHeight: '88%', alignSelf: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    backgroundColor: colors.paper, overflow: 'hidden' },
  menuScroll: { flexGrow: 0 },
  menuContent: { padding: 22, gap: 10 },
  menuHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  menuTitle: { color: colors.ink, fontSize: 23, fontWeight: '700', flexShrink: 1 },
  disabled: { opacity: 0.4 },
  destructive: { color: colors.error, fontSize: 16, fontWeight: '600' },
  input: { color: colors.ink, fontSize: 16, minHeight: 48, paddingHorizontal: 12, borderWidth: 1,
    borderColor: colors.border, borderRadius: 12, marginBottom: 6 },
  option: { minHeight: 44, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.readerFooter,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const useStyles = () => usePalette().night ? nightStyles : dayStyles;
