import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { FeedbackPressable } from './FeedbackPressable';
import { removeBook, type Book } from './library';
import { usePalette } from './palette';
import { actionText, control } from './ui';

// Both entry points present this inside their existing library sheet.
export function RemoveBookPrompt({ book, onRemoved, cancel }: {
  book: Book; onRemoved: () => void; cancel: () => void;
}) {
  const colors = usePalette();
  const removing = useRef(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (removing.current) return;
    removing.current = true;
    setBusy(true);
    try {
      await removeBook(book);
    } catch {
      removing.current = false;
      setBusy(false);
      setError(true);
      return;
    }
    onRemoved();
  }

  return <View style={{ gap: 12 }}>
    <Text style={{ color: colors.ink, fontSize: 17, fontWeight: '600' }}>{book.title}</Text>
    <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 22 }}>
      This removes the book from all libraries and deletes its reading progress, history, settings and {book.online
        ? 'downloaded chapters on this device.' : 'imported copy. The original file stays where you imported it from.'}
    </Text>
    {error && <Text accessibilityRole="alert" style={{ color: colors.error }}>Could not remove this book. Try again.</Text>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      <FeedbackPressable accessibilityRole="button" disabled={busy} onPress={cancel}
        style={[control, { flexGrow: 1, flexBasis: 130, backgroundColor: colors.surface, paddingHorizontal: 10 }]}>
        <Text style={[actionText, { color: colors.ink }]}>Keep book</Text>
      </FeedbackPressable>
      <FeedbackPressable accessibilityRole="button" disabled={busy} onPress={confirm}
        style={[control, { flexGrow: 1, flexBasis: 130, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.error }]}>
        <Text style={[actionText, { color: colors.error }]}>{busy ? 'Removing…' : 'Remove book'}</Text>
      </FeedbackPressable>
    </View>
  </View>;
}
