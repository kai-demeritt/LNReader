import { StyleSheet, View } from 'react-native';

export type IconName = 'search' | 'sort' | 'filter' | 'add' | 'more' | 'library' | 'back' | 'history' | 'browse' | 'download' | 'check';

export function Icon({ name, color }: { name: IconName; color: string }) {
  const fill = { backgroundColor: color };
  const stroke = { borderColor: color };
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.icon}>
      {name === 'search' && <>
        <View style={[styles.lens, stroke]} />
        <View style={[styles.handle, fill]} />
      </>}
      {name === 'sort' && <View style={styles.sort}>
        {[18, 12, 6].map((width) => <View key={width} style={[styles.line, fill, { width }]} />)}
      </View>}
      {name === 'filter' && <View style={styles.filter}>
        <View style={[styles.filterTop, stroke]} />
        <View style={[styles.filterStem, fill]} />
      </View>}
      {name === 'add' && <>
        <View style={[styles.line, styles.plus, fill]} />
        <View style={[styles.line, styles.plus, fill, styles.vertical]} />
      </>}
      {name === 'more' && <View style={styles.dots}>
        {[0, 1, 2].map((dot) => <View key={dot} style={[styles.dot, fill]} />)}
      </View>}
      {name === 'library' && <>
        <View style={[styles.bookStack, stroke]} />
        <View style={[styles.book, stroke, fill]} />
        <View style={styles.bookmark} />
      </>}
      {name === 'history' && <>
        <View style={[styles.ring, stroke, styles.historyRing]} />
        <View style={[styles.historyArrow, stroke]} />
        <View style={[styles.clockHands, stroke]} />
      </>}
      {name === 'browse' && <View style={[styles.ring, stroke]}>
        <View style={[styles.needle, fill]} />
      </View>}
      {name === 'back' && <>
        <View style={[styles.line, styles.back, fill]} />
        <View style={[styles.arrow, stroke]} />
      </>}
      {name === 'download' && <>
        <View style={[styles.downloadStem, fill]} />
        <View style={[styles.downloadTip, stroke]} />
        <View style={[styles.downloadTray, stroke]} />
      </>}
      {name === 'check' && <View style={[styles.check, stroke]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  line: { height: 2, borderRadius: 1 },
  lens: { position: 'absolute', width: 14, height: 14, borderRadius: 7, borderWidth: 2, top: 3, left: 3 },
  handle: { position: 'absolute', width: 8, height: 2, borderRadius: 1, top: 17, left: 14, transform: [{ rotate: '45deg' }] },
  sort: { alignItems: 'center', gap: 3 },
  filter: { alignItems: 'center', justifyContent: 'center', width: 20, height: 18 },
  filterTop: { width: 16, height: 8, borderTopWidth: 2, borderLeftWidth: 2, borderRightWidth: 2, borderBottomWidth: 2,
    borderBottomLeftRadius: 6, borderBottomRightRadius: 6 },
  filterStem: { width: 2, height: 7, borderRadius: 1 },
  plus: { position: 'absolute', width: 16 },
  vertical: { transform: [{ rotate: '90deg' }] },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 3, height: 3, borderRadius: 2 },
  bookStack: { position: 'absolute', width: 13, height: 18, borderLeftWidth: 2, borderBottomWidth: 2,
    borderRadius: 2, left: 4, top: 5 },
  book: { position: 'absolute', width: 12, height: 17, borderRadius: 2, left: 8, top: 2 },
  bookmark: { position: 'absolute', width: 3, height: 8, borderRadius: 1, left: 14, top: 2, backgroundColor: '#7d89aa' },
  ring: { width: 19, height: 19, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  historyRing: { borderLeftColor: 'transparent' },
  historyArrow: { position: 'absolute', top: 5, left: 2, width: 6, height: 6, borderLeftWidth: 2, borderBottomWidth: 2 },
  clockHands: { position: 'absolute', top: 7, left: 11, width: 5, height: 6, borderLeftWidth: 2, borderBottomWidth: 2 },
  needle: { width: 4, height: 10, borderTopLeftRadius: 4, borderBottomRightRadius: 4, transform: [{ rotate: '42deg' }] },
  back: { position: 'absolute', width: 17, left: 4 },
  arrow: { position: 'absolute', width: 10, height: 10, left: 4, borderLeftWidth: 2, borderBottomWidth: 2,
    transform: [{ rotate: '45deg' }] },
  downloadStem: { position: 'absolute', top: 4, width: 2, height: 10, borderRadius: 1 },
  downloadTip: { position: 'absolute', top: 8, width: 8, height: 8, borderRightWidth: 2, borderBottomWidth: 2,
    transform: [{ rotate: '45deg' }] },
  downloadTray: { position: 'absolute', bottom: 3, width: 16, height: 5, borderWidth: 2, borderTopWidth: 0, borderRadius: 2 },
  check: { width: 9, height: 15, borderRightWidth: 2, borderBottomWidth: 2,
    transform: [{ rotate: '45deg' }, { translateY: -2 }] },
});
