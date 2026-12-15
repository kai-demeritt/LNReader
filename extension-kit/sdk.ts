// This file is copied into each extension repository. It has no app dependencies.
type Result<T> = T | Promise<T>;
export type Listing = { path: string; name: string; cover?: string };
export type Chapter = { path: string; name: string; page?: string };
export type Details = Partial<Listing> & { author?: string; summary?: string } & (
  | { chapters: Chapter[]; totalPages?: number }
  | { totalPages: number; chapters?: Chapter[] }
);
type Choice = { label: string; value: string };
export type Filter = { label: string } & (
  | { type: 'Text'; value: string }
  | { type: 'Switch'; value: boolean }
  | { type: 'Picker'; value: string; options: Choice[] }
  | { type: 'Checkbox'; value: string[]; options: Choice[] }
  | { type: 'XCheckbox'; value: { include: string[]; exclude: string[] }; options: Choice[] }
);
type Filters = Record<string, { type: Filter['type']; value: Filter['value'] }>;
type Switch = { label: string; value: boolean; type: 'Switch' };

export interface Plugin {
  popularNovels(page: number, options: { filters?: Filters }): Result<Listing[]>;
  searchNovels(query: string, page: number): Result<Listing[]>;
  parseNovel(path: string): Result<Details>;
  parseChapter(path: string): Result<string>;
  parsePage?(path: string, page: string): Result<{ chapters: Chapter[] }>;
  filters?: Record<string, Filter>;
  pluginSettings?: Record<string, Switch>;
}

export interface Source {
  list(request: { query: string; page: number; filters: Filters }): Result<Listing[]>;
  details(path: string): Result<Details>;
  chapter(path: string): Result<string>;
  page?(path: string, page: number): Result<Chapter[]>;
  filters?: Record<string, Filter>;
  settings?: Record<string, Switch>;
}

// Adapt three source methods to the CommonJS interface understood by the Community worker.
export function defineSource(source: Source): Plugin {
  return {
    popularNovels: (page, options) => source.list({ query: '', page, filters: options?.filters ?? {} }),
    searchNovels: (query, page) => source.list({ query, page, filters: {} }),
    parseNovel: path => source.details(path),
    parseChapter: path => source.chapter(path),
    parsePage: source.page && (async (path, page) => ({ chapters: await source.page!(path, Number(page)) })),
    filters: source.filters,
    pluginSettings: source.settings,
  };
}

// Relative URLs resolve against the site declared in the source's manifest.
export async function fetchText(path: string): Promise<string> {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Source returned HTTP ' + response.status);
  return response.text();
}

export async function fetchJSON(path: string): Promise<unknown> {
  return JSON.parse(await fetchText(path));
}

declare const require: (id: '@libs/storage') => { storage: { get(key: string): unknown } };

export function preference(key: string, fallback: boolean): boolean {
  const value = require('@libs/storage').storage.get(key);
  return typeof value === 'boolean' ? value : fallback;
}
