import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatBytes } from './downloads';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { Icon } from './Icon';
import { type Book, allBooks, importBooks, readMetadata, removeBook } from './library';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { ModalHeader } from './ModalHeader';
import { actionText, control, layout } from './ui';
import { type Novel } from './sources';
import {
  type BookMetadata, type LibraryGroup, type Progress, allBooksLibraryId, createLibrary, deleteLibrary, downloadedChapterIds, downloadStorage, lastOpenedBooks, libraryGroups,
  libraryMemberships, librarySortKey, moveLibrary, progressFor, renameLibrary, saveSetting, setBookLibrary, setting,
} from './reader-state';

import { day, night, usePalette } from './palette';

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function readingPosition(book: Book, progress: Progress | undefined) {
  if (!progress) return 'Unread';
  return `${book.format === 'pdf' ? 'Page' : 'Chapter'} ${progress.position} of ${progress.total}`;
}

function BookTile({ book, width, progress, showFilename, onOpen, onDetails }: {
  book: Book; width: number; progress?: Progress; showFilename: boolean; onOpen: () => void; onDetails: () => void;
}) {
  const styles = useStyles();
  const { onIndicator } = usePalette();
  const format = book.format.toUpperCase();
  return (
    <View style={{ width }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${book.title}, ${format}`}
        accessibilityHint={showFilename ? book.filename : undefined} accessibilityValue={{ text: readingPosition(book, progress) }}
        onLongPress={onDetails} onPress={onOpen} style={[styles.book, { height: width * 1.5 }]}>
        <BookCover key={book.cover ? 'cover' : 'placeholder'} cover={book.cover} />
        <View style={styles.formatBadge}><Text style={styles.formatLabel}>{format}</Text></View>
        <View style={styles.tileCaption}>
          <Text numberOfLines={2} style={styles.bookTitle}>{book.title}</Text>
          {progress && <Text numberOfLines={1} style={styles.tileDetail}>{readingPosition(book, progress)}</Text>}
          {showFilename && <Text numberOfLines={1} style={styles.tileDetail}>{book.filename}</Text>}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Details for ${book.title}, ${format}`}
        accessibilityHint={showFilename ? book.filename : undefined} onPress={onDetails} style={styles.detailsButton}>
        <View style={styles.tileMenu}><Icon name="more" color={onIndicator} /></View>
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
    style={large ? styles.largeCover : styles.cover}
  />;
}

function BookDetails({ book, progress, groups, memberships, group, toggle, remove, close, reduceMotion, onChapters }: {
  book: Book; progress?: Progress; groups: LibraryGroup[]; memberships: ReturnType<typeof libraryMemberships>;
  group?: LibraryGroup; toggle: (id: number, included: boolean) => void;
  remove: () => Promise<void>; close: () => void; reduceMotion: boolean; onChapters: (novel: Novel) => void;
}) {
  const styles = useStyles();
  const { top } = useSafeAreaInsets();
  const [error, setError] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [fileBytes, setFileBytes] = useState<number>();
  const offline = book.online ? downloadStorage(book.id) : undefined;

  useEffect(() => {
    if (!book.file) return;
    let mounted = true;
    void book.file().then((file) => {
      if (mounted) setFileBytes(file.size ?? undefined);
    }).catch(() => {});
    return () => { mounted = false; };
  }, [book.file]);
  const removalLabel = group ? 'Remove from library' : book.imported || book.online ? 'Delete book' : 'Remove sample';

  function goBack() {
    if (removing) return;
    if (confirm) setConfirm(false);
    else close();
  }

  return (
    <EdgeModal onRequestClose={goBack} animationType={reduceMotion ? 'none' : 'slide'}>
      <View style={[styles.screen, { paddingTop: top }]}>
        <ModalHeader title="Book details" close={goBack} cancel={confirm} disabled={removing} />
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
              : book.imported || book.online ? 'This deletes the copy stored in LNReader and its reading progress.'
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
          {book.online && <Pressable accessibilityRole="button" style={styles.option} onPress={() => {
            if (book.online) onChapters(book.online);
          }}><Text style={styles.link}>Manage chapters</Text></Pressable>}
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
            ['Reading progress', readingPosition(book, progress)],
            ['Offline storage', offline
              ? `${formatBytes(offline.bytes)} · ${offline.count} ${offline.count === 1 ? 'chapter' : 'chapters'}`
              : fileBytes === undefined ? 'Unavailable' : formatBytes(fileBytes)],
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

export function LibraryScreen({ active, onOpen, onSettings, onBrowse, reduceMotion }: {
  active: boolean; onOpen: (book: Book) => void; onSettings: () => void; onBrowse: (novel?: Novel) => void; reduceMotion: boolean;
}) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const colors = usePalette();
  const gridWidth = Math.min(layout.contentWidth, width - left - right) - 2 * layout.gutter;
  const columns = gridWidth >= 560 ? 4 : gridWidth >= 420 ? 3 : 2;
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
  const [menu, setMenu] = useState<'sort' | 'create' | 'manage' | 'rename' | 'delete'>();
  const [managedId, setManagedId] = useState<number>();
  const [name, setName] = useState('');
  const [menuError, setMenuError] = useState<string>();
  const [details, setDetails] = useState<Book>();
  const [error, setError] = useState<string>();
  const [importing, setImporting] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const bookList = useRef<ComponentRef<typeof ScrollView>>(null);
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
  function openBook(book: Book) {
    if (book.online && !downloadedChapterIds(book.id).size) onBrowse(book.online);
    else onOpen(book);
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
          showsHorizontalScrollIndicator={false} onContentSizeChange={() => {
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
                  if (revealSavedTab.current && selected) {
                    revealSavedTab.current = false;
                    tabs.current?.scrollTo({ x: Math.max(0, nativeEvent.layout.x - 10), animated: false });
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
      <ScrollView ref={bookList} style={styles.bookList} contentContainerStyle={styles.library}
        contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} keyboardShouldPersistTaps="handled">
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {displayedBooks.length ? <View style={styles.grid}>
          {displayedBooks.map((book) => <BookTile key={book.id} book={book} width={tileWidth}
            progress={positions[book.id]} showFilename={(editions.get(editionKey(book)) ?? 0) > 1}
            onOpen={() => openBook(book)} onDetails={() => setDetails(book)} />)}
        </View> : <View style={styles.emptyState}>
          <Icon name="library" color={colors.muted} />
          <Text style={styles.empty}>{search ? 'No matching books.' : 'No books in this library.'}</Text>
          {!search && <Pressable accessibilityRole="button" onPress={addBooks} disabled={importing} style={styles.importButton}>
            <Text style={styles.importLabel}>{importing ? 'Importing…' : 'Import books'}</Text>
          </Pressable>}
        </View>}
      </ScrollView>
      <View style={[styles.navigation, { paddingBottom: Math.max(6, bottom) }]}>
        <Pressable accessibilityRole="tab" accessibilityState={{ selected: true }} style={styles.destination}
          onPress={() => bookList.current?.scrollTo({ y: 0, animated: !reduceMotion })}>
          <View style={[styles.navIcon, styles.navSelected]}><Icon name="library" color={colors.onIndicator} /></View>
          <Text style={styles.navLabel}>Library</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => onBrowse()} style={styles.destination}>
          <Text style={styles.navLabel}>Browse</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onSettings} style={styles.destination}>
          <View style={styles.navIcon}><Icon name="more" color={colors.muted} /></View>
          <Text style={styles.navLabel}>Settings</Text>
        </Pressable>
      </View>
      {details && <BookDetails book={withMetadata(details)} progress={positions[details.id]} groups={customGroups} memberships={memberships}
        group={group} reduceMotion={reduceMotion} close={() => setDetails(undefined)}
        onChapters={(novel) => { setDetails(undefined); onBrowse(novel); }} toggle={(id, included) => {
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
          style={styles.menuOverlay}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setMenu(undefined)} />
          <View style={styles.menuCard} accessibilityViewIsModal>
            <ModalHeader close={() => setMenu(undefined)} cancel sheet
              title={menu === 'create' ? 'New library' : menu === 'rename' ? 'Rename library' : menu === 'delete' ? 'Delete library?' :
                menu === 'manage' ? managed?.name ?? 'Manage library' : 'Sort books'} />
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

const gridGap = 8;

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  appBar: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center',
    minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  heading: { flex: 1, color: colors.ink, fontSize: 22, paddingLeft: layout.gutter },
  iconButton: { ...control },
  searchInput: { flex: 1, minHeight: layout.controlSize, color: colors.ink, fontSize: 16 },
  categoryBar: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tabs: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center' },
  tabStrip: { paddingHorizontal: layout.gutter, alignItems: 'center' },
  tab: { ...control, maxWidth: 180, minWidth: 74, paddingHorizontal: 12, borderRadius: 0 },
  tabText: { ...actionText, color: colors.muted },
  selectedTabText: { color: colors.accent, fontWeight: '700' },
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
  cover: { width: '100%', height: '100%' },
  largeCover: { width: 106, height: 159, borderRadius: 7, backgroundColor: colors.raised },
  tileCaption: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#101119db',
    paddingHorizontal: 8, paddingVertical: 7, gap: 2 },
  bookTitle: { color: '#fff', fontSize: 14, fontWeight: '600' },
  tileDetail: { color: '#e1e1ea', fontSize: 12 },
  formatBadge: { position: 'absolute', top: 7, left: 7, paddingHorizontal: 6, paddingVertical: 3,
    borderRadius: 4, backgroundColor: colors.indicator },
  formatLabel: { color: colors.onIndicator, fontSize: 11, fontWeight: '700' },
  secondary: { color: colors.muted, fontSize: 14 },
  detailsButton: { ...control, position: 'absolute', right: 0, top: 0 },
  tileMenu: { alignItems: 'center', justifyContent: 'center', width: 30, height: 28,
    borderRadius: 14, backgroundColor: colors.indicator },
  plainButton: { ...control, alignSelf: 'flex-start', alignItems: 'flex-start' },
  link: { ...actionText, color: colors.accent },
  detail: { gap: 6, paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  detailLabel: { ...actionText, color: colors.accent },
  detailValue: { color: colors.ink, fontSize: 16 },
  detailsHero: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 20 },
  detailsCopy: { flex: 1, gap: 8 },
  detailTitle: { color: colors.ink, fontSize: 26, fontWeight: '600' },
  summary: { color: colors.ink, fontSize: 16, lineHeight: 23, marginVertical: 3 },
  removeBook: { marginTop: 12 },
  navigation: { flexDirection: 'row', justifyContent: 'center', paddingTop: 8,
    backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  destination: { flex: 1, maxWidth: 144, alignItems: 'center', minHeight: 54, paddingHorizontal: 8, gap: 3 },
  navIcon: { width: 64, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  navSelected: { backgroundColor: colors.indicator },
  navLabel: { ...actionText, color: colors.ink, fontSize: 12 },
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
const useStyles = () => usePalette().night ? nightStyles : dayStyles;
