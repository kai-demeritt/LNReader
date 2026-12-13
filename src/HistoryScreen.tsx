import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { BookCover } from './BookCover';
import { FeedbackPressable as Pressable } from './FeedbackPressable';
import { allBooks, onlineBook, readingPosition, type Book } from './library';
import { usePalette } from './palette';
import { clearReadingHistory, progressFor, readingHistory } from './reader-state';
import { openRoyalRoad } from './royal-road';
import { control, layout } from './ui';

function historyRows() {
  const books = new Map(allBooks().map((book) => [book.id, book]));
  return readingHistory().flatMap(({ id, openedAt, novel }) => {
    const book = books.get(id) ?? (novel ? onlineBook(novel) : undefined);
    return book ? [{ book, openedAt, progress: progressFor(id) }] : [];
  });
}

function dateLabel(time: number) {
  const today = new Date();
  const date = new Date(time);
  if (today.toDateString() === date.toDateString()) return 'Today';
  today.setDate(today.getDate() - 1);
  if (today.toDateString() === date.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

export function HistoryScreen({ active, onDetails, onResume }: {
  active: boolean; onDetails: (book: Book) => void; onResume: (book: Book) => void;
}) {
  const colors = usePalette();
  const [rows, setRows] = useState(historyRows);
  const [search, setSearch] = useState('');
  const keyword = search.trim().toLowerCase();
  const visible = rows.filter(({ book }) => `${book.title} ${book.author ?? ''}`.toLowerCase().includes(keyword));

  useEffect(() => {
    if (active) setRows(historyRows());
  }, [active]);

  function remove(book?: Book) {
    Alert.alert(book ? 'Remove from history?' : 'Clear reading history?',
      'Your library and reading progress will stay saved.', [
        { text: 'Cancel', style: 'cancel' },
        { text: book ? 'Remove' : 'Clear history', style: 'destructive', onPress: () => {
          clearReadingHistory(book?.id);
          setRows(historyRows());
        } },
      ]);
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>History</Text>
        {!!rows.length && <Pressable accessibilityRole="button" onPress={() => remove()} style={control}>
          <Text style={{ color: colors.accent }}>Clear history</Text>
        </Pressable>}
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!!rows.length && <TextInput value={search} onChangeText={setSearch} accessibilityLabel="Search history"
          placeholder="Search history" placeholderTextColor={colors.muted}
          style={[styles.search, { color: colors.ink, backgroundColor: colors.surface }]} />}
        {!visible.length && <Text style={{ color: colors.muted }}>{keyword ? 'No matching books.' : 'No recent activity.'}</Text>}
        {visible.map(({ book, openedAt, progress }, index) => {
          const heading = dateLabel(openedAt);
          return <View key={book.id}>
            {(index === 0 || dateLabel(visible[index - 1].openedAt) !== heading) && <Text accessibilityRole="header"
              style={[styles.heading, { color: colors.muted }]}>{heading}</Text>}
            <View style={[styles.row, { borderColor: colors.border }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Details for ${book.title}`}
                onPress={() => onDetails(book)} onLongPress={() => remove(book)}
                accessibilityActions={[{ name: 'remove', label: 'Remove from history' }]} onAccessibilityAction={() => remove(book)}
                style={styles.details}>
                <View style={styles.cover}><BookCover cover={book.cover} /></View>
                <View style={styles.copy}>
                  <Text numberOfLines={2} style={[styles.name, { color: colors.ink }]}>{book.title}</Text>
                  <Text numberOfLines={2} style={{ color: colors.muted }}>{readingPosition(book, progress)} · {
                    new Date(openedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</Text>
                </View>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Resume ${book.title}`} onPress={() => {
                if (book.online?.royalRoad) {
                  void openRoyalRoad(book.online, (progress?.position ?? 1) - 1).then(() => setRows(historyRows()))
                    .catch(() => Alert.alert('Could not open this chapter.'));
                } else onResume(book);
              }}
                style={[styles.resume, { backgroundColor: colors.surface }]}>
                <Text style={{ color: colors.accent }}>Resume</Text>
              </Pressable>
            </View>
          </View>;
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56,
    paddingHorizontal: layout.gutter, width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center' },
  title: { fontSize: 22 },
  content: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', padding: layout.gutter, gap: 10 },
  search: { ...control, paddingHorizontal: 14, fontSize: 16 },
  heading: { paddingTop: 12, paddingBottom: 4, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 78 },
  details: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  cover: { width: 42, height: 58 },
  copy: { flex: 1, gap: 4 },
  name: { fontSize: 16, fontWeight: '600' },
  resume: { ...control, paddingHorizontal: 12 },
});
