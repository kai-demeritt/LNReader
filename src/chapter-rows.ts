import type { Chapter } from './sources';

type ChapterRow = { kind: 'chapter'; index: number; chapter: Chapter };
type VolumeRow = { kind: 'volume'; index: number; title: string; count: number; expanded: boolean };

// Preserve source order and absolute indexes for progress, long presses and downloads.
export function chapterRows(chapters: Chapter[], collapsed: ReadonlySet<number>) {
  const rows: (ChapterRow | VolumeRow)[] = [];
  const grouped = chapters.some(chapter => chapter.volume);
  let section: VolumeRow | undefined;
  chapters.forEach((chapter, index) => {
    if (grouped && (!section || chapter.volume !== chapters[index - 1].volume)) {
      section = { kind: 'volume', index, title: chapter.volume || 'Other chapters',
        count: 0, expanded: !collapsed.has(index) };
      rows.push(section);
    }
    if (section) section.count++;
    if (!section || section.expanded) rows.push({ kind: 'chapter', index, chapter });
  });
  return rows;
}
