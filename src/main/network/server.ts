import { deviceMessage } from './feed-message';
import { randomUUID } from 'node:crypto';
import { createReadStream, type ReadStream } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createServer as createSecureServer, type Server as SecureServer } from 'node:https';
import { isIP, type Socket } from 'node:net';
import { TLSSocket } from 'node:tls';
import { basename } from 'node:path';
import type { Duplex } from 'node:stream';
import { type WebSocket, WebSocketServer } from 'ws';
import type { letGo } from '../system/let-go';
import { STOPPED_REFUSAL } from '../../shared/access';
import { CHAT_API, CHAT_DEVICE_KINDS, CHAT_FEEDS_MAX, type ChatEvent } from '../../shared/chat';
import { EngineMirror } from '../../shared/engine/mirror';
import type { EngineMessage } from '../../shared/engine/protocol';
import { ENGINE_STATE_VERSION } from '../../shared/engine/state';
import { LIVE_FULL, LIVE_PLACES, liveVideoOf, NOT_LIVE } from '../../shared/live-video';
import { MEDIA_ID_PATTERN } from '../../shared/media';
import {
  type ByeReason,
  DEVICE_KIND_LABEL,
  FEED_PATH,
  type FromDevice,
  type NetworkChange,
  ALPHA18_PHONE_LOWER_THIRD_MOTIONS,
  PHONE_LOWER_THIRD_MOTIONS,
  SECURE_COULD_NOT,
  type ToDevice,
} from '../../shared/network';
import {
  type DeviceAnswer,
  type DeviceAuth,
  type DeviceOp,
  type DeviceRequest,
  deviceMay,
  type PairAnswer,
} from '../../shared/network-api';
import {
  allowedHostNames,
  hostAllowed,
  isLocalAddress,
  isLoopback,
  localInterfaceAddresses,
  originAllowed,
  parseAuthority,
} from './addresses';
import { RateLimiter, steadyNow, WrongCodeLimiter } from './limits';
import { MediaServing, sendFile } from './media-serving';
import { acceptsGzip, compressible, GzipPages } from './page-gzip';
import { PreviewMaker, type PreviewSource } from './previews';
import { hashToken } from './tokens';
import { isPiece, UPLOAD_ROUTES, uploadAnswer, uploadsAt } from './upload-routes';
import type { Uploads } from './uploads';
import type { ArrivedFile, ArrivedOutcome, UploadPolicy } from '../../shared/phone-files';
import { apiQuery, apiSegments, GONE_PAGES, listWebFiles, safeRequestPath, type WebFile } from './web-files';
import { COULD_NOT } from './messages';
import { phoneOpRefusal } from '../../shared/phone-rule';
import { isCapturedPicture, pngOf } from './png';
import { whileScreensMove } from './slide-picture';
import { audioRoutes } from './audio-routes';
import { mirrorRoutes } from './mirror-routes';
import { desktopRoutes } from './desktop-routes';
import { ClockAnswers } from './clock-answers';
import { engineForOlderPhone, type OlderPhone } from './phone-lower-third-motion';
import { phoneRoutes } from './phone-routes';
import { flowPagePng, flowRoutes } from './flow-routes';
import {
  TRUST_CERTIFICATE,
  TRUST_CERTIFICATE_SAVED,
  TRUST_PAGE,
  trustCertificate,
  trustPage,
} from './trust-page';
import {
  connectionSeats,
  HELLO_WITHIN_MS,
  PairedSeats,
  PAIRED_SEATS_BUSY,
  PAIRED_SEATS_NOTICE,
  socketSeat,
} from './paired-seats';

/*
 * Drashti's network server: HTTP and WebSocket on one port. It runs in a
 * utility process of its own (src/main/network/worker.ts), so the main
 * process, which carries every slide change, only hands it each engine
 * message once; this class does not mind which process it is in.
 *
 * Every request is checked before anything else: it must come from this
 * computer or the local network, name one of this computer's addresses in
 * its Host header, and (from a browser) come from Drashti's own pages. The
 * pages' code is served to anyone who passes that (it holds nothing
 * private); everything with data needs a paired device's token, in the
 * Authorization header or as the feed's first message. Never cookies.
 */

export interface ServerOptions {
  port: number;
  /** The address to listen on: every interface ('0.0.0.0'), or this computer only in tests. */
  bind: string;
  /** The built pages (out/renderer). */
  webDir: string;
  ffmpeg: string | null;
  /** Where thumbnails' previews are kept. */
  previewDir: string;
  /** This computer's name on the local network (name.local), or null. */
  localName: string | null;
  /** Tests: treat this computer as outside the local network, to see such requests refused. */
  refuseLoopback?: boolean;
  /** Tests: fewer connections at once than SOCKET_LIMITS. */
  sockets?: { total: number; perAddress: number };
  /** Tests: fewer feeds that follow only the chat than CHAT_FEEDS_MAX. */
  chatFeeds?: number;
  /** Files phones add (Session 54): the uploads folder, inside the media folder. None are taken without it. */
  uploads?: { dir: string; mediaDir: string };
  /** The secure address for Remote and Stage phones (alpha.28, phone-tls.ts), on a port of its own; none without it. */
  secure?: SecureListen | null;
}

/**
 * The secure address's listener (alpha.28): HTTPS and WSS, beside the plain one, with the same pages, checks, tokens
 * and limits. The server certificate and its key, and the authority's PUBLIC certificate (what a phone downloads to
 * trust): never the authority's key, which stays in the main process.
 */
export interface SecureListen {
  port: number;
  cert: string;
  key: string;
  authority: string;
  /** SHA-256 of the authority's certificate, hexadecimal. */
  fingerprint: string;
}

export type SecureStartResult = { ok: true; port: number } | { ok: false; message: string };

export interface ServerHost {
  /** This worker's handling of a native child let go, including one whose deadline falls while stopping. */
  letGo?: typeof letGo;
  /** A device's request that the main process answers (it checks the device and kind again). */
  request(request: DeviceRequest): Promise<DeviceAnswer>;
  /** Exchange a pairing code for a new device and its token. */
  pair(code: string, address: string): Promise<PairAnswer>;
  /** A media item's file and kind, for a preview; null when there is none. */
  mediaSource(mediaId: string): Promise<PreviewSource | null>;
  /** A sound's file while a playlist shared with phones has it (Session 54, D3); null otherwise, or left out. */
  sharedSound?(mediaId: string): Promise<string | null>;
  /** The devices with the feed open now. */
  connected(deviceIds: string[]): void;
  /** A device asked for something (its "last seen"). */
  seen(deviceId: string): void;
  /** This copy of the engine state fell behind: send a fresh snapshot. */
  resync(): void;
  log(level: 'info' | 'warn', message: string): void;
  /** A general operator notice, once per run. */
  busy?(): void;
  /** A file a phone added has all arrived and is what it should be (Session 54): the main process imports it. */
  arrived?(file: ArrivedFile): void;
  /** Tests only: this computer's addresses (localInterfaceAddresses() otherwise). */
  interfaces?(): string[];
}

export type StartResult =
  { ok: true; port: number; secure?: SecureStartResult | null } | { ok: false; message: string };

/** Limits: requests, bodies, connections and how far a slow phone may fall behind. */
const MAX_BODY = 16 * 1024;
/** Undo can restore a folder’s 1,000 UUIDs in one request. Other routes keep the general limit. */
const MAX_PLAYLIST_RESTORE_BODY = 48 * 1024;
const MAX_FEED_MESSAGE = 4 * 1024;
const MAX_CLIENTS = 100;
const MAX_CLIENTS_PER_ADDRESS = 10;
/**
 * Connections at once, pages, previews and feeds alike (Sessions 31–36, SEC-11), in all and from one
 * address, with places kept for paired devices. From one address there is room for 10 feeds and a browser's 6 page
 * fetches, and for the Performance check's 10 devices (each a feed and its fetches, all from this computer).
 */
export const SOCKET_LIMITS = { total: 256, perAddress: 32 } as const;
/** A private address the Host check does not know reads this computer's addresses again, at most this often. */
const NAMES_AGAIN_MS = 100;
/** The host a Host header names (no port), or undefined. */
const askedHost = (header: string | undefined): string | undefined =>
  header === undefined ? undefined : parseAuthority(header)?.host;
const MAX_BUFFERED = 1024 * 1024;
const HEARTBEAT_MS = 20_000;
const ID = /^[A-Za-z0-9_-]{1,128}$/u;

interface Client {
  id: string;
  ws: WebSocket;
  address: string;
  device: DeviceAuth | null;
  /** What its page can draw: the current lower thirds, or an older page's (it is sent a projection). */
  lowerThirdPage: 'current' | OlderPhone;
  /** It is sent the show (a Remote's or a Stage device's feed). */
  show: boolean;
  /** It is sent the chat (alpha.23: a page of a device in the chat that follows it). */
  chat: boolean;
  alive: boolean;
  socket: Duplex;
  seat: string;
}

interface Route {
  method: 'GET' | 'POST';
  /** Segments; ':name' takes an id-like segment. */
  parts: string[];
  op: DeviceOp;
  args?: (body: Record<string, unknown>, params: Record<string, string>) => unknown;
  /** What a ':name' segment may be (an id-like one unless given). */
  param?: RegExp;
}

const route = (
  method: Route['method'],
  path: string,
  op: DeviceOp,
  args?: Route['args'],
  param?: RegExp,
): Route => ({
  method,
  parts: path.split('/').filter(Boolean),
  op,
  args,
  param,
});

/** A presentation's id, or a Shastra passage's ("shastra:pg#14", sent percent-encoded): both play alike. */
const PRESENTATION_ID =
  /^(?:[A-Za-z0-9_-]{1,128}|shastra:[^/#\s\\]{1,64}(?:\/[^/#\s\\]{1,160}){0,8}#\d{1,6}(?:-\d{1,6})?)$/u;

const command = (type: string) => () => ({ type });

/** The revision a press's phone saw, and its run, when it says (Sessions 31–36, TST-11; Session 53; every press's, alpha.31). */
const seen = (b: Record<string, unknown>) => ({
  ...(b['rev'] !== undefined ? { rev: b['rev'] } : {}),
  ...(b['session'] !== undefined ? { session: b['session'] } : {}),
});

/** The API (docs/api.md). Order matters where a fixed segment and a parameter could both match. */
const ROUTES: Route[] = [
  route('GET', '/api/v1/me', 'me'),
  route('GET', '/api/v1/status', 'status'),
  route('GET', '/api/v1/state', 'state'),
  route('GET', '/api/v1/stage', 'stage'),
  route('GET', '/api/v1/hall', 'hall'),
  route('GET', '/api/v1/playlists', 'playlists'),
  // The presenter's remote (Session 18): the library a page at a time, and searched.
  route('GET', '/api/v1/presentations', 'presentations', (q) => ({ offset: q['offset'], limit: q['limit'] })),
  route('GET', '/api/v1/search', 'search', (q) => ({ query: q['q'] })),
  route('GET', '/api/v1/playlists/:id/items', 'items', (_b, p) => ({ playlistId: p['id'] })),
  route(
    'GET',
    '/api/v1/presentations/:id',
    'presentation',
    (q, p) => ({
      presentationId: p['id'],
      ...(q['format'] === 'png' ? { format: 'png', slideId: q['slide'], click: q['click'] } : {}),
    }),
    PRESENTATION_ID,
  ),
  route('GET', '/api/v1/messages', 'messages'),
  route('GET', '/api/v1/timers', 'timers'),
  route('GET', '/api/v1/media/:id/preview', 'preview', (_b, p) => ({ mediaId: p['id'] })),
  // Full quality (Session 54, D1): a picture at the width the device draws it, up to the original; a picture's or
  // video's own file in pieces as it plays (HTTP Range), and a link to it that a <video> can play.
  route('GET', '/api/v1/media/:id/picture', 'media.picture'),
  route('GET', '/api/v1/media/:id/original', 'media.original'),
  route('GET', '/api/v1/media/:id/link', 'media.original'),
  // The video on the screens (alpha.28, a28-phone-4k): a link to it made for this device, and its pieces as it plays,
  // only while it is up (shared/live-video.ts).
  route('GET', '/api/v1/media/:id/live-link', 'media.live'),
  route('GET', '/api/v1/media/:id/live', 'media.live'),
  route('POST', '/api/v1/markers/:id/jump', 'command', (b, p) => ({
    type: 'jumpToMarker',
    layer: b['layer'] === 'audio' ? 'audio' : 'background',
    markerId: p['id'],
  })),
  // With an audio playlist chosen on a phone (Session 54, D5), or on from where it was paused.
  route('POST', '/api/v1/music/play', 'music.play', (b) => ({
    playlistId: b['playlistId'],
    index: b['index'],
    // A phone's own Play (alpha.20): on from the track a playlist stopped on part-way.
    playOn: b['playOn'],
  })),
  // The time bar (Session 54): what plays moved, paused or played on; the engine checks what `playing` names.
  route('POST', '/api/v1/playing/move', 'command', (b) => ({
    type: 'moveTo',
    playing: b['playing'],
    toMs: b['toMs'],
  })),
  route('POST', '/api/v1/playing/pause', 'command', (b) => ({ type: 'pausePlaying', playing: b['playing'] })),
  route('POST', '/api/v1/playing/play', 'command', (b) => ({ type: 'resumePlaying', playing: b['playing'] })),
  route('POST', '/api/v1/music/pause', 'command', command('pauseMusic')),
  route('POST', '/api/v1/music/next', 'command', command('musicNext')),
  route('POST', '/api/v1/music/previous', 'command', command('musicPrevious')),
  route('GET', '/api/v1/shastra', 'shastra.texts'),
  route('POST', '/api/v1/shastra', 'shastra', (b) => ({ reference: b['reference'] })),
  // Next with the revision it saw, when it says (Sessions 31–36, TST-11): nothing when the show has moved since;
  // with the run that revision is from, nothing in another run either (Session 53: Drashti restarted since).
  route('POST', '/api/v1/trigger/next', 'command', (b) => ({ type: 'next', ...seen(b) })),
  route('POST', '/api/v1/trigger/back', 'command', (b) => ({ type: 'back', ...seen(b) })),
  route('POST', '/api/v1/trigger/previous', 'command', (b) => ({ type: 'previous', ...seen(b) })),
  route('POST', '/api/v1/trigger/next-item', 'command', command('nextItem')),
  route('POST', '/api/v1/trigger/previous-item', 'command', command('previousItem')),
  route('POST', '/api/v1/trigger/slide', 'command', (b) => ({ ...b, type: 'goLive' })),
  route('POST', '/api/v1/trigger/item', 'command', (b) => ({ ...b, type: 'playItem' })),
  route('POST', '/api/v1/clear/all', 'command', command('clearAll')),
  route('POST', '/api/v1/clear/:id', 'command', (b, p) => ({
    type: 'clearLayer',
    layer: p['id'],
    ...seen(b),
  })),
  route('POST', '/api/v1/put-back', 'command', command('putBack')),
  // The live zoom from a phone (Session 54, D2): the zoom of the picture it looks at, and Back to Whole.
  route('POST', '/api/v1/zoom', 'command', (b) => ({
    type: 'zoomLive',
    zoom: b['zoom'],
    x: b['x'],
    y: b['y'],
    // The showing it zoomed (D1/D2 review): nothing when another is up by then.
    ...(b['showing'] !== undefined ? { showing: b['showing'] } : {}),
  })),
  route('POST', '/api/v1/zoom/whole', 'command', (b) => ({
    type: 'resetLiveZoom',
    ...(b['showing'] !== undefined ? { showing: b['showing'] } : {}),
  })),
  // Repeat Slides (Session 26d): a Repeat Slides playlist going round (from a slide of it, if given), and Stop.
  route('POST', '/api/v1/repeat/stop', 'command', command('stopRepeat')),
  // From a phone, an item's id (Session 54, D5 review): the main process finds its first step.
  route('POST', '/api/v1/repeat/:id/start', 'repeat.start', (b, p) => ({
    playlistId: p['id'],
    slideIndex: b['slideIndex'],
    itemId: b['itemId'],
  })),
  route('POST', '/api/v1/blackout', 'command', (b) =>
    typeof b['on'] === 'boolean' ? { type: 'setBlackout', on: b['on'] } : { type: 'toggleBlackout' },
  ),
  // The Wallpaper (Session 55, Part 13, in the Logo's place): on or off as asked, else the other way.
  route('POST', '/api/v1/wallpaper', 'command', (b) =>
    typeof b['on'] === 'boolean' ? { type: 'setWallpaper', on: b['on'] } : { type: 'toggleWallpaper' },
  ),
  route('POST', '/api/v1/timers/:id/start', 'command', (_b, p) => ({ type: 'startTimer', timerId: p['id'] })),
  route('POST', '/api/v1/timers/:id/pause', 'command', (_b, p) => ({ type: 'pauseTimer', timerId: p['id'] })),
  route('POST', '/api/v1/timers/:id/reset', 'command', (_b, p) => ({ type: 'resetTimer', timerId: p['id'] })),
  route('POST', '/api/v1/messages/:id/show', 'message.show', (b, p) => ({
    templateId: p['id'],
    values: b['values'],
  })),
  route('POST', '/api/v1/messages/:id/hide', 'message.hide', (_b, p) => ({ templateId: p['id'] })),
  // The phone as a mirror of the operator window (Session 54, D5).
  ...mirrorRoutes(route),
  ...audioRoutes(route),
  // The phone as a full Drashti (Session 54): the computer's screens, Keep these screens? and the switches.
  ...desktopRoutes(route),
  // The phone's own (Session 55, Part 9): the wallpapers, the quick bar, a picture's look, Rename… and When it ends.
  ...phoneRoutes(route),
  // Sabha flow (alpha.23): the operator's current flow and its Now, and a page as a PNG, read only.
  ...flowRoutes(route),
  // The chat (alpha.23, shared/chat.ts): read, a name given, a message written or deleted; the main process checks the
  // rest.
  route('GET', CHAT_API.read, 'chat', (q) => (q['after'] === undefined ? {} : { after: q['after'] })),
  route('POST', CHAT_API.name, 'chat.name', (b) => b),
  route('POST', CHAT_API.send, 'chat.send', (b) => b),
  // A phone's own message deleted for everyone (alpha.27): Main checks it is the phone's own.
  route('POST', CHAT_API.delete, 'chat.delete', (_b, p) => ({ id: p['id'] })),
  // Session 54: playlists shared with phones, and files a phone adds (upload-routes.ts).
  ...UPLOAD_ROUTES.map((r) => route(r.method, r.path, r.op, r.args, r.param)),
];

/** Every request the API takes, as "METHOD /path" (docs/api.md documents each; a test checks). */
export const API_ROUTES: readonly string[] = [
  'POST /api/v1/pair',
  ...ROUTES.map((r) => `${r.method} /${r.parts.join('/')}`),
];

type RouteMatch =
  | { found: true; route: Route; params: Record<string, string> }
  /** The path is known but takes another method. */
  | { found: false; method: true }
  | { found: false; method: false };

function matchRoute(method: string, parts: readonly string[]): RouteMatch {
  let otherMethod = false;
  for (const r of ROUTES) {
    if (r.parts.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const fits = r.parts.every((p, i) => {
      const actual = parts[i] ?? '';
      if (p.startsWith(':')) {
        if (!(r.param ?? ID).test(actual)) return false;
        params[p.slice(1)] = actual;
        return true;
      }
      return p === actual;
    });
    if (!fits) continue;
    if (r.method !== method) {
      otherMethod = true;
      continue;
    }
    return { found: true, route: r, params };
  }
  return { found: false, method: otherMethod };
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function readJson(req: IncomingMessage, maxBytes = MAX_BODY): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const type = req.headers['content-type'] ?? '';
    const declared = Number(req.headers['content-length'] ?? '0');
    if (declared > maxBytes) {
      // Answer at once; what the device is still sending is read and dropped (the server's request
      // timeout bounds it), so the answer reaches it instead of a reset connection.
      req.resume();
      reject(new HttpError(413, 'That request is too large.'));
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new HttpError(413, 'That request is too large.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (size === 0) {
        resolve({});
        return;
      }
      if (!type.toLowerCase().includes('application/json')) {
        reject(new HttpError(415, 'Send JSON (Content-Type: application/json).'));
        return;
      }
      try {
        const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (typeof value !== 'object' || value === null || Array.isArray(value))
          throw new Error('not an object');
        resolve(value as Record<string, unknown>);
      } catch {
        reject(new HttpError(400, 'That is not a JSON object.'));
      }
    });
    req.on('error', () => {
      reject(new HttpError(400, 'The request was cut short.'));
    });
  });
}

export class NetworkServer {
  private server: Server | null = null;
  /** The secure address's listener (alpha.28), and what it serves with. */
  private secureServer: SecureServer | null = null;
  private secure: SecureListen | null = null;
  private wss: WebSocketServer | null = null;
  private options: ServerOptions | null = null;
  private files = new Map<string, WebFile>();
  /**
   * Every file being sent (a page, a phone's preview, a media file sendFile sends), each with its close: an answer can
   * finish before its file is shut, especially on Windows, and stop() waits for each (GA28, 49011650011).
   */
  private readonly sentFiles = new Map<ReadStream, { to: string; shut: Promise<void> }>();
  /** From stop() to the next start(): a file opened now (its request was past its look at the file) is shut at once. */
  private stopping = false;
  /** The pages' text gzipped for phones that take it (alpha.28, perf28 item 3), made again for each start's files. */
  private gzipPages = new GzipPages();
  private devices = new Map<string, DeviceAuth>();
  private readonly clients = new Set<Client>();
  private readonly mirror = new EngineMirror();
  private readonly clockAnswers = new ClockAnswers();
  private allowed: { names: Set<string>; at: number } | null = null;
  private readonly perDevice = new RateLimiter(20, 40);
  private readonly perAddress = new RateLimiter(50, 200);
  /**
   * The pages' own files, apart (alpha.31): a page asks for over a hundred as it opens, and one refused leaves it blank.
   * Room for as many tablets at once as one address may have feeds; what is not there counts above.
   */
  private readonly pageFiles = new RateLimiter(50, MAX_CLIENTS_PER_ADDRESS * 150);
  private readonly feedMessages = new RateLimiter(10, 30);
  private readonly wrongCodes = new WrongCodeLimiter();
  private previews: PreviewMaker | null = null;
  private uploads: Uploads | null = null;
  /** The last word on files from phones, kept for the uploads a start makes. */
  private uploadPolicy: UploadPolicy | null = null;
  /** A file's pieces, apart from every other request, so sending one never holds up Next. */
  private readonly pieces = new RateLimiter(10, 20);
  private media: MediaServing | null = null;
  /**
   * The pieces of the video on the screens being sent now, by the video and the device each is for (alpha.28,
   * a28-phone-4k): a device with one open plays it, at most LIVE_PLACES of them (the owner's Q2). Each leaves at its
   * answer's close, however it ends: read to its end, dropped by the device, cut off here, or failed.
   */
  private readonly liveOpen = new Map<ServerResponse, { mediaId: string; deviceId: string }>();
  private heartbeat: NodeJS.Timeout | null = null;
  private lastConnected = '';
  private busyNoted = false;
  private readonly socketDevices = new Map<string, { ids: Set<string>; release(): void }>();
  private sockets = new PairedSeats<string>(
    connectionSeats(SOCKET_LIMITS.total, SOCKET_LIMITS.perAddress),
    () => this.capacityBusy(),
  );
  private readonly feeds = new PairedSeats<Duplex>(
    {
      total: MAX_CLIENTS,
      perAddress: MAX_CLIENTS_PER_ADDRESS,
      open: 20,
      openPerAddress: MAX_CLIENTS_PER_ADDRESS,
      replaceWaitingAtAddressLimit: true,
    },
    () => this.capacityBusy(),
  );

  private capacityBusy(): void {
    if (this.busyNoted) return;
    this.busyNoted = true;
    this.host.busy?.();
    this.host.log('warn', PAIRED_SEATS_NOTICE);
  }

  private protectConnection(req: IncomingMessage, deviceId: string): void {
    const key = socketSeat(req.socket);
    const known = this.socketDevices.get(key);
    if (known) known.ids.add(deviceId);
    else {
      this.socketDevices.set(key, { ids: new Set([deviceId]), release: this.sockets.protect(key) });
    }
  }
  /**
   * Whether Drashti is let in (Session 54, access by Gmail), as the main process says: until it says so, and once it
   * has stopped, every request is refused here, those this process answers itself (a picture, an original, a link,
   * an upload) as much as those it asks the main process.
   */
  private letIn = false;
  /** Answers still being sent (a <video> reading a file's original as it plays), each with the device it is for. */
  private readonly open = new Map<ServerResponse, string>();

  constructor(private readonly host: ServerHost) {}

  /**
   * Let in, or not (Session 54): not let in, every phone's feed is closed at once (told why) and every answer still
   * being sent is cut off; a new feed and every request are refused until Drashti is let in again.
   */
  setLetIn(letIn: boolean): void {
    this.letIn = letIn;
    if (letIn) return;
    for (const c of this.clients) this.bye(c, 'stopped');
    for (const res of this.open.keys()) res.destroy();
    this.open.clear();
  }

  get listening(): boolean {
    return this.server?.listening ?? false;
  }

  start(options: ServerOptions): Promise<StartResult> {
    this.stopping = false;
    this.options = options;
    this.files = listWebFiles(options.webDir);
    this.gzipPages = new GzipPages();
    this.previews = new PreviewMaker(options.previewDir, options.ffmpeg, this.host.letGo);
    this.uploads = uploadsAt(options.uploads, this.host);
    if (this.uploadPolicy) this.uploads?.setPolicy(this.uploadPolicy);
    this.media = new MediaServing(options.previewDir, options.ffmpeg, (id) => this.host.mediaSource(id), {
      sound: (id) => this.host.sharedSound?.(id) ?? Promise.resolve(null),
      letGo: this.host.letGo,
    });
    const server = createServer((req, res) => {
      this.onRequest(req, res);
    });
    server.headersTimeout = 10_000;
    server.requestTimeout = 30_000;
    server.keepAliveTimeout = 5000;
    server.maxHeadersCount = 50;
    const limits = options.sockets ?? SOCKET_LIMITS;
    this.busyNoted = false;
    this.sockets = new PairedSeats<string>(connectionSeats(limits.total, limits.perAddress), () =>
      this.capacityBusy(),
    );
    server.on('connection', (socket: Socket) => {
      this.seat(socket);
    });
    const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FEED_MESSAGE, clientTracking: false });
    server.on('upgrade', (req, socket, head) => {
      this.onUpgrade(req, socket, head);
    });
    return new Promise((resolve) => {
      server.once('error', (error: NodeJS.ErrnoException) => {
        const message =
          error.code === 'EADDRINUSE'
            ? `Port ${options.port} is in use by another program on this computer. Choose another port for Drashti, or close that program.`
            : error.code === 'EACCES'
              ? `This computer does not let Drashti use port ${options.port}. Choose another port.`
              : `Drashti could not listen on port ${options.port}: choose another port, or restart the computer.`;
        this.host.log('warn', `The phone server did not start (${error.code ?? 'no code'})`);
        resolve({ ok: false, message });
      });
      server.listen(options.port, options.bind, () => {
        this.server = server;
        this.wss = wss;
        this.heartbeat = setInterval(() => {
          this.beat();
        }, HEARTBEAT_MS);
        const address = server.address();
        const port = typeof address === 'object' && address ? address.port : options.port;
        if (!options.secure) {
          resolve({ ok: true, port });
          return;
        }
        void this.setSecure(options.secure).then((secure) => {
          resolve({ ok: true, port, secure });
        });
      });
    });
  }

  /** A connection, on either listener, takes its place (or is refused one) as every connection does. */
  private seat(socket: Socket): void {
    const key = socketSeat(socket);
    const close = () => socket.destroy();
    if (!this.sockets.add(key, socket.remoteAddress ?? '', close)) {
      socket.destroy();
      return;
    }
    // Its own place only: a new connection from the same peer port may hold the key by now (858-B).
    socket.once('close', () => {
      if (this.sockets.remove(key, close)) this.socketDevices.delete(key);
    });
  }

  /**
   * The secure address (alpha.28): listens on its port with this certificate, or, already listening, takes the new
   * certificate for the next connection (a renewal: the connections open keep theirs). TLS 1.2 at least. The plain
   * listener must be listening first; a secure one that cannot listen leaves the plain one as it is.
   */
  setSecure(secure: SecureListen): Promise<SecureStartResult> {
    const options = this.options;
    if (!this.server || !options) return Promise.resolve({ ok: false, message: SECURE_COULD_NOT });
    // TLS 1.2 at least; a handshake gets 10 s (Node's own 120 would let a stalled one hold a place for 2 minutes).
    const tls = {
      cert: secure.cert,
      key: secure.key,
      minVersion: 'TLSv1.2' as const,
      handshakeTimeout: 10_000,
    };
    const running = this.secureServer;
    if (running) {
      try {
        running.setSecureContext({ cert: secure.cert, key: secure.key, minVersion: 'TLSv1.2' });
      } catch {
        return Promise.resolve({ ok: false, message: SECURE_COULD_NOT });
      }
      this.secure = { ...secure, port: this.securePort() };
      return Promise.resolve({ ok: true, port: this.securePort() });
    }
    let server: SecureServer;
    try {
      server = createSecureServer(tls, (req, res) => {
        this.onRequest(req, res);
      });
    } catch {
      return Promise.resolve({ ok: false, message: SECURE_COULD_NOT });
    }
    server.headersTimeout = 10_000;
    server.requestTimeout = 30_000;
    server.keepAliveTimeout = 5000;
    server.maxHeadersCount = 50;
    // A phone that does not trust the certificate yet ends its handshake: nothing to log, nothing to answer.
    server.on('tlsClientError', () => undefined);
    server.on('connection', (socket: Socket) => {
      // Off the local network: closed before any handshake (the plain address answers such a request 403).
      if (!this.addressAllowed(socket.remoteAddress ?? '')) {
        socket.destroy();
        return;
      }
      this.seat(socket);
    });
    server.on('upgrade', (req, socket, head) => {
      this.onUpgrade(req, socket, head);
    });
    return new Promise((resolve) => {
      server.once('error', (error: NodeJS.ErrnoException) => {
        this.host.log('warn', `The secure phone address did not start (${error.code ?? 'no code'})`);
        resolve({
          ok: false,
          message:
            error.code === 'EADDRINUSE'
              ? `Port ${secure.port} (Drashti’s secure address) is in use by another program on this computer. Choose another port for Drashti, or close that program.`
              : SECURE_COULD_NOT,
        });
      });
      server.listen(secure.port, options.bind, () => {
        if (!this.server) {
          server.close();
          resolve({ ok: false, message: SECURE_COULD_NOT });
          return;
        }
        this.secureServer = server;
        const address = server.address();
        const port = typeof address === 'object' && address ? address.port : secure.port;
        this.secure = { ...secure, port };
        resolve({ ok: true, port });
      });
    });
  }

  /** Close every connection (telling each device why) and stop listening. */
  stop(reason: ByeReason = 'network-off'): Promise<void> {
    this.stopping = true;
    void this.uploads?.stop();
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    for (const c of this.clients) this.bye(c, reason);
    const server = this.server;
    this.server = null;
    const secureServer = this.secureServer;
    this.secureServer = null;
    this.secure = null;
    const secureClosed = secureServer
      ? new Promise<void>((resolve) => {
          secureServer.close(() => resolve());
          secureServer.closeAllConnections();
        })
      : Promise.resolve();
    this.wss = null;
    this.updateConnected();
    const gzipped = this.gzipPages.settled();
    // A page still being gzipped is no longer sent (sendGzipped): no file is opened after this.
    this.gzipPages = new GzipPages();
    for (const stream of this.sentFiles.keys()) stream.destroy();
    if (!server) return Promise.all([secureClosed, gzipped]).then(() => this.allSentShut());
    this.sockets.closeWaiting();
    const listenerClosed = new Promise<void>((resolve) => {
      server.close(() => {
        this.sockets.clear();
        this.socketDevices.clear();
        this.feeds.clear();
        resolve();
      });
      server.closeAllConnections();
    });
    return Promise.all([listenerClosed, secureClosed, gzipped]).then(() => this.allSentShut());
  }

  /**
   * Until no file being sent is open: those opened as stop() began too (shut at once, keepSent), not only the ones open
   * when it was called (GA28, 49011650011). No time limit of its own: main's own limit on stop() stands.
   */
  private async allSentShut(): Promise<void> {
    while (this.sentFiles.size > 0) await Promise.all([...this.sentFiles.values()].map(({ shut }) => shut));
  }

  /** The paired devices (replacing the list): one no longer there is cut off at once. */
  setDevices(list: readonly DeviceAuth[]): void {
    this.devices = new Map(list.map((d) => [d.tokenHash, d]));
    const ids = new Map(list.map((d) => [d.id, d]));
    this.uploads?.keepDevices(new Set(ids.keys()));
    const pairedIds = new Set(list.map((device) => device.id));
    for (const [key, known] of this.socketDevices) {
      for (const id of known.ids) if (!pairedIds.has(id)) known.ids.delete(id);
      if (known.ids.size === 0) {
        this.socketDevices.delete(key);
        known.release();
      }
    }
    for (const c of this.clients) {
      if (!c.device) continue;
      const now = ids.get(c.device.id);
      if (!now) this.bye(c, 'revoked');
      else c.device = now;
    }
    // A file still being sent to a device removed in Drashti is cut off too.
    for (const [res, id] of this.open)
      if (!ids.has(id)) {
        res.destroy();
        this.open.delete(res);
      }
  }

  /** A device paired just now: known before its first request arrives. */
  addDevice(device: DeviceAuth): void {
    this.devices.set(device.tokenHash, device);
  }

  /** Whether phones may add files now, how large, and whether the stream is on air (Session 54). */
  setUploadPolicy(policy: UploadPolicy): void {
    this.uploadPolicy = policy;
    this.uploads?.setPolicy(policy);
  }

  /** What the main process made of a file a phone added, and what the phone reads while it waits. */
  uploadOutcome(id: string, outcome: ArrivedOutcome): void {
    this.uploads?.outcome(id, outcome);
  }

  uploadNote(id: string, message: string): void {
    this.uploads?.note(id, message);
  }

  /** A message from the engine: kept, and sent on to every device on the feed. */
  engine(message: EngineMessage): void {
    const result = this.mirror.apply(message);
    if (result === 'resync') {
      this.host.resync();
      return;
    }
    if (result !== 'applied' && result !== 'word') return;
    const state = this.mirror.state;
    // The video on the screens taken off (or another put up): what is still being sent of it stops now.
    const live = liveVideoOf(state);
    for (const [res, { mediaId }] of this.liveOpen)
      if (mediaId !== live) {
        res.destroy();
        this.liveOpen.delete(res);
      }
    const text = JSON.stringify({ type: 'engine', message } satisfies ToDevice);
    // Each older page's projection, made once for this message (main/network/phone-lower-third-motion.ts).
    const compatibleText = new Map<OlderPhone, string>();
    for (const client of this.clients) {
      // Never the show to a page that only follows the chat.
      if (!client.device || !client.show) continue;
      const page = client.lowerThirdPage;
      if (page === 'current' || !state) {
        this.sendText(client, text);
        continue;
      }
      let projected = compatibleText.get(page);
      if (projected === undefined) {
        const compatible = engineForOlderPhone(message, state, page);
        projected =
          compatible === message
            ? text
            : JSON.stringify({ type: 'engine', message: compatible } satisfies ToDevice);
        compatibleText.set(page, projected);
      }
      this.sendText(client, projected);
    }
    this.clockAnswers.engineSaid(message);
  }

  /**
   * Lists a remote shows have changed; a stage display hears of the screens
   * changing too (which group is the stage's). `ids`: with 'presentations', those
   * that changed when Drashti names them (QA24-PHONE-C).
   */
  hint(what: NetworkChange, ids?: readonly string[]): void {
    const text = JSON.stringify({
      type: 'changed',
      what,
      ...(ids ? { ids: [...ids] } : {}),
    } satisfies ToDevice);
    for (const c of this.clients)
      if (c.device?.kind === 'remote' || (c.device?.kind === 'stage' && what === 'screens'))
        this.sendText(c, text);
  }

  /** A chat event (alpha.23): to each page of a device in the chat that follows it, and to no other. */
  chat(event: ChatEvent): void {
    const text = JSON.stringify({ type: 'chat', event } satisfies ToDevice);
    for (const c of this.clients) if (c.device && c.chat) this.sendText(c, text);
  }

  // ---- checks every request passes -------------------------------------------------------

  private addressAllowed(address: string): boolean {
    if (this.options?.refuseLoopback && isLoopback(address)) return false;
    return isLocalAddress(address);
  }

  /**
   * This computer's own addresses and names, read again every 5 s; `asked` names one it does not know: a private
   * address is read again at once (at most every NAMES_AGAIN_MS), as a phone scanning the code Phones redrew when this
   * computer moved to another network asks for its new address (alpha.28, the owner's 11 Dec "says unreachable").
   * A name (DNS rebinding) or a public address never reads them again early; the set is this computer's own either way.
   */
  private allowedNames(asked?: string): Set<string> {
    // Never the computer's own clock: put right as it joins that network, it went back, and the old set stood on.
    const now = steadyNow();
    const age = this.allowed ? now - this.allowed.at : Infinity;
    const again = asked !== undefined && isIP(asked) !== 0 && isLocalAddress(asked) && age > NAMES_AGAIN_MS;
    if (!this.allowed || age > 5000 || again)
      this.allowed = {
        names: allowedHostNames(
          this.host.interfaces?.() ?? localInterfaceAddresses(),
          this.options?.localName ?? null,
        ),
        at: now,
      };
    return this.allowed.names;
  }

  private port(): number {
    const address = this.server?.address();
    return typeof address === 'object' && address ? address.port : (this.options?.port ?? 0);
  }

  private securePort(): number {
    const address = this.secureServer?.address();
    return typeof address === 'object' && address ? address.port : (this.secure?.port ?? 0);
  }

  /** Which address a request came to: the secure one (alpha.28) or the plain one. */
  private scheme(req: IncomingMessage): 'https' | 'http' {
    return req.socket instanceof TLSSocket ? 'https' : 'http';
  }

  /** Why a request is refused before anything else, or null when it may go on. */
  private gate(req: IncomingMessage): { status: number; message: string } | null {
    const address = req.socket.remoteAddress ?? '';
    if (!this.addressAllowed(address))
      return { status: 403, message: 'Only devices on this local network can reach Drashti.' };
    const scheme = this.scheme(req);
    // Each listener's own port: a Host naming the other address's port is another address.
    const port = scheme === 'https' ? this.securePort() : this.port();
    if (
      !hostAllowed(req.headers.host, port, this.allowedNames(), scheme) &&
      !hostAllowed(req.headers.host, port, this.allowedNames(askedHost(req.headers.host)), scheme)
    )
      return { status: 421, message: 'Open Drashti by this computer’s own address.' };
    if (!originAllowed(req.headers.origin, req.headers.host, scheme))
      return { status: 403, message: 'Requests from other web pages are refused.' };
    return null;
  }

  // ---- HTTP -------------------------------------------------------------------------------

  private onRequest(req: IncomingMessage, res: ServerResponse): void {
    const refused = this.gate(req);
    if (refused) {
      this.json(res, refused.status, { ok: false, message: refused.message });
      return;
    }
    const address = req.socket.remoteAddress ?? '';
    // The API's paths are segments (an id may hold an encoded "/"); the pages' files are names only.
    if ((req.url ?? '').startsWith('/api/')) {
      const segments = apiSegments(req.url ?? '');
      if (!segments) {
        this.json(res, 400, { ok: false, message: 'Drashti does not serve that path.' });
        return;
      }
      const device = this.authenticate(req) ?? this.linked(req, segments);
      // A chat phone holds no paired place (security NET-2): the Chat QR is shown to the whole hall, so anyone may
      // pair chat phones; their feeds have a limit of their own (CHAT_FEEDS_MAX) and their requests wait as a
      // newcomer's do, so the show's Remote and Stage devices always keep their places.
      if (device && device.kind !== 'chat') this.protectConnection(req, device.id);
      else if (this.letIn && this.sockets.openFull(socketSeat(req.socket))) {
        this.capacityBusy();
        this.json(res, 503, { ok: false, message: PAIRED_SEATS_BUSY });
        return;
      }
      void this.api(req, res, segments, address);
      return;
    }
    const path = safeRequestPath(req.url ?? '');
    if (!path) {
      this.json(res, 400, { ok: false, message: 'Drashti does not serve that path.' });
      return;
    }
    if (!(this.files.has(path) ? this.pageFiles : this.perAddress).take(address)) {
      this.json(res, 429, { ok: false, message: 'Too many requests: wait a moment.' });
      return;
    }
    // Browser pages and their assets must still boot to read the saved pairing. Their API requests prove it.
    if (
      (path === '/' || path === '/pair') &&
      !req.headers.accept?.includes('text/html') &&
      this.sockets.openFull(socketSeat(req.socket))
    ) {
      this.capacityBusy();
      this.json(res, 503, { ok: false, message: PAIRED_SEATS_BUSY });
      return;
    }
    if (path === TRUST_PAGE || path === TRUST_CERTIFICATE || path === TRUST_CERTIFICATE_SAVED) {
      this.trust(req, res, path);
      return;
    }
    this.serveFile(req, res, path);
  }

  /**
   * The trust guide and the authority's certificate (alpha.28, trust-page.ts), on either address: public, the same
   * for everyone, and nothing of the show. Never a pairing code.
   */
  private trust(req: IncomingMessage, res: ServerResponse, path: string): void {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      this.json(res, 405, { ok: false, message: 'Only GET is served here.' });
      return;
    }
    const secure = this.secure && this.secureServer ? this.secure : null;
    if (path === TRUST_CERTIFICATE || path === TRUST_CERTIFICATE_SAVED) {
      if (!secure) {
        this.json(res, 404, { ok: false, message: 'There is no such page.' });
        return;
      }
      const body = trustCertificate(secure.authority);
      // An iPhone's Safari offers a certificate as a profile to install; Android keeps a plain download in Downloads.
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        ...(path === TRUST_CERTIFICATE
          ? { 'Content-Type': 'application/x-x509-ca-cert' }
          : {
              'Content-Type': 'application/octet-stream',
              'Content-Disposition': 'attachment; filename="drashti-phones.crt"',
            }),
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
      });
      res.end(body);
      return;
    }
    const host = parseAuthority(req.headers.host ?? '')?.host ?? null;
    const shown = host ? (host.includes(':') ? `[${host}]` : host) : null;
    const page = trustPage(
      secure?.authority ?? null,
      secure && shown ? `https://${shown}:${this.securePort()}` : null,
    );
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(page),
      'Cache-Control': 'no-store',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    });
    res.end(page);
  }

  /** A page taken out of Drashti: its one line, as 410 Gone, loading, running and following nothing (N13). */
  private gonePage(res: ServerResponse, line: string): void {
    const page =
      '<!doctype html>\n<html lang="en">\n<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      `<title>Drashti</title>\n<p>${line}</p>\n`;
    res.writeHead(410, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(page),
      'Cache-Control': 'no-store',
      'Content-Security-Policy':
        "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    });
    // A HEAD request's answer carries no body: Node's http leaves it out.
    res.end(page);
  }

  private serveFile(req: IncomingMessage, res: ServerResponse, path: string): void {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      this.json(res, 405, { ok: false, message: 'Only GET is served here.' });
      return;
    }
    const file = this.files.get(path);
    if (!file) {
      const gone = GONE_PAGES.get(path);
      if (gone === undefined) this.json(res, 404, { ok: false, message: 'There is no such page.' });
      else this.gonePage(res, gone);
      return;
    }
    const headers: Record<string, string | number> = {
      ...SECURITY_HEADERS,
      'Content-Type': file.type,
      'Content-Length': file.bytes,
      'Cache-Control': file.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (file.type.startsWith('text/html')) {
      const host = req.headers.host ?? '';
      // The feed at the page's own address: wss:// on the secure one (alpha.28), never ws:// there.
      const feed = this.scheme(req) === 'https' ? 'wss' : 'ws';
      headers['Content-Security-Policy'] =
        `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; ` +
        `font-src 'self' data:; connect-src 'self' ${feed}://${host}; object-src 'none'; base-uri 'none'; ` +
        `form-action 'none'; frame-ancestors 'none'`;
    }
    // Text goes gzipped to a phone that takes it (alpha.28, perf28 item 3), so its answer varies by that. A request for
    // part of a file is answered whole, as before, and never compressed.
    const varies = compressible(file.type);
    if (varies) headers['Vary'] = 'Accept-Encoding';
    if (varies && req.headers.range === undefined && acceptsGzip(req.headers['accept-encoding'])) {
      void this.sendGzipped(req, res, file, headers);
      return;
    }
    this.sendPage(req, res, file, headers);
  }

  /** The file gzipped, made once (page-gzip.ts); as it is when gzip would not make it smaller or could not be made. */
  private async sendGzipped(
    req: IncomingMessage,
    res: ServerResponse,
    file: WebFile,
    headers: Record<string, string | number>,
  ): Promise<void> {
    const pages = this.gzipPages;
    const body = await pages.get(file);
    if (pages !== this.gzipPages) {
      res.destroy();
      return;
    }
    if (res.destroyed) return;
    if (!body) {
      this.sendPage(req, res, file, headers);
      return;
    }
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': body.length });
    // A HEAD request's answer carries no body: its headers are the GET answer's.
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  }

  /** The file as it is, read from the disk as it is sent. */
  private sendPage(
    req: IncomingMessage,
    res: ServerResponse,
    file: WebFile,
    headers: Record<string, string | number>,
  ): void {
    // As many files open as connections, in all and for one address: a browser asks for one at a time on each. Somebody
    // asking for hundreds on one and reading none could else have the process hold as many open (alpha.31).
    const to = req.socket.remoteAddress ?? '';
    const its = [...this.sentFiles.values()].filter((f) => f.to === to).length;
    if (its >= SOCKET_LIMITS.perAddress || this.sentFiles.size >= SOCKET_LIMITS.total) {
      this.json(res, 503, { ok: false, message: 'Too many files at once: try again in a moment.' });
      return;
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(file.file);
    this.keepSent(stream, to);
    res.once('close', () => stream.destroy());
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  /**
   * A file opened to be sent, kept until it is shut: stop() destroys it and waits for its close. One opened once stop()
   * has begun is shut at once, and waited for all the same.
   */
  private keepSent(stream: ReadStream, to = ''): void {
    this.sentFiles.set(stream, {
      to,
      shut: new Promise<void>((resolve) => {
        stream.once('close', () => {
          this.sentFiles.delete(stream);
          resolve();
        });
      }),
    });
    if (this.stopping) stream.destroy();
  }

  private authenticate(req: IncomingMessage): DeviceAuth | null {
    const header = req.headers.authorization ?? '';
    const match = /^Bearer ([A-Za-z0-9_-]{20,200})$/u.exec(header.trim());
    if (!match?.[1]) return null;
    return this.devices.get(hashToken(match[1])) ?? null;
  }

  private async api(
    req: IncomingMessage,
    res: ServerResponse,
    segments: readonly string[],
    address: string,
  ): Promise<void> {
    try {
      if (!this.letIn) throw new HttpError(503, STOPPED_REFUSAL);
      if (segments.join('/') === 'api/v1/pair') {
        if (req.method !== 'POST') throw new HttpError(405, 'Pair with POST.');
        await this.pair(req, res, address);
        return;
      }
      const device = this.authenticate(req) ?? this.linked(req, segments);
      if (device) {
        // Kept while it is answered, so a stop or the device's removal can cut it off (a file's original, read as
        // a video plays, can take minutes).
        this.open.set(res, device.id);
        res.once('close', () => this.open.delete(res));
      }
      if (!device) {
        if (!this.perAddress.take(address)) throw new HttpError(429, 'Too many requests: wait a moment.');
        res.setHeader('WWW-Authenticate', 'Bearer');
        throw new HttpError(
          401,
          'This device is not paired with Drashti. Pair it again from Phones and tablets in Drashti.',
        );
      }
      const found = matchRoute(req.method ?? 'GET', segments);
      // A phone (alpha.23, QA23-PHONE-1, shared/phone-rule.ts): what it never asks for, refused here before its body is
      // read (what it still sends is dropped unread, as for a request too large) or this process answers it itself (a
      // file's original, an upload), and before its allowance is spent: a page still asking for what it may not never
      // makes its own Next wait (a23-review-phonetests). Pro Mode's own, and Simple Mode, the main process weighs.
      const never =
        found.found && device.kind === 'remote' && deviceMay(device.kind, found.route.op)
          ? phoneOpRefusal(found.route.op, false)
          : null;
      if (never !== null) {
        this.host.seen(device.id);
        // A body still coming (a file's piece of megabytes, say) is never waited for: the connection ends with the
        // answer, as for a request too large (the review's L2).
        if (req.headers['content-length'] !== undefined || req.headers['transfer-encoding'] !== undefined)
          res.setHeader('Connection', 'close');
        req.resume();
        throw new HttpError(403, never);
      }
      // A file's pieces count apart (Session 54): a phone sending one can still tap Next.
      const limit = isPiece(req.method, segments) ? this.pieces : this.perDevice;
      if (!limit.take(device.id)) throw new HttpError(429, 'Too many requests: slow down a little.');
      this.host.seen(device.id);
      if (!found.found)
        throw found.method
          ? new HttpError(405, 'That request takes another method.')
          : new HttpError(404, 'There is no such request.');
      const { route: r, params } = found;
      if (!deviceMay(device.kind, r.op))
        throw new HttpError(403, `A ${DEVICE_KIND_LABEL[device.kind]} device cannot do this.`);
      if (r.op === 'me') {
        this.json(res, 200, { ok: true, device: { name: device.name, kind: device.kind } });
        return;
      }
      if (r.op === 'state') {
        // With the run its revision is from (Session 53), as the feed's snapshot says it.
        this.json(res, 200, {
          ok: true,
          rev: this.mirror.rev,
          session: this.mirror.session,
          state: this.mirror.state,
        });
        return;
      }
      if (r.op === 'preview') {
        await this.preview(res, params['id'] ?? '');
        return;
      }
      // Files a phone adds (Session 54): taken here, in the network's own process.
      const upload = await uploadAnswer(this.uploads, r.op, req, device, params, () => readJson(req));
      if (upload) {
        this.json(res, upload.status, upload.body);
        return;
      }
      if (r.op === 'media.picture' || r.op === 'media.original') {
        await this.fullQuality(req, res, segments, params['id'] ?? '', device);
        return;
      }
      if (r.op === 'media.live') {
        await this.liveVideo(req, res, segments, params['id'] ?? '', device);
        return;
      }
      // A POST's JSON body, or a GET's query (strings only).
      const body =
        req.method === 'POST'
          ? await readJson(req, r.op === 'playlist.restore' ? MAX_PLAYLIST_RESTORE_BODY : MAX_BODY)
          : apiQuery(req.url ?? '');
      const args = r.args ? r.args(body, params) : {};
      const answer = await this.host.request({ deviceId: device.id, op: r.op, args, address });
      const reply = answer.body;
      if (
        r.op === 'presentation' &&
        args &&
        typeof args === 'object' &&
        'format' in args &&
        args.format === 'png' &&
        answer.status === 200 &&
        reply &&
        typeof reply === 'object' &&
        'picture' in reply
      ) {
        // A phone's picture of a deck's click: made a PNG here, never on Main's thread (C6's review, MEDIUM 1), and
        // never while the hall screens move (C18's review, LOW-2): an operator's Next as it is made comes first.
        if (!isCapturedPicture(reply.picture)) throw new Error('A captured picture was not whole.');
        const png = await pngOf(
          reply.picture,
          whileScreensMove(() => this.mirror.state),
        );
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'image/png',
          'Content-Length': png.byteLength,
          'Cache-Control': 'no-store',
        });
        res.end(png);
        return;
      }
      // A page of the Sabha flow (alpha.23): the PNG the main process read, only when it is one.
      if (r.op === 'flow.page' && answer.status === 200) {
        const page = flowPagePng(reply);
        if (!page) throw new Error('A page of the Sabha flow was not a PNG.');
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'image/png',
          'Content-Length': page.byteLength,
          'Cache-Control': 'no-store',
        });
        res.end(page);
        return;
      }
      this.json(res, answer.status, reply);
    } catch (error) {
      if (error instanceof HttpError) this.json(res, error.status, { ok: false, message: error.message });
      else {
        this.host.log('warn', `A network request failed: ${(error as Error).message}`);
        this.json(res, 500, { ok: false, message: COULD_NOT });
      }
    }
  }

  private async pair(req: IncomingMessage, res: ServerResponse, address: string): Promise<void> {
    if (!this.wrongCodes.allowed(address))
      throw new HttpError(429, 'Too many wrong codes. Wait a minute, then ask the operator for a new code.');
    const body = await readJson(req);
    const code = typeof body['code'] === 'string' ? body['code'].replace(/\s+/gu, '') : '';
    if (!/^\d{4,10}$/u.test(code)) {
      this.wrongCodes.failed(address);
      throw new HttpError(400, 'Type the code Drashti shows.');
    }
    const answer = await this.host.pair(code, address);
    if (!answer.ok) {
      if (answer.status === 403) this.wrongCodes.failed(address);
      throw new HttpError(answer.status, answer.message);
    }
    this.addDevice(answer.device);
    // Never a chat phone's (security NET-2), as for its later requests.
    if (answer.device.kind !== 'chat') this.protectConnection(req, answer.device.id);
    this.json(res, 200, {
      ok: true,
      token: answer.token,
      device: { name: answer.device.name, kind: answer.device.kind },
    });
  }

  private async preview(res: ServerResponse, mediaId: string): Promise<void> {
    if (!MEDIA_ID_PATTERN.test(mediaId)) throw new HttpError(404, 'There is no such media item.');
    const source = await this.host.mediaSource(mediaId);
    if (!source) throw new HttpError(404, 'There is no such media item.');
    const file = await this.previews?.get(mediaId, source);
    if (!file) throw new HttpError(503, 'No preview of that item yet.');
    // A phone that went away while its preview was made: no one to send it to, and no file to open. Its
    // answer's close has passed, so the listener below would never hear it (alpha.27).
    if (res.destroyed) return;
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=86400',
    });
    const stream = createReadStream(file);
    this.keepSent(stream);
    // A phone that stops reading part way closes the response; .pipe() would leave the file open (alpha.27).
    res.once('close', () => stream.destroy());
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  /**
   * A <video>'s request for a file's original (Session 54, D1), which cannot carry the token: the device its link
   * was made for, while that device is paired and the link is for this file and still works.
   */
  private linked(req: IncomingMessage, segments: readonly string[]): DeviceAuth | null {
    const what = segments[4];
    if (
      segments.length !== 5 ||
      (what !== 'original' && what !== 'live') ||
      req.headers.authorization !== undefined
    )
      return null;
    const ticket = apiQuery(req.url ?? '')['link'];
    // Each its own links (alpha.28, a28-phone-4k): a link to the video on the screens never opens a file's original.
    const links = what === 'live' ? this.media?.liveLinks : this.media?.links;
    const deviceId = ticket && links ? links.check(ticket, segments[3] ?? '') : null;
    return deviceId ? ([...this.devices.values()].find((d) => d.id === deviceId) ?? null) : null;
  }

  /** Full quality (Session 54, D1): a picture at a width, a file's original in pieces, or a link to it. */
  private async fullQuality(
    req: IncomingMessage,
    res: ServerResponse,
    segments: readonly string[],
    mediaId: string,
    device: DeviceAuth,
  ): Promise<void> {
    const media = this.media;
    if (!media || !MEDIA_ID_PATTERN.test(mediaId)) throw new HttpError(404, 'There is no such media item.');
    const what = segments[4];
    if (what === 'link') {
      if (!(await media.original(mediaId))) throw new HttpError(404, 'There is no such media item.');
      const { ticket, until } = media.links.make(device.id, mediaId);
      this.json(res, 200, {
        ok: true,
        url: `/api/v1/media/${encodeURIComponent(mediaId)}/original?link=${ticket}`,
        until: new Date(until).toISOString(),
      });
      return;
    }
    if (what === 'picture') {
      const picture = await media.picture(mediaId, apiQuery(req.url ?? '')['width']);
      if (picture === 'none') throw new HttpError(404, 'There is no such media item.');
      const sent =
        picture !== null &&
        (await sendFile(
          req,
          res,
          // A step made smaller is named by its file (the picture's version and step); the original by its own.
          {
            path: picture.file,
            type: picture.type,
            ...(picture.original ? {} : { tag: basename(picture.file) }),
          },
          SECURITY_HEADERS,
          (stream) => {
            this.keepSent(stream);
          },
        ));
      if (!sent) throw new HttpError(503, 'That picture is not ready yet: try again in a moment.');
      return;
    }
    const original = await media.original(mediaId);
    if (
      !original ||
      !(await sendFile(req, res, original, SECURITY_HEADERS, (stream) => {
        this.keepSent(stream);
      }))
    )
      throw new HttpError(404, 'There is no such media item.');
  }

  /**
   * The video on the screens, played on a phone or tablet from its own file (alpha.28, a28-phone-4k): a link to it made
   * for this device, or its pieces as it plays (HTTP Range), each only while it is the video on the screens (and not
   * under Black-out or the Wallpaper). A piece still being sent when it comes off is cut off then (engine()). At most
   * LIVE_PLACES devices play it at once, first come (the owner, 11 Dec, Q2: "Max 3 devices play it"): a device's own
   * further pieces are its one place; a fourth is refused (503) and its page keeps the still and asks again.
   */
  private async liveVideo(
    req: IncomingMessage,
    res: ServerResponse,
    segments: readonly string[],
    mediaId: string,
    device: DeviceAuth,
  ): Promise<void> {
    const media = this.media;
    if (!media || !MEDIA_ID_PATTERN.test(mediaId)) throw new HttpError(404, 'There is no such media item.');
    const notLive = () => new HttpError(404, NOT_LIVE);
    if (liveVideoOf(this.mirror.state) !== mediaId) throw notLive();
    const file = await media.liveVideo(mediaId);
    // Asked of the main process meanwhile: still the one up, as it is sent.
    if (!file || liveVideoOf(this.mirror.state) !== mediaId) throw notLive();
    if (segments[4] === 'live-link') {
      const { ticket, until } = media.liveLinks.make(device.id, mediaId);
      this.json(res, 200, {
        ok: true,
        url: `/api/v1/media/${encodeURIComponent(mediaId)}/live?link=${ticket}`,
        until: new Date(until).toISOString(),
      });
      return;
    }
    // Counted and taken with nothing awaited between: two devices asking at once never make a fourth place.
    const playing = new Set([...this.liveOpen.values()].map((o) => o.deviceId));
    if (!playing.has(device.id) && playing.size >= LIVE_PLACES) throw new HttpError(503, LIVE_FULL);
    this.liveOpen.set(res, { mediaId, deviceId: device.id });
    res.once('close', () => this.liveOpen.delete(res));
    if (
      !(await sendFile(req, res, file, SECURITY_HEADERS, (stream) => {
        this.keepSent(stream);
      }))
    )
      throw notLive();
  }

  private json(res: ServerResponse, status: number, body: unknown): void {
    if (res.headersSent) {
      res.end();
      return;
    }
    const text = JSON.stringify(body);
    res.writeHead(status, {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(text),
      'Cache-Control': 'no-store',
      // A request refused for its size is not read to the end: this connection is done.
      ...(status === 413 ? { Connection: 'close' } : {}),
    });
    res.end(text);
  }

  // ---- the feed (WebSocket) -------------------------------------------------------------

  private onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const refuse = (status: number, text: string) => {
      socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`, () =>
        socket.destroy(),
      );
    };
    socket.on('error', () => socket.destroy());
    const refused = this.gate(req);
    if (refused) {
      refuse(refused.status, refused.status === 421 ? 'Misdirected Request' : 'Forbidden');
      return;
    }
    if (safeRequestPath(req.url ?? '') !== FEED_PATH) {
      refuse(404, 'Not Found');
      return;
    }
    // No feed while Drashti is not let in (Session 54): nothing of the show reaches a phone.
    if (!this.letIn) {
      refuse(503, 'Service Unavailable');
      return;
    }
    const address = req.socket.remoteAddress ?? '';
    const close = () => socket.destroy();
    if (!this.wss || !this.feeds.add(socket, address, close)) {
      refuse(503, 'Service Unavailable');
      return;
    }
    socket.once('close', () => this.feeds.remove(socket, close));
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.onConnection(ws, address, socket, socketSeat(req.socket));
    });
  }

  private onConnection(ws: WebSocket, address: string, socket: Duplex, seat: string): void {
    const client: Client = {
      id: randomUUID(),
      ws,
      address,
      socket,
      seat,
      device: null,
      lowerThirdPage: 'alpha.17',
      show: false,
      chat: false,
      alive: true,
    };
    this.clients.add(client);
    // Closed without a word: "unauthorized" is what makes a phone forget its pairing, and this one may only be slow.
    const hello = setTimeout(() => {
      if (!client.device) ws.terminate();
    }, HELLO_WITHIN_MS);
    ws.on('message', (data, isBinary) => {
      if (isBinary || !this.feedMessages.take(client.id)) {
        ws.terminate();
        return;
      }
      let message: unknown;
      try {
        const bytes = Array.isArray(data)
          ? Buffer.concat(data)
          : Buffer.isBuffer(data)
            ? data
            : Buffer.from(data);
        message = JSON.parse(bytes.toString('utf8'));
      } catch {
        ws.terminate();
        return;
      }
      if (!deviceMessage(message)) {
        ws.terminate();
        return;
      }
      this.onFeedMessage(client, message, hello);
    });
    // Each ping is answered, and an answer never read waits in this process's memory: no page sends any, so a run of
    // them (or of pongs nobody asked for) ends the feed, as too many messages do.
    ws.on('ping', () => {
      if (!this.feedMessages.take(client.id)) ws.terminate();
    });
    ws.on('pong', () => {
      client.alive = true;
      if (!this.feedMessages.take(client.id)) ws.terminate();
    });
    ws.on('close', () => {
      clearTimeout(hello);
      this.feedMessages.forget(client.id);
      this.clients.delete(client);
      this.updateConnected();
    });
    ws.on('error', () => {
      ws.terminate();
    });
  }

  private onFeedMessage(client: Client, message: FromDevice, hello: NodeJS.Timeout): void {
    if (!this.letIn) {
      this.bye(client, 'stopped');
      return;
    }
    if (!client.device) {
      if (message.type !== 'hello' || typeof message.token !== 'string' || message.token.length > 200) {
        this.bye(client, 'unauthorized');
        return;
      }
      const device = this.devices.get(hashToken(message.token));
      if (!device) {
        this.bye(client, 'unauthorized');
        return;
      }
      // The show to a Remote and a Stage device; the chat (alpha.23) to a page that follows it, of a device in it (a
      // chat phone's always does).
      const show = device.kind === 'remote' || device.kind === 'stage';
      const chat =
        (CHAT_DEVICE_KINDS as readonly string[]).includes(device.kind) &&
        (device.kind === 'chat' || message.chat === true);
      if (!show && !chat) {
        this.bye(client, 'not-allowed');
        return;
      }
      // A feed that follows only the chat (review S6): one a device (a newer page takes over from an older one), and
      // at most so many, so the show's Remote and Stage devices always keep their seats.
      if (!show) {
        const others = [...this.clients].filter((c) => c !== client && c.device && !c.show);
        for (const older of others.filter((c) => c.device?.id === device.id)) this.bye(older, 'replaced');
        if (
          others.filter((c) => c.device && c.device.id !== device.id).length >=
          (this.options?.chatFeeds ?? CHAT_FEEDS_MAX)
        ) {
          this.bye(client, 'busy');
          return;
        }
      }
      clearTimeout(hello);
      client.device = device;
      client.show = show;
      client.chat = chat;
      this.sockets.protect(client.seat);
      const http = this.socketDevices.get(client.seat);
      this.socketDevices.delete(client.seat);
      http?.release();
      this.feeds.protect(client.socket);
      client.lowerThirdPage =
        message.lowerThirdMotions === PHONE_LOWER_THIRD_MOTIONS
          ? 'current'
          : message.lowerThirdMotions === ALPHA18_PHONE_LOWER_THIRD_MOTIONS
            ? 'alpha.18'
            : 'alpha.17';
      this.send(client, { type: 'welcome', device: { name: device.name, kind: device.kind } });
      this.sendSnapshot(client);
      this.host.seen(device.id);
      this.updateConnected();
      return;
    }
    if (message.type === 'clock' && typeof message.t0 === 'number' && Number.isFinite(message.t0)) {
      const { t0 } = message;
      this.clockAnswers.ask(() => {
        const { clockSet } = this.mirror;
        this.send(client, {
          type: 'clock',
          t0,
          server: this.clockAnswers.now(),
          ...(clockSet && { clockSet }),
        });
      });
      return;
    }
    if (message.type === 'resync') this.sendSnapshot(client);
  }

  private sendSnapshot(client: Client): void {
    const state = this.mirror.state;
    if (!state || !client.show) return;
    const message: EngineMessage = {
      kind: 'snapshot',
      version: ENGINE_STATE_VERSION,
      rev: this.mirror.rev,
      state,
      sentAt: this.clockAnswers.now(),
      // The run it is from (Session 53), as the engine's own pages and a node's link have it: a page left open
      // while Drashti restarted takes the new run's state at once, though its revisions started again from 0.
      session: this.mirror.session,
      ...(this.mirror.clockSet && { clockSet: this.mirror.clockSet }),
    };
    this.send(client, {
      type: 'engine',
      message:
        client.lowerThirdPage === 'current'
          ? message
          : engineForOlderPhone(message, state, client.lowerThirdPage),
    });
  }

  private send(client: Client, message: ToDevice): void {
    this.sendText(client, JSON.stringify(message));
  }

  /** Send, unless the device has fallen too far behind (a phone on slow Wi-Fi): then it reconnects. */
  private sendText(client: Client, text: string): void {
    if (client.ws.readyState !== client.ws.OPEN) return;
    if (client.ws.bufferedAmount > MAX_BUFFERED) {
      this.bye(client, 'too-slow');
      return;
    }
    client.ws.send(text);
  }

  private bye(client: Client, reason: ByeReason): void {
    try {
      if (client.ws.readyState === client.ws.OPEN) {
        client.ws.send(JSON.stringify({ type: 'bye', reason } satisfies ToDevice));
        client.ws.close(4000, reason);
      }
    } catch {
      // Closing anyway.
    }
    setTimeout(() => {
      client.ws.terminate();
    }, 1000).unref();
    if (client.device) {
      client.device = null;
      this.updateConnected();
    }
  }

  private beat(): void {
    for (const c of this.clients) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      try {
        c.ws.ping();
      } catch {
        c.ws.terminate();
      }
    }
  }

  private updateConnected(): void {
    const ids = [...new Set([...this.clients].flatMap((c) => (c.device ? [c.device.id] : [])))].sort();
    const key = ids.join(',');
    if (key === this.lastConnected) return;
    this.lastConnected = key;
    this.host.connected(ids);
  }
}
