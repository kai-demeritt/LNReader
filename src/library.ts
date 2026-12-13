import { Asset } from 'expo-asset';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';

export type Format = 'epub' | 'pdf';

export type Book = {
  id: string;
  title: string;
  format: Format;
  file: () => Promise<File>;
};

const shelf = new Directory(Paths.document, 'books');

function sample(format: Format, module: number): Book {
  return {
    id: `alice-${format}`,
    title: 'Alice’s Adventures in Wonderland',
    format,
    async file() {
      const asset = await Asset.fromModule(module).downloadAsync();
      if (!asset.localUri) throw new Error('The sample could not be opened.');
      return new File(asset.localUri);
    },
  };
}

export const samples = [
  sample('epub', require('../assets/samples/alice-text.epub')),
  sample('pdf', require('../assets/samples/alice-pages.pdf')),
];

function formatOf(name: string): Format | undefined {
  const extension = /\.(epub|pdf)$/i.exec(name)?.[1].toLowerCase();
  if (extension === 'epub' || extension === 'pdf') return extension;
}

export function localBooks(): Book[] {
  if (!shelf.exists) return [];

  return shelf.list().flatMap((entry) => {
    if (!(entry instanceof File)) return [];
    const format = formatOf(entry.name);
    if (!format) return [];
    return [{
      id: entry.uri,
      title: entry.name.slice(0, -format.length - 1),
      format,
      file: async () => entry,
    }];
  }).sort((left, right) => left.title.localeCompare(right.title));
}

export async function importBook(): Promise<boolean> {
  const result = await DocumentPicker.getDocumentAsync({
    // Some file providers expose EPUBs as generic files. Validate the extension after picking.
    type: '*/*',
    copyToCacheDirectory: true,
  });
  if (result.canceled) return false;

  const picked = result.assets[0];
  const cached = new File(picked.uri);
  const format = formatOf(picked.name);
  if (!format) {
    if (cached.exists) cached.delete();
    throw new Error('Choose an EPUB or PDF file.');
  }

  shelf.create({ idempotent: true, intermediates: true });
  const title = picked.name.slice(0, -format.length - 1).replace(/[\\/]/g, '_').trim() || 'Untitled';
  let destination = new File(shelf, `${title}.${format}`);
  for (let copy = 2; destination.exists; copy++) {
    destination = new File(shelf, `${title} (${copy}).${format}`);
  }

  const staging = new File(shelf, '.importing');
  try {
    if (staging.exists) staging.delete();
    await cached.copy(staging);
    await staging.move(destination);
  } finally {
    // A successful move updates the File URI, so only remove a file still at the staging path.
    const leftover = new File(shelf, '.importing');
    if (leftover.exists) leftover.delete();
    if (cached.exists) cached.delete();
  }
  return true;
}
