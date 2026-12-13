import { Asset } from 'expo-asset';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { PDFDocument } from 'pdf-lib';

import { maxEpubBytes, openEpub } from './epub';
import { type BookMetadata, metadataFor, saveMetadata } from './reader-state';

export type Format = 'epub' | 'pdf';

export type Book = {
  id: string;
  title: string;
  author?: string;
  filename: string;
  format: Format;
  file: () => Promise<File>;
};

const shelf = new Directory(Paths.document, 'books');

function sample(format: Format, filename: string, module: number): Book {
  return {
    id: `alice-${format}`,
    title: 'Alice’s Adventures in Wonderland',
    author: 'Lewis Carroll',
    filename,
    format,
    async file() {
      const asset = await Asset.fromModule(module).downloadAsync();
      if (!asset.localUri) throw new Error('The sample could not be opened.');
      return new File(asset.localUri);
    },
  };
}

export const samples = [
  sample('epub', 'alice-text.epub', require('../assets/samples/alice-text.epub')),
  sample('pdf', 'alice-pages.pdf', require('../assets/samples/alice-pages.pdf')),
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
      id: `import:${entry.name}`,
      title: entry.name.slice(0, -format.length - 1),
      filename: entry.name,
      format,
      file: async () => entry,
    }];
  }).sort((left, right) => left.title.localeCompare(right.title));
}

export async function readMetadata(book: Book): Promise<BookMetadata> {
  if (book.author) return { title: book.title, author: book.author };
  const file = await book.file();
  const size = file.size ?? 0;
  const modified = file.modificationTime ?? 0;
  const cached = metadataFor(book.id, size, modified);
  if (cached) return { title: cached.title ?? undefined, author: cached.author ?? undefined };

  let metadata: BookMetadata = {};
  if (size <= maxEpubBytes) {
    try {
      const bytes = await file.bytes();
      if (book.format === 'epub') {
        const { title, author } = openEpub(bytes);
        metadata = { title, author };
      } else {
        const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
        metadata = { title: pdf.getTitle()?.trim(), author: pdf.getAuthor()?.trim() };
      }
    } catch {
      // Some readable files have missing, encrypted or malformed metadata.
    }
  }
  saveMetadata(book.id, size, modified, metadata);
  return metadata;
}

export async function importBooks() {
  const result = await DocumentPicker.getDocumentAsync({
    // Some file providers expose EPUBs as generic files. Validate the extension after picking.
    type: '*/*',
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled) return { imported: 0, failed: 0 };

  shelf.create({ idempotent: true, intermediates: true });
  let imported = 0;
  let failed = 0;
  for (const picked of result.assets) {
    const cached = new File(picked.uri);
    const staging = new File(shelf, '.importing');
    try {
      const format = formatOf(picked.name);
      if (!format) {
        failed++;
        continue;
      }
      const title = picked.name.slice(0, -format.length - 1).replace(/[\\/]/g, '_').trim() || 'Untitled';
      let destination = new File(shelf, `${title}.${format}`);
      for (let copy = 2; destination.exists; copy++) {
        destination = new File(shelf, `${title} (${copy}).${format}`);
      }
      if (staging.exists) staging.delete();
      await cached.copy(staging);
      await staging.move(destination);
      imported++;
    } catch {
      failed++;
    } finally {
      // move() updates the File URI. Recreate the handle to clean only the staging path.
      const leftover = new File(shelf, '.importing');
      if (leftover.exists) leftover.delete();
      if (cached.exists) cached.delete();
    }
  }
  return { imported, failed };
}
