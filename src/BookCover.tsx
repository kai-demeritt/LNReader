import { useEffect, useState } from 'react';
import { Image, StyleSheet } from 'react-native';

import { loadCover } from './plugin-runtime';
import { saveExtensionCover } from './reader-state';
import { usePalette } from './palette';

const placeholder = require('../assets/placeholder-cover.png');

export function BookCover({ cover, large, fullscreen, saveFor }: {
  cover?: string; large?: boolean; fullscreen?: boolean; saveFor?: string;
}) {
  const [failed, setFailed] = useState(false);
  const { raised } = usePalette();
  const [image, setImage] = useState<Awaited<ReturnType<typeof loadCover>>>();
  const [decoded, setDecoded] = useState<typeof image>();
  const remote = cover?.startsWith('extension-cover:');
  useEffect(() => {
    setFailed(false);
    setImage(undefined);
    setDecoded(undefined);
    if (!remote || !cover) return;
    const controller = new AbortController();
    void loadCover(cover, controller.signal).then(result => {
      if (result && !controller.signal.aborted) setImage(result);
    }).catch(() => {});
    return () => controller.abort();
  }, [cover, remote]);

  // The cover may finish loading before the reader adds the book to their library.
  useEffect(() => {
    if (!saveFor || !decoded || decoded.reference !== cover || decoded.cachedFor === saveFor) return;
    try {
      saveExtensionCover(saveFor, decoded.sourceId, decoded.reference, decoded.uri);
    } catch {
      // A failed cache write must not interrupt reading or hide a usable image.
    }
  }, [cover, decoded, saveFor]);
  const uri = remote ? image?.reference === cover ? image?.uri : undefined : cover;

  return <Image accessible={false} source={uri && !failed ? { uri } : placeholder}
    onLoad={remote && uri && !failed ? () => setDecoded(image) : undefined}
    onError={() => setFailed(true)} resizeMode={fullscreen ? 'contain' : 'cover'}
    style={large ? [styles.largeCover, { backgroundColor: raised }] : styles.cover} />;
}

const styles = StyleSheet.create({
  cover: { width: '100%', height: '100%' },
  largeCover: { width: 106, height: 159, borderRadius: 7 },
});
