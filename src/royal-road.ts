import { DOMParser } from '@xmldom/xmldom';
import { strFromU8 } from 'fflate';
import { URL } from 'react-native-url-polyfill';

import definition from '../assets/sources/royal-road.json';
import { saveSetting, setting } from './reader-state';
import { fetchPluginManifest, fetchRepository, httpsUrl, request, type Chapter, type Novel, type Repository } from './sources';

const followedKey = 'source:royal-road:followed';
const catalogKey = 'source:royal-road:catalog';
const pluginRepositoryKey = 'source:royal-road:plugin-repository';
const maxFeedBytes = 1024 * 1024;
export const royalRoadName = definition.name;

type RoyalRoadPluginRepository = { url: string; version: string };

export function royalRoadPluginRepository(): RoyalRoadPluginRepository | undefined {
  const saved = setting(pluginRepositoryKey);
  return saved ? JSON.parse(saved) as RoyalRoadPluginRepository : undefined;
}

export async function connectRoyalRoadPluginRepository(input: string): Promise<RoyalRoadPluginRepository> {
  const { url, plugins } = await fetchPluginManifest(input);
  const matches = plugins.filter(({ id }) => id === 'royalroad');
  if (matches.length !== 1) throw new Error('The plugin repository must list one Royal Road entry.');
  const { site, version } = matches[0];
  siteUrl(httpsUrl(site));
  const repository = { url, version };
  saveSetting(pluginRepositoryKey, JSON.stringify(repository));
  return repository;
}

export function disconnectRoyalRoadPluginRepository() {
  saveSetting(pluginRepositoryKey, '');
}

export function royalRoadChapterCatalog(): Repository | undefined {
  const saved = setting(catalogKey);
  return saved ? JSON.parse(saved) as Repository : undefined;
}

export function saveRoyalRoadChapterCatalog(catalog?: Repository) {
  saveSetting(catalogKey, catalog ? JSON.stringify(catalog) : '');
}

export async function fetchRoyalRoadChapterCatalog(url: string): Promise<Repository> {
  const catalog = await fetchRepository(url);
  return { ...catalog, novels: catalog.novels.map((novel) => ({ ...novel, source: royalRoadName })) };
}

export function followedRoyalRoad(): Novel[] {
  const saved = setting(followedKey);
  return saved ? JSON.parse(saved) as Novel[] : [];
}

export function saveFollowedRoyalRoad(novels: Novel[]) {
  saveSetting(followedKey, JSON.stringify(novels));
}

function siteUrl(value: string) {
  const url = new URL(httpsUrl(value, definition.origin));
  if (url.origin === 'https://royalroad.com') url.hostname = new URL(definition.origin).hostname;
  if (url.origin !== definition.origin) throw new Error('Enter a Royal Road fiction link or ID.');
  return url;
}

function fictionAddress(input: string) {
  const value = input.trim();
  const url = /^\d{1,12}$/.test(value) ? siteUrl(definition.fictionPath + value) : siteUrl(value);
  const match = /^\/fiction\/(?:syndication\/)?(\d{1,12})(?:\/([a-z0-9-]+))?\/?$/i.exec(url.pathname);
  if (!match || Number(match[1]) === 0) throw new Error('Enter a Royal Road fiction link or ID.');
  const fictionId = String(Number(match[1]));
  return { fictionId, url: `${definition.origin}${definition.fictionPath}${fictionId}${match[2] ? '/' + match[2] : ''}` };
}

export function parseRoyalRoadFeed(xml: string, input: string): Novel {
  const royalRoad = fictionAddress(input);
  if (/<!DOCTYPE/i.test(xml)) throw new Error('Invalid Royal Road feed.');
  const document = new DOMParser().parseFromString(xml, 'text/xml');
  const channel = document.getElementsByTagName('channel').item(0);
  const title = channel?.getElementsByTagName('title').item(0)?.textContent?.trim();
  if (!channel || !title) throw new Error('Royal Road did not return a fiction feed for that link.');

  const chapters = new Map<string, Chapter>();
  const items = Array.from(channel.getElementsByTagName('item')).reverse();
  for (const item of items) {
    const chapterTitle = item.getElementsByTagName('title').item(0)?.textContent?.trim();
    const link = item.getElementsByTagName('link').item(0)?.textContent?.trim();
    if (!chapterTitle || !link) continue;
    try {
      const url = siteUrl(link);
      const id = url.pathname.startsWith(definition.chapterPath) ? url.pathname.slice(definition.chapterPath.length) : '';
      if (!/^\d{1,12}$/.test(id)) continue;
      chapters.set(id, { id, title: chapterTitle.slice(0, 350), url: definition.origin + url.pathname });
    } catch {
      // A feed entry can only link to a chapter on the publisher's site.
    }
  }
  return {
    id: `online:royal-road:${royalRoad.fictionId}`, title: title.slice(0, 350), source: royalRoadName,
    royalRoad, chapters: Array.from(chapters.values()),
  };
}

export async function fetchRoyalRoadNovel(input: string) {
  const fiction = fictionAddress(input);
  const bytes = await request(definition.origin + definition.feedPath + fiction.fictionId, maxFeedBytes, true);
  return parseRoyalRoadFeed(strFromU8(bytes), fiction.url);
}
