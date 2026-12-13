import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatBytes } from './downloads';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { ModalHeader } from './ModalHeader';
import { useNavigationSwipe } from './navigation-motion';
import { usePalette } from './palette';
import { downloadedEntries, removeDownloadSelection, savedNovels } from './reader-state';
import { type Novel } from './sources';
import { control, layout } from './ui';

type Entry = ReturnType<typeof downloadedEntries>[number];
const entryKey = ({ bookId, chapterId }: Entry) => JSON.stringify([bookId, chapterId]);

export function DownloadsScreen({ reduceMotion, close, onDetails }: {
  reduceMotion: boolean; close: () => void; onDetails: (novel: Novel) => void;
}) {
  const colors = usePalette();
  const swipe = useNavigationSwipe('horizontal', close);
  const { top, left, right } = useSafeAreaInsets();
  const [entries, setEntries] = useState(downloadedEntries);
  const [expanded, setExpanded] = useState(new Set<string>());
  const [selected, setSelected] = useState(new Set<string>());
  const [error, setError] = useState<string>();
  const byBook = new Map<string, Entry[]>();
  for (const entry of entries) {
    const group = byBook.get(entry.bookId);
    if (group) group.push(entry);
    else byBook.set(entry.bookId, [entry]);
  }
  const books = savedNovels().filter(({ novel }) => byBook.has(novel.id));
  const bytes = entries.reduce((sum, entry) => sum + entry.bytes, 0);

  function select(group: Entry[]) {
    setSelected((previous) => {
      const next = new Set(previous);
      const keys = group.map(entryKey);
      const alreadyChecked = keys.every((key) => next.has(key));
      for (const key of keys) {
        if (alreadyChecked) next.delete(key);
        else next.add(key);
      }
      return next;
    });
  }

  function removeSelection() {
    const removing = entries.filter((entry) => selected.has(entryKey(entry)));
    Alert.alert(`Remove ${removing.length} ${removing.length === 1 ? 'download' : 'downloads'}?`,
      'The books and your reading progress will stay in your library.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => {
          try {
            removeDownloadSelection(removing);
            setEntries(downloadedEntries());
            setSelected(new Set());
            setError(undefined);
          } catch {
            setError('Could not remove the selected downloads.');
          }
        } },
      ]);
  }

  function selection(label: string, group: Entry[]) {
    const checked = group.filter((entry) => selected.has(entryKey(entry))).length;
    return <Pressable accessibilityRole="checkbox" accessibilityLabel={label}
      accessibilityState={{ checked: checked === 0 ? false : checked === group.length ? true : 'mixed' }}
      onPress={() => select(group)} style={styles.checkControl}>
      <View style={[styles.checkbox, { borderColor: colors.accent, backgroundColor: checked ? colors.accent : 'transparent' }]}>
        {!!checked && <Text style={{ color: colors.selectedText }}>{checked === group.length ? '✓' : '−'}</Text>}
      </View>
    </Pressable>;
  }

  return (
    <EdgeModal onRequestClose={close} animationType={reduceMotion ? 'none' : 'slide'}>
      <View {...swipe} style={[styles.screen, { backgroundColor: colors.paper, paddingTop: top, paddingLeft: left, paddingRight: right }]}>
        <ModalHeader title="Downloads" close={close} />
        <ModalScrollView contentContainerStyle={styles.content}>
          {!entries.length && <Text style={{ color: colors.muted }}>No downloaded chapters.</Text>}
          {!!entries.length && <>
            <Text style={{ color: colors.muted }}>{entries.length} {entries.length === 1 ? 'chapter' : 'chapters'} · {formatBytes(bytes)}</Text>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" style={[styles.action, { backgroundColor: colors.surface }]}
                onPress={() => select(entries)}>
                <Text style={{ color: colors.accent }}>{selected.size === entries.length ? 'Deselect all' : 'Select all'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={!selected.size} onPress={removeSelection}
                style={[styles.action, { backgroundColor: colors.surface, opacity: selected.size ? 1 : 0.45 }]}>
                <Text style={{ color: colors.error }}>Remove selected{selected.size ? ` (${selected.size})` : ''}</Text>
              </Pressable>
            </View>
          </>}
          {error && <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text>}
          {books.map(({ novel }) => {
            const group = byBook.get(novel.id)!;
            const open = expanded.has(novel.id);
            const chapters = new Map(novel.chapters.map((chapter, index) => [chapter.id, { title: chapter.title, index }]));
            const ordered = [...group].sort((a, b) => (chapters.get(a.chapterId)?.index ?? Infinity) -
              (chapters.get(b.chapterId)?.index ?? Infinity));
            return <View key={novel.id} style={[styles.group, { borderColor: colors.border }]}>
              <View style={styles.row}>
                {selection(`Select all downloads for ${novel.title}`, group)}
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.title} onPress={() => {
                  setExpanded((previous) => {
                    const next = new Set(previous);
                    if (open) next.delete(novel.id);
                    else next.add(novel.id);
                    return next;
                  });
                }}>
                  <Text style={[styles.name, { color: colors.ink }]}>{novel.title}</Text>
                  <Text style={{ color: colors.muted }}>{group.length} {group.length === 1 ? 'chapter' : 'chapters'} · {
                    formatBytes(group.reduce((sum, entry) => sum + entry.bytes, 0))}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Details for ${novel.title}`}
                  onPress={() => onDetails(novel)} style={control}><Text style={{ color: colors.accent }}>Details</Text></Pressable>
              </View>
              {open && ordered.map((entry) => {
                const title = chapters.get(entry.chapterId)?.title ?? 'Downloaded chapter';
                return <View key={entryKey(entry)} style={[styles.row, styles.chapter, { borderColor: colors.border }]}>
                  {selection(`Select ${title}`, [entry])}
                  <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
                  <Text style={{ color: colors.muted }}>{formatBytes(entry.bytes)}</Text>
                </View>;
              })}
            </View>;
          })}
        </ModalScrollView>
      </View>
    </EdgeModal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', alignSelf: 'center', maxWidth: layout.contentWidth, padding: layout.gutter, gap: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { ...control, paddingHorizontal: 14 },
  group: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  chapter: { marginLeft: 26, borderTopWidth: StyleSheet.hairlineWidth },
  title: { flex: 1, paddingVertical: 8, gap: 4 },
  name: { fontSize: 16, fontWeight: '600' },
  checkControl: { ...control, width: 44 },
  checkbox: { width: 22, height: 22, borderRadius: 4, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
