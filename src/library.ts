import { Asset } from 'expo-asset';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { fromByteArray } from 'base64-js';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';

import { maxEpubBytes, openEpub } from './epub';
import { isLegacyKavitaSeries } from './kavita';
import { type BookMetadata, type Progress, hiddenSampleIds, metadataFor, removeBookData, savedNovels, saveMetadata } from './reader-state';

import { type Novel } from './sources';

export type Format = 'epub' | 'pdf';

export type Book = {
  id: string;
  title: string;
  author?: string;
  cover?: string;
  summary?: string;
  filename: string;
  format: Format;
  imported?: boolean;
  addedAt?: number;
} & ({ file: () => Promise<File>; online?: never } | { online: Novel; file?: never });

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

const samples = [
  sample('epub', 'alice-text.epub', require('../assets/samples/alice-text.epub')),
  sample('pdf', 'alice-pages.pdf', require('../assets/samples/alice-pages.pdf')),
];

function formatOf(name: string): Format | undefined {
  const extension = /\.(epub|pdf)$/i.exec(name)?.[1].toLowerCase();
  if (extension === 'epub' || extension === 'pdf') return extension;
}

function localBooks(): Book[] {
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
      imported: true,
      addedAt: entry.creationTime ?? entry.modificationTime ?? 0,
      file: async () => entry,
    }];
  }).sort((left, right) => left.title.localeCompare(right.title));
}

export function onlineBook(novel: Novel, addedAt?: number): Book {
  return {
    id: novel.id, title: novel.title, author: novel.author, cover: novel.cover, summary: novel.summary,
    filename: novel.title, format: 'epub', addedAt, online: novel,
  };
}

export function allBooks() {
  const hiddenSamples = hiddenSampleIds();
  return [...localBooks(), ...savedNovels().map(({ novel, addedAt }) => onlineBook(novel, addedAt)), ...samples.filter(({ id }) => !hiddenSamples.has(id))];
}

export async function removeBook(book: Book) {
  const file = book.imported && book.file ? await book.file() : undefined;
  removeBookData(book.id, file ? () => { if (file.exists) file.delete(); } : undefined);
}

export async function readMetadata(book: Book): Promise<BookMetadata> {
  if (book.online) return { title: book.title, author: book.author, cover: book.cover, summary: book.summary };
  const file = await book.file();
  const size = file.size ?? 0;
  const modified = file.modificationTime ?? 0;
  const cached = metadataFor(book.id, size, modified);
  if (cached) return { title: cached.title ?? undefined, author: cached.author ?? undefined,
    cover: cached.cover ?? undefined, summary: cached.summary ?? undefined };

  let metadata: BookMetadata = {};
  if (size <= maxEpubBytes) {
    try {
      const bytes = await file.bytes();
      if (book.format === 'epub') {
        const { title, author, cover, summary } = openEpub(bytes);
        metadata = { title, author, cover, summary };
      } else {
        const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
        const thumbnail = pdf.getPages()[0]?.node.lookup(PDFName.of('Thumb'));
        const jpeg = thumbnail instanceof PDFRawStream &&
          thumbnail.dict.lookup(PDFName.of('Filter')) === PDFName.of('DCTDecode') &&
          thumbnail.getContentsSize() <= 2 * 1024 * 1024;
        metadata = {
          title: pdf.getTitle()?.trim(), author: pdf.getAuthor()?.trim(),
          summary: pdf.getSubject()?.trim() || undefined,
          cover: jpeg ? `data:image/jpeg;base64,${fromByteArray(thumbnail.getContents())}` : undefined,
        };
      }
    } catch {
      // Some readable files have missing, encrypted or malformed metadata.
    }
  }
  // Bundled examples have curated credits. Imported editions use the file's metadata.
  if (!book.imported) metadata = { ...metadata, title: book.title, author: book.author };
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
  if (result.canceled) return { imported: [], failed: 0 };

  shelf.create({ idempotent: true, intermediates: true });
  const imported: string[] = [];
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
      imported.push(`import:${destination.name}`);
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

export function readingPosition(book: Book, progress: Progress | undefined) {
  if (!progress) return 'Unread';
  const unit = book.format === 'pdf' ? 'Page' : isLegacyKavitaSeries(book.online) ? 'Book' : 'Chapter';
  return `${unit} ${progress.position} of ${progress.total}`;
}
