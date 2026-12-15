import { type ComponentRef, type Ref, useEffect, useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RemoveBookPrompt } from './RemoveBookPrompt';
import { BookCover } from './BookCover';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { hapticSelection, hapticSuccess } from './haptics';
import { type HomeSettings } from './home-settings';
import { Icon } from './Icon';
import { isLegacyKavitaSeries } from './kavita';
import { type Book, allBooks, importBooks, readMetadata, readingPosition } from './library';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { ModalHeader } from './ModalHeader';
import { useNavigationFade } from './navigation-motion';
import { actionText, control, layout } from './ui';
import {
  type BookMetadata, type LibraryGroup, type Progress, allBooksLibraryId, createLibrary, deleteLibrary, downloadStorage,
  lastOpenedBooks, libraryGroups, libraryMemberships, librarySortKey, moveLibrary, progressFor, renameLibrary, saveProgress,
  saveSetting, setBookLibrary, setChaptersRead, setting,
} from './reader-state';

import { day, ePaper, night, usePalette } from './palette';

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function BookTile({ book, width, progress, showProgress, showFilename, onDetails, onLongPress }: {
  book: Book; width: number; progress?: Progress; showProgress: boolean; showFilename: boolean;
  onDetails: () => void; onLongPress: () => void;
}) {
  const styles = useStyles();
  const format = isLegacyKavitaSeries(book.online) ? 'Series' : book.format.toUpperCase();
  const author = book.author?.trim();
  const hint = [author, showFilename ? book.filename : undefined].filter(Boolean).join(', ');
  const position = showProgress ? readingPosition(book, progress) : undefined;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Details for ${book.title}, ${format}`}
      accessibilityHint={hint || undefined}
      accessibilityValue={position ? { text: position } : undefined}
      onPress={onDetails} onLongPress={onLongPress} style={[styles.book, { width, height: width * 1.5 }]}>
      <BookCover key={book.cover ? 'cover' : 'placeholder'} cover={book.cover} saveFor={book.id} />
      <View style={styles.formatBadge}><Text style={styles.formatLabel}>{format}</Text></View>
      <View style={styles.tileCaption}>
        <Text numberOfLines={2} style={styles.bookTitle}>{book.title}</Text>
        <Text numberOfLines={1} style={styles.tileDetail}>{author || 'Unknown author'}</Text>
        {position && <Text numberOfLines={1} style={styles.tileDetail}>{position}</Text>}
        {showFilename && <Text numberOfLines={1} style={styles.tileDetail}>{book.filename}</Text>}
      </View>
    </Pressable>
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

const filterOptions = [
  { id: 'all', label: 'All books' },
  { id: 'unread', label: 'Unread' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'read', label: 'Read' },
  { id: 'downloaded', label: 'Downloaded' },
] as const;
type Filter = (typeof filterOptions)[number]['id'];

function filterKey(libraryId?: number) {
  return `library-filter:${libraryId ?? 'all'}`;
}

function readFilter(libraryId?: number): Filter {
  const saved = setting(filterKey(libraryId));
  return filterOptions.find((option) => option.id === saved)?.id ?? 'all';
}

export function LibraryScreen({ active, onDetails, reduceMotion, preferences, listRef }: {
  active: boolean; onDetails: (book: Book, group?: LibraryGroup) => void; reduceMotion: boolean;
  preferences: HomeSettings; listRef: Ref<ComponentRef<typeof ScrollView>>;
}) {
  const styles = useStyles();
  const { left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const colors = usePalette();
  const gridWidth = Math.min(layout.contentWidth, width - left - right) - 2 * layout.gutter;
  const automaticColumns = gridWidth >= 560 ? 4 : gridWidth >= 420 ? 3 : 2;
  const columns = preferences.columns === 'auto' ? automaticColumns : Number(preferences.columns);
  const tileWidth = Math.floor((gridWidth - gridGap * (columns - 1)) / columns);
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
  const [filter, setFilter] = useState(() => readFilter(selectedGroup));
  const [menu, setMenu] = useState<'sort' | 'filter' | 'create' | 'manage' | 'rename' | 'delete' | 'book' | 'book-libraries' | 'remove-book'>();
  const [actionBook, setActionBook] = useState<Book>();
  const [managedId, setManagedId] = useState<number>();
  const [name, setName] = useState('');
  const [menuError, setMenuError] = useState<string>();
  const [error, setError] = useState<string>();
  const [importing, setImporting] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const tabs = useRef<ComponentRef<typeof ScrollView>>(null);
  const tabLayouts = useRef(new Map<number, { x: number; width: number }>());
  const railOffset = useRef(0);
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

  function openMenu(next: 'sort' | 'filter' | 'create') {
    setName('');
    setMenuError(undefined);
    setMenu(next);
  }

  function openBookMenu(book: Book) {
    setMenuError(undefined);
    setActionBook(book);
    setMenu('book');
  }

  function markBookRead(book: Book, read: boolean) {
    const progress = positions[book.id];
    const total = book.online?.chapters.length ?? progress?.total ?? 1;
    if (book.online?.chapters.length) {
      setChaptersRead(book.id, book.online.chapters.map(({ id }) => id), read);
    }
    saveProgress(book.id, { position: read ? total : 1, total, fraction: read ? 1 : 0 });
    hapticSuccess();
    refresh();
    setMenu(undefined);
  }

  function toggleBookLibrary(book: Book, libraryId: number) {
    if (libraryId === allBooksLibraryId) {
      hapticSelection();
      setMenu('remove-book');
      return;
    }
    hapticSelection();
    const checked = memberships.some(({ libraryId: id, bookId }) => id === libraryId && bookId === book.id);
    setBookLibrary(book.id, libraryId, !checked);
    setMemberships(libraryMemberships());
  }

  function manageLibrary(id: number) {
    setManagedId(id);
    setMenuError(undefined);
    setMenu('manage');
  }

  function selectLibrary(id?: number) {
    hapticSelection();
    saveSetting('last-library', id === undefined ? '' : String(id));
    setSort(readSort(id));
    setFilter(readFilter(id));
    setSelectedGroup(id);
  }

  function revealLibraryTab(id: number, animated: boolean) {
    const item = tabLayouts.current.get(id);
    if (!item) return;
    const width = gridWidth + 2 * layout.gutter;
    const current = railOffset.current;
    const x = item.x < current ? item.x
      : item.x + item.width > current + width ? item.x + item.width - width : current;
    if (x !== current) tabs.current?.scrollTo({ x, animated });
  }

  const libraryMotion = useNavigationFade(selectedGroup ?? allBooksLibraryId, reduceMotion);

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
  const memberIds = new Set(memberships.filter(({ libraryId }) => libraryId === group?.id).map(({ bookId }) => bookId));
  const search = query.trim().toLocaleLowerCase();
  function withMetadata(book: Book): Book {
    const info = metadata[book.id];
    return { ...book, title: info?.title || book.title, author: info?.author || book.author,
      cover: info?.cover, summary: info?.summary };
  }

  function matchesFilter(book: Book) {
    if (filter === 'all') return true;
    const progress = positions[book.id];
    const isRead = !!progress && progress.total > 0 && progress.position >= progress.total && progress.fraction >= 0.99;
    const isStarted = !!progress && (progress.position > 1 || progress.fraction > 0);
    if (filter === 'read') return isRead;
    if (filter === 'in-progress') return isStarted && !isRead;
    if (filter === 'unread') return !isStarted && !isRead;
    if (filter === 'downloaded') return !book.online || downloadStorage(book.id).count > 0;
    return true;
  }

  const displayedBooks = books.filter(({ id }) => !group || memberIds.has(id)).map(withMetadata)
    .filter(matchesFilter)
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
  function toggleSearch() {
    if (searchOpen) setQuery('');
    setSearchOpen(!searchOpen);
  }

  return (
    <>
      <View style={styles.appBar}>
        {searchOpen ? <>
          <Pressable accessibilityRole="button" accessibilityLabel="Close search" onPress={toggleSearch} style={styles.iconButton}>
            <Icon name="back" color={colors.ink} />
          </Pressable>
          <TextInput accessibilityLabel="Search library" autoFocus value={query} onChangeText={setQuery}
            autoCapitalize="none" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing"
            placeholder="Search library" placeholderTextColor={colors.muted} style={styles.searchInput} />
        </> : <>
          <Text accessibilityRole="header" style={styles.heading}>Library</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Search books" onPress={toggleSearch} style={styles.iconButton}>
            <Icon name="search" color={colors.ink} />
          </Pressable>
        </>}
        <Pressable accessibilityRole="button" accessibilityLabel="Filter books" onPress={() => openMenu('filter')} style={styles.iconButton}>
          <Icon name="filter" color={filter !== 'all' ? colors.accent : colors.ink} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Sort books" onPress={() => openMenu('sort')} style={styles.iconButton}>
          <Icon name="sort" color={colors.ink} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={importing ? 'Importing books' : 'Import books'}
          accessibilityState={{ disabled: importing, busy: importing }} onPress={addBooks} disabled={importing}
          style={[styles.iconButton, importing && styles.disabled]}>
          <Icon name="add" color={colors.ink} />
        </Pressable>
      </View>
      <View style={styles.categoryBar}>
        <ScrollView ref={tabs} horizontal style={styles.tabs} contentContainerStyle={styles.tabStrip}
          showsHorizontalScrollIndicator={false} scrollEventThrottle={16}
          onScroll={({ nativeEvent }) => { railOffset.current = nativeEvent.contentOffset.x; }}
          onContentSizeChange={() => {
            if (revealNewTab.current) {
              revealNewTab.current = false;
              tabs.current?.scrollToEnd({ animated: !reduceMotion });
            }
          }}>
          {groups.map(({ id, name: label }) => {
            const selected = id === (selectedGroup ?? allBooksLibraryId);
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected }}
                accessibilityActions={[{ name: 'manage', label: 'Manage library' }]}
                onAccessibilityAction={() => manageLibrary(id)}
                onLongPress={() => manageLibrary(id)}
                onLayout={({ nativeEvent }) => {
                  tabLayouts.current.set(id, nativeEvent.layout);
                  if (revealSavedTab.current && selected) {
                    revealSavedTab.current = false;
                    revealLibraryTab(id, false);
                  }
                }}
                onPress={() => selectLibrary(id === allBooksLibraryId ? undefined : id)} style={styles.tab}>
                <Text numberOfLines={1} style={[styles.tabText, selected && styles.selectedTabText]}>{label}</Text>
                {selected && <View style={styles.tabIndicator} />}
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" accessibilityLabel="New library" onPress={() => openMenu('create')} style={styles.iconButton}>
            <Icon name="add" color={colors.muted} />
          </Pressable>
        </ScrollView>
      </View>
      <Animated.View style={[styles.bookList, libraryMotion]}>
        <ScrollView key={selectedGroup ?? allBooksLibraryId} ref={listRef} style={styles.bookList} contentContainerStyle={styles.library}
        contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} keyboardShouldPersistTaps="handled">
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {displayedBooks.length ? <View style={styles.grid}>
          {displayedBooks.map((book) => <BookTile key={book.id} book={book} width={tileWidth}
            progress={positions[book.id]} showProgress={preferences.coverProgress}
            showFilename={!book.online && (editions.get(editionKey(book)) ?? 0) > 1}
            onDetails={() => onDetails(book, group)}
            onLongPress={() => openBookMenu(book)} />)}
        </View> : <View style={styles.emptyState}>
          <Icon name="library" color={colors.muted} />
          <Text style={styles.empty}>{search ? 'No matching books.' : 'No books in this library.'}</Text>
          {!search && <Pressable accessibilityRole="button" onPress={addBooks} disabled={importing} style={styles.importButton}>
            <Text style={styles.importLabel}>{importing ? 'Importing…' : 'Import books'}</Text>
          </Pressable>}
        </View>}
        </ScrollView>
      </Animated.View>
      <EdgeModal visible={menu !== undefined} transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={() => setMenu(undefined)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.menuOverlay}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setMenu(undefined)} />
          <View style={styles.menuCard} accessibilityViewIsModal>
            <ModalHeader close={() => setMenu(undefined)} cancel sheet
              title={menu === 'create' ? 'New library' : menu === 'rename' ? 'Rename library' : menu === 'delete' ? 'Delete library?' :
                menu === 'manage' ? managed?.name ?? 'Manage library' : menu === 'filter' ? 'Filter books' :
                  menu === 'book' ? actionBook?.title ?? 'Book options' :
                    menu === 'book-libraries' ? 'Libraries' : menu === 'remove-book' ? 'Remove book?' : 'Sort books'} />
            <ModalScrollView style={styles.menuScroll} contentContainerStyle={styles.menuContent}>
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
                  hapticSelection();
                  saveSetting(librarySortKey(selectedGroup), option.id);
                  setSort(option.id);
                  setMenu(undefined);
                }}>
                <Text style={styles.detailValue}>{option.label}</Text>
                {option.id === sort && <Text importantForAccessibility="no" style={styles.link}>✓</Text>}
              </Pressable>
            ))}
            {menu === 'filter' && filterOptions.map((option) => (
              <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: option.id === filter }}
                accessibilityLabel={option.label} style={styles.option} onPress={() => {
                  hapticSelection();
                  saveSetting(filterKey(selectedGroup), option.id);
                  setFilter(option.id);
                  setMenu(undefined);
                }}>
                <Text style={styles.detailValue}>{option.label}</Text>
                {option.id === filter && <Text importantForAccessibility="no" style={styles.link}>✓</Text>}
              </Pressable>
            ))}
            {menu === 'book' && actionBook && <>
              <Pressable accessibilityRole="button" style={styles.option} onPress={() => {
                setMenu(undefined);
                onDetails(actionBook, group);
              }}><Text style={styles.detailValue}>Open details</Text></Pressable>
              <Pressable accessibilityRole="button" style={styles.option} onPress={() => markBookRead(actionBook, true)}>
                <Text style={styles.detailValue}>Mark as read</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.option} onPress={() => markBookRead(actionBook, false)}>
                <Text style={styles.detailValue}>Mark as unread</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.option} onPress={() => setMenu('book-libraries')}>
                <Text style={styles.detailValue}>Libraries</Text>
                <Text importantForAccessibility="no" style={styles.link}>›</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.option} onPress={() => setMenu('remove-book')}>
                <Text style={styles.destructive}>Remove from library</Text>
              </Pressable>
            </>}
            {menu === 'remove-book' && actionBook && <RemoveBookPrompt book={actionBook}
              cancel={() => setMenu(undefined)} onRemoved={() => { refresh(); setMenu(undefined); }} />}
            {menu === 'book-libraries' && actionBook && groups.map((entry) => {
              const isAll = entry.id === allBooksLibraryId;
              const checked = isAll
                ? true
                : memberships.some(({ libraryId, bookId }) => libraryId === entry.id && bookId === actionBook.id);
              const label = isAll ? 'All books' : entry.name;
              return (
                <Pressable key={entry.id} accessibilityRole="checkbox" accessibilityState={{ checked }}
                  accessibilityLabel={label} style={styles.option}
                  onPress={() => void toggleBookLibrary(actionBook, entry.id)}>
                  <Text style={styles.detailValue}>{label}</Text>
                  <Text importantForAccessibility="no" style={styles.link}>{checked ? '✓' : '+'}</Text>
                </Pressable>
              );
            })}
            </ModalScrollView>
          </View>
        </KeyboardAvoidingView>
      </EdgeModal>
    </>
  );
}

const gridGap = 8;

const makeStyles = (colors: typeof day) => StyleSheet.create({
  appBar: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center',
    minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  heading: { flex: 1, color: colors.ink, fontSize: 22, paddingLeft: layout.gutter },
  iconButton: { ...control },
  searchInput: { flex: 1, minHeight: layout.controlSize, color: colors.ink, fontSize: 16 },
  categoryBar: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tabs: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center' },
  tabStrip: { paddingHorizontal: layout.gutter, alignItems: 'center' },
  tab: { ...control, maxWidth: 180, minWidth: 74, paddingHorizontal: 12, borderRadius: 0 },
  tabText: { ...actionText, color: colors.muted, fontWeight: '700' },
  selectedTabText: { color: colors.accent },
  tabIndicator: { position: 'absolute', bottom: 0, left: 10, right: 10, height: 3,
    borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: colors.accent },
  bookList: { flex: 1 },
  library: { width: '100%', alignSelf: 'center', maxWidth: layout.contentWidth, padding: layout.gutter, paddingTop: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: gridGap },
  emptyState: { paddingVertical: 48, alignItems: 'center', gap: 12 },
  empty: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  error: { color: colors.error, marginVertical: 8 },
  importButton: { ...control, backgroundColor: colors.accent, paddingHorizontal: 18, paddingVertical: 8 },
  importLabel: { ...actionText, color: colors.selectedText },
  book: { borderRadius: 7, overflow: 'hidden', backgroundColor: colors.raised },
  tileCaption: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#101119db',
    paddingHorizontal: 8, paddingVertical: 7, gap: 2 },
  bookTitle: { color: '#fff', fontSize: 14, fontWeight: '600' },
  tileDetail: { color: '#e1e1ea', fontSize: 12 },
  formatBadge: { position: 'absolute', top: 7, left: 7, paddingHorizontal: 6, paddingVertical: 3,
    borderRadius: 4, backgroundColor: colors.indicator },
  formatLabel: { color: colors.onIndicator, fontSize: 11, fontWeight: '700' },
  link: { ...actionText, color: colors.accent },
  detailValue: { color: colors.ink, fontSize: 16 },
  menuOverlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  menuCard: { width: '100%', maxWidth: 520, maxHeight: '88%', alignSelf: 'center',
    borderTopLeftRadius: layout.sheetRadius, borderTopRightRadius: layout.sheetRadius,
    backgroundColor: colors.surface, overflow: 'hidden' },
  menuScroll: { flexGrow: 0 },
  menuContent: { paddingHorizontal: layout.gutter, paddingTop: 6, gap: 4 },
  menuTitle: { color: colors.ink, fontSize: 22, flexShrink: 1 },
  disabled: { opacity: 0.4 },
  destructive: { color: colors.error, fontSize: 16, fontWeight: '600' },
  input: { color: colors.ink, fontSize: 16, minHeight: 48, paddingHorizontal: 12, borderWidth: 1,
    borderColor: colors.border, borderRadius: 12, marginBottom: 6, backgroundColor: colors.surface },
  option: { ...control, paddingHorizontal: 12, borderRadius: 10,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const paperStyles = makeStyles(ePaper);
function useStyles() {
  const colors = usePalette();
  return colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
}
