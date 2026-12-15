import { useEffect, useState } from 'react';
import { Image, StyleSheet } from 'react-native';

import { loadCover } from './plugin-runtime';
import { usePalette } from './palette';

const placeholder = require('../assets/placeholder-cover.png');

export function BookCover({ cover, large, fullscreen }: { cover?: string; large?: boolean; fullscreen?: boolean }) {
  const [failed, setFailed] = useState(false);
  const { raised } = usePalette();
  const [image, setImage] = useState<{ reference: string; uri: string }>();
  const remote = cover?.startsWith('extension-cover:');
  useEffect(() => {
    setFailed(false);
    setImage(undefined);
    if (!remote || !cover) return;
    const controller = new AbortController();
    void loadCover(cover, controller.signal).then(uri => {
      if (uri && !controller.signal.aborted) setImage({ reference: cover, uri });
    }).catch(() => {});
    return () => controller.abort();
  }, [cover, remote]);
  const uri = remote ? image?.reference === cover ? image?.uri : undefined : cover;

  return <Image accessible={false} source={uri && !failed ? { uri } : placeholder}
    onError={() => setFailed(true)} resizeMode={fullscreen ? 'contain' : 'cover'}
    style={large ? [styles.largeCover, { backgroundColor: raised }] : styles.cover} />;
}

const styles = StyleSheet.create({
  cover: { width: '100%', height: '100%' },
  largeCover: { width: 106, height: 159, borderRadius: 7 },
});
