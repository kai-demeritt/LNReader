import { type Chapter } from './sources';

export function pendingChapters(chapters: Chapter[], available: ReadonlySet<string>, start: number, count: number) {
  return chapters.slice(start).filter(({ id }) => !available.has(id)).slice(0, count);
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
