import { useEffect, useState } from 'react';
import { Image, StyleSheet } from 'react-native';

import { usePalette } from './palette';

const placeholder = require('../assets/placeholder-cover.png');

export function BookCover({ cover, large, fullscreen }: { cover?: string; large?: boolean; fullscreen?: boolean }) {
  const [failed, setFailed] = useState(false);
  const { raised } = usePalette();
  useEffect(() => setFailed(false), [cover]);

  return <Image accessible={false} source={cover && !failed ? { uri: cover } : placeholder}
    onError={() => setFailed(true)} resizeMode={fullscreen ? 'contain' : 'cover'}
    style={large ? [styles.largeCover, { backgroundColor: raised }] : styles.cover} />;
}

const styles = StyleSheet.create({
  cover: { width: '100%', height: '100%' },
  largeCover: { width: 106, height: 159, borderRadius: 7 },
});
