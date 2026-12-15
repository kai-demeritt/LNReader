import { gcm } from '@noble/ciphers/aes.js';
import { bytesToUtf8, utf8ToBytes } from '@noble/ciphers/utils.js';
import { load as loadCheerio } from 'cheerio';
import dayjs from 'dayjs';
import { Parser } from 'htmlparser2';

export enum NovelStatus {
  Unknown = 'Unknown',
  Ongoing = 'Ongoing',
  Completed = 'Completed',
  Licensed = 'Licensed',
  PublishingFinished = 'Publishing Finished',
  Cancelled = 'Cancelled',
  OnHiatus = 'On Hiatus',
  STUB = 'STUB',
  Inactive = 'Inactive',
}

export enum FilterTypes {
  TextInput = 'Text',
  Picker = 'Picker',
  CheckboxGroup = 'Checkbox',
  Switch = 'Switch',
  ExcludableCheckboxGroup = 'XCheckbox',
  MultiText = 'MultiText',
}

export enum PluginError {
  Captcha = 'Captcha error, please open in webview',
  Cloudflare = 'Cloudflare is blocking requests. Try again later.',
  RateLimited = 'Too many requests (429). Please try again later.',
  NotFound = 'Content not found (404), it may have been removed from this source.',
  NovelNotFound = 'Novel not found (404), it may have been removed from this source.',
  ChapterNotFound = 'Chapter not found (404), it may have been removed from this source.',
  AuthRequired = 'Authentication required.',
  EmptyContent = 'No readable content was found.',
  InvalidResponse = 'Invalid response from source.',
  NetworkError = 'Could not reach site.',
}

function isUrlAbsolute(url: string) {
  if (!url) return false;
  if (url.startsWith('//')) return true;
  const protocol = url.indexOf('://');
  if (protocol === -1) return false;
  const dot = url.indexOf('.');
  const slash = url.indexOf('/');
  if (dot === -1 || slash === -1) return false;
  const colon = url.indexOf(':');
  if (colon > slash) return false;
  return protocol < dot;
}

function createPluginError(code: string, options?: { status?: number; message?: string; url?: string }) {
  const error = new Error(options?.message || code) as Error & { code: string; status?: number; url?: string };
  error.name = 'PluginError';
  error.code = code;
  if (options?.status !== undefined) error.status = options.status;
  if (options?.url) error.url = options.url;
  return error;
}

function httpError(status: number, message?: string, url?: string) {
  const code =
    status === 401 ? PluginError.AuthRequired
      : status === 403 || status === 503 ? PluginError.Cloudflare
      : status === 404 ? PluginError.NotFound
      : status === 429 ? PluginError.RateLimited
      : PluginError.NetworkError;
  return createPluginError(code, { status, message, url });
}

function isChallengeHtml(html: string) {
  const lower = html.slice(0, 4096).toLowerCase();
  return lower.includes('cf-browser-verification')
    || lower.includes('just a moment...')
    || lower.includes('attention required! | cloudflare')
    || lower.includes('anubis_challenge');
}

function assertNoChallenge(html: string, url?: string) {
  if (isChallengeHtml(html)) throw createPluginError(PluginError.Cloudflare, { url });
}

function checkResponse(response: Response, options?: { notFoundCode?: string; message?: string }) {
  if (response.ok) return response;
  if (response.status === 404 && options?.notFoundCode) {
    throw createPluginError(options.notFoundCode, { status: 404, message: options.message, url: response.url });
  }
  throw httpError(response.status, options?.message, response.url);
}

function isPluginError(error: unknown) {
  return error instanceof Error && error.name === 'PluginError';
}

export const sharedPackages: Record<string, unknown> = {
  htmlparser2: { Parser },
  cheerio: { load: loadCheerio },
  dayjs,
  urlencode: {
    encode: (str: string) => encodeURIComponent(str),
    decode: (str: string) => {
      try {
        return decodeURIComponent(str.replace(/\+/g, ' '));
      } catch {
        return str;
      }
    },
  },
  '@libs/novelStatus': { NovelStatus },
  '@libs/filterInputs': { FilterTypes },
  '@libs/isAbsoluteUrl': { isUrlAbsolute },
  '@libs/defaultCover': { defaultCover: '' },
  '@libs/pluginError': {
    PluginError,
    createPluginError,
    httpError,
    checkResponse,
    isChallengeHtml,
    assertNoChallenge,
    isPluginError,
  },
  '@libs/aes': { gcm },
  '@libs/utils': { utf8ToBytes, bytesToUtf8 },
};
