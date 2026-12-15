import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { BrowseFilter, FilterSelection, FilterValue } from './browse-filters';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { ModalHeader } from './ModalHeader';
import { useModalSwipe } from './navigation-motion';
import { usePalette } from './palette';
import { actionText, control, layout } from './ui';

export function BrowseFilters({ source, filters, selection, close, apply, reduceMotion }: {
  source: string;
  filters: BrowseFilter[];
  selection?: FilterSelection;
  close: () => void;
  apply: (values: FilterSelection) => void;
  reduceMotion: boolean;
}) {
  const colors = usePalette();
  const { top, left, right, bottom } = useSafeAreaInsets();
  const [draft, setDraft] = useState<FilterSelection>(selection ?? {});
  const swipe = useModalSwipe('back', close);

  function update(filter: BrowseFilter, value: FilterValue) {
    setDraft(current => {
      const next = { ...current };
      if (JSON.stringify(value) === JSON.stringify(filter.initial)) delete next[filter.key];
      else next[filter.key] = value;
      return next;
    });
  }

  function choice(label: string, selected: boolean, press: () => void, excluded = false, key = label) {
    const active = selected || excluded;
    return <FeedbackPressable key={key} accessibilityRole="button" accessibilityState={{ selected: active }}
      accessibilityLabel={excluded ? 'Excluded ' + label : label} onPress={press}
      style={[styles.option, { backgroundColor: active ? colors.indicator : colors.surface }]}>
      <Text style={[actionText, { color: active ? colors.onIndicator : colors.ink }]}>
        {excluded ? '− ' : selected ? '✓ ' : ''}{label}
      </Text>
    </FeedbackPressable>;
  }

  function field(filter: BrowseFilter) {
    const value = draft[filter.key] ?? filter.initial;
    if (filter.type === 'Text') return <TextInput accessibilityLabel={filter.label}
      value={String(value)} onChangeText={text => update(filter, text)} maxLength={120}
      autoCorrect={false} autoCapitalize="none" style={[styles.input, { color: colors.ink, backgroundColor: colors.surface }]} />;
    if (typeof value === 'boolean') return choice(value ? 'On' : 'Off', value, () => update(filter, !value));
    return <>
      {filter.type === 'XCheckbox' && <Text style={{ color: colors.muted }}>Tap once to include, twice to exclude, again to clear.</Text>}
      <View style={styles.row}>
        {filter.options.map(({ label, value: item }) => {
          if (typeof value === 'string') return choice(label, value === item, () => update(filter, item), false, item);
          if (Array.isArray(value)) return choice(label, value.includes(item), () =>
            update(filter, value.includes(item) ? value.filter(key => key !== item) : [...value, item]), false, item);
          const included = value.include.includes(item);
          const excluded = value.exclude.includes(item);
          return choice(label, included, () => update(filter, {
            include: included || excluded ? value.include.filter(key => key !== item) : [...value.include, item],
            exclude: included ? [...value.exclude, item] : value.exclude.filter(key => key !== item),
          }), excluded, item);
        })}
      </View>
    </>;
  }

  return <EdgeModal onRequestClose={close} animationType={reduceMotion ? 'none' : 'fade'}>
    <View {...swipe} style={{ flex: 1, paddingTop: top, paddingLeft: left, paddingRight: right, backgroundColor: colors.paper }}>
      <ModalHeader title="Browse filters" close={close} />
      <ModalScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={styles.content}>
        <Text style={{ color: colors.muted }}>{source} can send your selections to its approved sites. Avoid entering private information.</Text>
        {filters.map(filter => <View key={filter.key} style={[styles.group, { borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.ink }]}>{filter.label}</Text>
          {field(filter)}
        </View>)}
      </ModalScrollView>
      <View style={[styles.row, { padding: layout.gutter, paddingBottom: bottom + 12, justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border }]}>
        <FeedbackPressable accessibilityRole="button" style={[styles.option, { backgroundColor: colors.accent }]} onPress={() => apply(draft)}>
          <Text style={[actionText, { color: colors.selectedText }]}>Apply filters</Text>
        </FeedbackPressable>
        <FeedbackPressable accessibilityRole="button" style={styles.option} onPress={() => setDraft({})}>
          <Text style={[actionText, { color: colors.accent }]}>Reset</Text>
        </FeedbackPressable>
      </View>
    </View>
  </EdgeModal>;
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', padding: layout.gutter, gap: 16 },
  group: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, gap: 10 },
  label: { fontSize: 17, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { ...control, alignSelf: 'flex-start', paddingHorizontal: 14, maxWidth: '100%' },
  input: { ...control, paddingHorizontal: 14, fontSize: 16 },
});
