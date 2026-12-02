import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { App, BrowserWindow, DownloadItem, Session, WebContents } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { applyStreamSessionSecurity } from '../stream/program-window';
import { installElectronHardening } from './electron-hardening';
import { isAppUrl } from './navigation';
import { applySessionSecurity } from './security';

vi.mock('electron', () => ({
  app: { isPackaged: false },
  BrowserWindow: { getAllWindows: (): BrowserWindow[] => [] },
}));

/*
 * A download nobody asked for (security ELEC-4): left to Electron, it opens a Save dialog over the show. Every session
 * refuses it from the moment it is made, whichever page or address it comes from, and still does once Main has given
 * that session's pages their own grants. The display copies' Session decides its own (pictures/display-blob-file.test.ts);
 * the printing window's refuses every one of its own as well (manual-print.test.ts).
 */

const ROOT = 'file:///app/out/renderer/';
const own = (url: string) => isAppUrl(url, { rendererDir: '/app/out/renderer' });
const page = (name: string, id: number) =>
  ({ id, getURL: () => `${ROOT}${name}.html` }) as unknown as WebContents;
// Built from words at run time.
const away = `https://${['downloads', 'example'].join('.')}/${['setup', 'exe'].join('.')}`;

/** A session as Electron makes it, with the fail-closed defaults every session gets (installElectronHardening). */
function made(): Session & EventEmitter {
  const app = new EventEmitter();
  installElectronHardening(app as unknown as App);
  const session = Object.assign(new EventEmitter(), {
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
    setDevicePermissionHandler: vi.fn(),
    setDisplayMediaRequestHandler: vi.fn(),
  }) as unknown as Session & EventEmitter;
  app.emit('session-created', session);
  return session;
}

/** One download asked of `session` by `sender`: whether it was refused (so Electron never asks where to save it). */
function refused(session: EventEmitter, url: string, sender: WebContents | undefined): boolean {
  const preventDefault = vi.fn();
  const item = {
    getURL: () => url,
    getURLChain: () => [url],
    getTotalBytes: () => 257,
    getReceivedBytes: () => 0,
    setSavePath: vi.fn(),
    cancel: vi.fn(),
  } as unknown as DownloadItem;
  session.emit('will-download', { preventDefault }, item, sender);
  return preventDefault.mock.calls.length > 0;
}

const sessions: [string, () => EventEmitter][] = [
  ['a session as it is made (the default, the audio player’s, the stream’s, every other)', made],
  [
    'the default session, once Main has given its pages their grants',
    () => {
      const session = made();
      applySessionSecurity(session, {
        isOwnPage: own,
        isOperator: () => true,
        mayCapture: () => true,
        cameraPage: () => 'operator',
      });
      return session;
    },
  ],
  [
    'the audio player’s session, once Main has given it its grant',
    () => {
      const session = made();
      applySessionSecurity(session, { isOwnPage: own, isAudioPlayer: () => true });
      return session;
    },
  ],
  [
    'the stream’s session, once Main has given it its rules',
    () => {
      const session = made();
      applyStreamSessionSecurity(session, { isOwnPage: own, isProgram: () => true });
      return session;
    },
  ],
];

const downloads: [string, () => string, WebContents | undefined][] = [
  ['an address on the web, from the operator window', () => away, page('index', 1)],
  ['a file of its own, from an output', () => `${ROOT}assets/picture.png`, page('output', 2)],
  ['a Blob, from the audio player', () => `blob:file:///${randomUUID()}`, page('audio', 3)],
  [
    'words, from the stream’s page',
    () => `data:text/plain,${['placeholder', 'words'].join('%20')}`,
    page('program', 4),
  ],
  ['with no page that asked', () => away, undefined],
];

describe.each(sessions)('%s', (_name, make) => {
  it.each(downloads)('refuses a download nobody asked for: %s', (_title, url, sender) => {
    expect(refused(make(), url(), sender)).toBe(true);
  });
});
