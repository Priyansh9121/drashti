import {
  OPENING_FILM_PARTS,
  OPENING_FILMS,
  type OpeningFilm,
  type OpeningFilmPart,
} from '../../shared/wallpapers/opening';
import { createReadStream } from 'node:fs';
import { lstat, readFile, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { Readable } from 'node:stream';
import { DISPLAY_KEY_PATTERN, MEDIA_ID_PATTERN, MEDIA_SCHEME } from '../../shared/video-and-sound/media';
import { extOf } from '../import/files/scan';
import { realPlaceAsync } from './contained';

/*
 * The main-process side of drashti-media://. A window asks for
 * drashti-media://media/<id> (the file), drashti-media://still/<id> (its
 * still frame, for thumbnails), drashti-media://sharp/<id>/<step> (a
 * picture's sharpened copy, Session 26f) or drashti-media://opening/<id> (a photo's copy
 * for the opening, Session 55); the library says which file that is, and it
 * is streamed with byte ranges, so video can seek. Whatever the library
 * says, nothing outside the media folder is served: every refusal is a 404.
 * A library item's still not made yet is no refusal (alpha.24, a25 item 31):
 * 204 No Content, and the window that asked makes it (render/video/stills.ts).
 * Two are not the library's, each served only from its own folder: a picture
 * one of the guides shows (drashti-media://guide/<name>), and Drashti's
 * default opening photo (drashti-media://opening-default/photo, the owner's
 * decision of 5 Nov 2026: opening/opening-photo.ts). And the opening pack's
 * sound (alpha.16), as Drashti keeps its copy in the media folder:
 * drashti-media://opening-sound/<sha256>, only the one the opening keeps.
 */

/** What the library knows about a media item's file. */
export interface MediaFileRow {
  /** Relative to the media folder ('' while the file is missing). */
  path: string;
  missing: boolean;
  /** Deleted from the library (Session 26a): served only while it is on the screens. */
  deleted?: boolean;
  /** The file's sha256, which names its still frame; null while missing. */
  sha256: string | null;
}

/** Where a media item's still frame is kept, relative to the media folder. */
export function stillPath(sha256: string): string {
  return `stills/${sha256}.jpg`;
}

/** Where a photo's copy for the opening is kept (Session 55, opening/opening-files.ts), relative to the media folder. */
export function openingCopyPath(sha256: string): string {
  return `opening/${sha256}.jpg`;
}

/** Where the copy of the opening pack's sound is kept (alpha.16), relative to the media folder. */
export function openingSoundPath(sound: { sha256: string; kind: string }): string {
  return `opening/${sound.sha256}.${sound.kind}`;
}

export interface MediaProtocolDeps {
  /** The media folder. */
  mediaDir: string;
  lookup: (mediaId: string) => MediaFileRow | null;
  /** A file not in the library yet, where it lies now, and its still (import/instant/coming-media.ts). */
  coming?: {
    fileOf(mediaId: string): Promise<{ path: string; size: number } | null>;
    stillOf(mediaId: string): Promise<{ path: string; size: number } | null>;
  };
  selectedThumbnail?: (mediaId: string) => Uint8Array | null;
  /** A picture's sharpened copy at a step, relative to the media folder, if it is ready (Session 26f). */
  sharpened?: (sha256: string, step: number) => string | null;
  /** A checked display rendition of this original, addressed by its exact source/size key. */
  display?: (sha256: string, key: string) => string | null;
  /** A picture's blurred copy, relative to the media folder, if it is ready (Session 55, Part 5, D). */
  blurred?: (sha256: string) => string | null;
  /**
   * A picture one of the guides shows (Sessions 31–36): its file in the guides' own folder, or null for a
   * name no guide shows. `dir` is that folder: the file must be inside it.
   */
  guidePicture?: (name: string) => { dir: string; file: string } | null;
  /** The photo of the owner's openings (opening/opening-photo.ts): its file, inside `dir`. Left out where they are not. */
  openingPhoto?: () => { dir: string; file: string } | null;
  /** One of the openings' films, or a picture of it (alpha.32). */
  openingFilm?: (film: OpeningFilm, part: OpeningFilmPart) => { dir: string; file: string };
  /**
   * The opening's sound with this sha256 (alpha.16): its copy, relative to the media folder, while the opening keeps
   * it; null for any other.
   */
  openingSound?: (sha256: string) => string | null;
  /** Told about refusals that point at a broken or tampered library. */
  warn?: (message: string) => void;
  /**
   * Told how many bytes of a library file are read for a page as they are (Q60-51: a video whose file still comes in
   * is loading, even where its page can tell nothing else).
   */
  sent?: (mediaId: string, bytes: number) => void;
}

/**
 * How Chromium must treat the scheme: like https for loading, streamable for
 * video, and with CORS, so the operator window can draw a video frame on a
 * canvas and read it back to make a still. Only Drashti's own pages can
 * reach the scheme (windows cannot navigate or load anything else).
 */
export const MEDIA_SCHEME_PRIVILEGES = {
  standard: true,
  secure: true,
  supportFetchAPI: true,
  stream: true,
  corsEnabled: true,
} as const;

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  heic: 'image/heic',
  heif: 'image/heif',
  webp: 'image/webp',
  avif: 'image/avif',
  // The pictures Session 55 added (Part 5): a JPEG by its other names, an animated PNG and an icon a screen shows as
  // they are, and those converted at import (a Targa, a Photoshop file, JPEG 2000).
  jfif: 'image/jpeg',
  jpe: 'image/jpeg',
  pjpeg: 'image/jpeg',
  pjp: 'image/jpeg',
  apng: 'image/apng',
  ico: 'image/x-icon',
  tga: 'image/x-tga',
  psd: 'image/vnd.adobe.photoshop',
  jp2: 'image/jp2',
  j2k: 'image/jp2',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  qt: 'video/quicktime',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  mkv: 'video/x-matroska',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  webm: 'video/webm',
  mts: 'video/mp2t',
  m2ts: 'video/mp2t',
  // The videos Session 50 added (what Drashti's player cannot play is converted at import).
  '3gp': 'video/3gpp',
  '3g2': 'video/3gpp2',
  flv: 'video/x-flv',
  f4v: 'video/mp4',
  ogv: 'video/ogg',
  ts: 'video/mp2t',
  m2t: 'video/mp2t',
  vob: 'video/mpeg',
  mxf: 'application/mxf',
  dv: 'video/x-dv',
  asf: 'video/x-ms-asf',
  divx: 'video/x-msvideo',
  rm: 'application/vnd.rn-realmedia',
  rmvb: 'application/vnd.rn-realmedia-vbr',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wma: 'audio/x-ms-wma',
  // ...and the sounds.
  mka: 'audio/x-matroska',
  ac3: 'audio/ac3',
  eac3: 'audio/eac3',
  dts: 'audio/vnd.dts',
  caf: 'audio/x-caf',
  amr: 'audio/amr',
  ape: 'audio/x-ape',
  wv: 'audio/x-wavpack',
  mp2: 'audio/mpeg',
  au: 'audio/basic',
  aifc: 'audio/aiff',
  m4b: 'audio/mp4',
  weba: 'audio/webm',
  m4r: 'audio/mp4',
  mpa: 'audio/mpeg',
  ra: 'audio/x-pn-realaudio',
};

export function contentTypeOf(path: string): string {
  return CONTENT_TYPES[extOf(path)] ?? 'application/octet-stream';
}

export type MediaRequest =
  | { what: 'media'; mediaId: string }
  | { what: 'display'; mediaId: string; key: string }
  | { what: 'still'; mediaId: string }
  /** A picture's sharpened copy (Session 26f), made at a step of 5 %. */
  | { what: 'sharp'; mediaId: string; step: number }
  /** A picture's blurred copy (Session 55, Part 5, D). */
  | { what: 'blur'; mediaId: string }
  /** A photo's copy at the operator window's size, for the opening (Session 55). */
  | { what: 'opening'; mediaId: string }
  /** A picture one of the guides shows (the guides inside Drashti, Sessions 31–36). */
  | { what: 'guide'; name: string }
  /** Drashti's default opening photo (the owner's decision of 5 Nov 2026). */
  | { what: 'opening-default' }
  /** One of the owner's films, or a picture of it (opening/opening-photo.ts). */
  | { what: 'opening-film'; film: OpeningFilm; part: OpeningFilmPart }
  /** The opening pack's sound, as Drashti keeps it (alpha.16): by its sha256. */
  | { what: 'opening-sound'; sha256: string };

/** A file's sha256, as Drashti names its copies by it. */
const SHA256 = /^[0-9a-f]{64}$/;

/** What a drashti-media:// URL asks for, or null if it is not a URL Drashti makes. */
export function mediaRequestOf(url: string): MediaRequest | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const what = parsed.hostname;
  if (parsed.protocol !== `${MEDIA_SCHEME}:`) return null;
  if (what === 'display') {
    const parts = parsed.pathname.split('/');
    const mediaId = parts[1] ?? '';
    const key = parts[2] ?? '';
    return parts.length === 3 && MEDIA_ID_PATTERN.test(mediaId) && DISPLAY_KEY_PATTERN.test(key)
      ? { what, mediaId, key }
      : null;
  }
  if (what === 'sharp') {
    const m = /^\/([^/]+)\/(\d{1,3})$/u.exec(parsed.pathname);
    const step = Number(m?.[2]);
    return m?.[1] && MEDIA_ID_PATTERN.test(m[1]) && step >= 5 && step <= 100 && step % 5 === 0
      ? { what, mediaId: m[1], step }
      : null;
  }
  if (what === 'guide') {
    const name = parsed.pathname.slice(1);
    return /^[a-z0-9-]{1,80}\.png$/u.test(name) ? { what, name } : null;
  }
  if (what === 'opening-default') return parsed.pathname === '/photo' ? { what } : null;
  if (what === 'opening-film') {
    const [, name, asked, ...more] = parsed.pathname.split('/');
    const film = OPENING_FILMS.find((f) => f === name);
    const part = OPENING_FILM_PARTS.find((p) => p === asked);
    return film && part && more.length === 0 ? { what, film, part } : null;
  }
  if (what === 'opening-sound') {
    const sha256 = parsed.pathname.slice(1);
    return SHA256.test(sha256) ? { what, sha256 } : null;
  }
  const mediaId = parsed.pathname.slice(1);
  if (!MEDIA_ID_PATTERN.test(mediaId)) return null;
  return what === 'media' || what === 'still' || what === 'blur' || what === 'opening'
    ? { what, mediaId }
    : null;
}

export interface ByteRange {
  start: number;
  end: number;
}

/**
 * The bytes a Range header asks for (end inclusive). null serves the whole
 * file: no header, or one Drashti does not serve (several ranges, or not
 * valid), which HTTP allows a server to ignore. 'unsatisfiable' is a 416.
 */
export function parseRange(header: string | null, size: number): ByteRange | null | 'unsatisfiable' {
  if (header === null) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  const first = m[1] ?? '';
  const last = m[2] ?? '';
  if (first === '' && last === '') return null;
  if (first === '') {
    // The last n bytes.
    const n = Number(last);
    if (n === 0 || size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(first);
  if (last !== '' && Number(last) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: last === '' ? size - 1 : Math.min(Number(last), size - 1) };
}

/** Nothing yet, and nothing wrong: a still not made yet (no body, never kept). */
function notMadeYet(): Response {
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Whether a still asked for is one not made yet (alpha.24, a25 item 31): a library item, not missing, with a real
 * sha256, and nothing at all where its still would be. A window asks to learn just that, then makes it (a thumbnail's
 * load fails, render/video/stills.ts); as a 404 it was one "Failed to load resource" in its console for every new video.
 * Anything else there (a folder, a link) stays refused.
 */
async function stillNotMadeYet(mediaId: string, deps: MediaProtocolDeps): Promise<boolean> {
  const found = deps.lookup(mediaId);
  if (found && !found.missing && found.path === '' && found.sha256 === null) return true;
  const sha = found && !found.missing && found.sha256 && SHA256.test(found.sha256) ? found.sha256 : null;
  if (!sha) return false;
  const code = await lstat(join(deps.mediaDir, stillPath(sha))).then(
    () => null,
    (e: unknown) => (e as NodeJS.ErrnoException).code,
  );
  return code === 'ENOENT';
}

function refused(status: 404 | 405): Response {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  if (status === 405) headers['Allow'] = 'GET, HEAD';
  return new Response(null, { status, headers });
}

/** A regular file, by its real path, if it is inside `dir`. */
async function fileInside(dir: string, file: string): Promise<{ path: string; size: number } | null> {
  const place = await realPlaceAsync(dir, file);
  if (!place?.inside) return null;
  const s = await stat(place.path).catch(() => null);
  return s?.isFile() ? { path: place.path, size: s.size } : null;
}

/** The file a request asks for, if it is a regular file inside the media folder (or the guides' own). */
async function fileFor(
  asked: MediaRequest,
  deps: MediaProtocolDeps,
): Promise<{ path: string; size: number } | null> {
  if (asked.what === 'guide') {
    const found = deps.guidePicture?.(asked.name) ?? null;
    return found ? fileInside(found.dir, found.file) : null;
  }
  if (asked.what === 'opening-default') {
    const found = deps.openingPhoto?.() ?? null;
    return found ? fileInside(found.dir, found.file) : null;
  }
  if (asked.what === 'opening-film') {
    const found = deps.openingFilm?.(asked.film, asked.part) ?? null;
    return found ? fileInside(found.dir, found.file) : null;
  }
  if (asked.what === 'opening-sound') {
    const path = deps.openingSound?.(asked.sha256) ?? null;
    return path ? inMediaFolder(deps, path, 'The opening’s sound') : null;
  }
  const { mediaId } = asked;
  const found = deps.lookup(mediaId);
  if (!found || found.missing) return null;
  if (found.path === '' && found.sha256 === null) {
    if (asked.what === 'still') return (await deps.coming?.stillOf(mediaId)) ?? null;
    const at = asked.what === 'media' ? ((await deps.coming?.fileOf(mediaId)) ?? null) : null;
    if (at || asked.what !== 'media') return at;
    // Its copy came in between the two looks.
    const now = deps.lookup(mediaId);
    return now && !now.missing && now.path !== '' ? inMediaFolder(deps, now.path, `Media ${mediaId}`) : null;
  }
  let row: { path: string };
  const sha = found.sha256 && SHA256.test(found.sha256) ? found.sha256 : null;
  if (asked.what === 'media') row = found;
  else if (!sha) return null;
  else if (asked.what === 'still')
    // Drawn before its copy was in, it is kept beside the others only once its import is over.
    return (
      (await inMediaFolder(deps, stillPath(sha), `Media ${mediaId}`)) ??
      (await deps.coming?.stillOf(mediaId)) ??
      null
    );
  else if (asked.what === 'opening') row = { path: openingCopyPath(sha) };
  else if (asked.what === 'blur') {
    const copy = deps.blurred?.(sha) ?? null;
    if (!copy) return null;
    row = { path: copy };
  } else if (asked.what === 'display') {
    const copy = deps.display?.(sha, asked.key) ?? null;
    if (!copy) return null;
    row = { path: copy };
  } else {
    const copy = deps.sharpened?.(sha, asked.step) ?? null;
    if (!copy) return null;
    row = { path: copy };
  }
  if (row.path === '') return null;
  return inMediaFolder(deps, row.path, `Media ${mediaId}`);
}

/** A file the library (or the opening) names, relative to the media folder: served only if it is a file inside it. */
async function inMediaFolder(
  deps: Pick<MediaProtocolDeps, 'mediaDir' | 'warn'>,
  relative: string,
  what: string,
): Promise<{ path: string; size: number } | null> {
  // Library paths are relative to the media folder; anything else was not written by Drashti.
  if (isAbsolute(relative)) {
    deps.warn?.(`${what} points outside the media folder; not served.`);
    return null;
  }
  const place = await realPlaceAsync(deps.mediaDir, join(deps.mediaDir, relative));
  if (!place) return null;
  if (!place.inside) {
    deps.warn?.(`${what} points outside the media folder; not served.`);
    return null;
  }
  const s = await stat(place.path).catch(() => null);
  return s?.isFile() ? { path: place.path, size: s.size } : null;
}

/**
 * The opening pack's kept sound read whole, for the operator window's Web Audio (alpha.28, a28-hidden): played from its
 * own bytes, never by a media element, which a launch's media hold kept silent on CI's Mac (P10). The same file the
 * scheme serves at opening-sound/<sha256>: only the copy the opening keeps, a file inside the media folder, and
 * `maxBytes` at most (OPENING_SOUND_MAX_BYTES); null otherwise.
 */
export async function openingSoundBytes(
  sha256: string,
  deps: Pick<MediaProtocolDeps, 'mediaDir' | 'openingSound' | 'warn'>,
  maxBytes: number,
): Promise<Uint8Array | null> {
  if (!SHA256.test(sha256)) return null;
  const relative = deps.openingSound?.(sha256) ?? null;
  const found = relative ? await inMediaFolder(deps, relative, 'The opening’s sound') : null;
  if (!found || found.size > maxBytes) return null;
  const bytes = await readFile(found.path).catch(() => null);
  return bytes && bytes.length <= maxBytes ? bytes : null;
}

/** Answer one drashti-media:// request. */
export async function handleMediaRequest(request: Request, deps: MediaProtocolDeps): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return refused(405);
  const asked = mediaRequestOf(request.url);
  if (asked?.what === 'still') {
    const source = deps.lookup(asked.mediaId);
    const chosen = source && !source.missing ? deps.selectedThumbnail?.(asked.mediaId) : null;
    if (chosen)
      return new Response(request.method === 'HEAD' ? null : Uint8Array.from(chosen).buffer, {
        headers: {
          'Content-Type': 'image/jpeg',
          'Content-Length': String(chosen.byteLength),
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
          'X-Content-Type-Options': 'nosniff',
        },
      });
  }
  const file = asked === null ? null : await fileFor(asked, deps);
  if (!file)
    return asked?.what === 'still' && (await stillNotMadeYet(asked.mediaId, deps))
      ? notMadeYet()
      : refused(404);

  const headers = new Headers({
    'Content-Type': asked?.what === 'still' ? 'image/jpeg' : contentTypeOf(file.path),
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    // Readable by Drashti's own pages (the only ones that can load the scheme), for making stills.
    'Access-Control-Allow-Origin': '*',
  });
  const range = parseRange(request.headers.get('Range'), file.size);
  if (range === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${file.size}`);
    return new Response(null, { status: 416, headers });
  }
  const { start, end } = range ?? { start: 0, end: file.size - 1 };
  const length = end - start + 1;
  headers.set('Content-Length', String(length));
  if (range) headers.set('Content-Range', `bytes ${start}-${end}/${file.size}`);
  const status = range ? 206 : 200;
  if (request.method === 'HEAD' || length === 0) return new Response(null, { status, headers });
  const stream = createReadStream(file.path, { start, end, highWaterMark: 256 * 1024 });
  const body = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
  // Each piece read for the page, counted beside the body (never wrapping it: Q60-51).
  const sent = deps.sent;
  if (asked?.what === 'media' && sent) {
    const { mediaId } = asked;
    stream.on('data', (chunk: Buffer | string) => {
      sent(mediaId, chunk.length);
    });
  }
  return new Response(body, { status, headers });
}
