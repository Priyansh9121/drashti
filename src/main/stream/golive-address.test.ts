import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamProfile } from '../../shared/stream';
import { type SecureStorage, StreamKeyStore } from './key-store';
import { StreamService, type StreamServiceDeps } from './stream-service';

/*
 * Going live checks every address again as Stream settings check one typed in (security PROC-1): the library's
 * addresses may come from a restored backup made elsewhere, so one that is not rtmp:// or rtmps:// (a file:, say)
 * is said plainly and nothing starts. A made-up key, this computer only; nothing goes live.
 */

vi.mock('electron', () => ({
  dialog: {},
  MessageChannelMain: class {
    port1 = Object.assign(new EventEmitter(), { close: vi.fn(), start: vi.fn() });
    port2 = {};
  },
}));

const storage: SecureStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s),
  decryptString: (b) => b.toString(),
};

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-golive-address-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** A stream service whose active profile is `profile`, every key saved, and a worker that only records. */
function serviceFor(profile: StreamProfile) {
  const keys = new StreamKeyStore(join(dir, 'stream-keys.json'), storage);
  for (const id of [profile.id, ...profile.more.map((d) => d.id)]) keys.set(id, 'made-up');
  const sent: unknown[] = [];
  // The stream's page going live opens: a stand-in window.
  const webContents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    postMessage: vi.fn(),
    send: vi.fn(),
  });
  const program = Object.assign(new EventEmitter(), {
    webContents,
    isDestroyed: () => false,
    getContentSize: () => [1920, 1080],
    destroy: vi.fn(),
  });
  const stream = new StreamService({
    createProgram: vi.fn(() => program),
    platform: 'darwin',
    mediaAccess: () => 'granted',
    askMediaAccess: vi.fn(() => Promise.resolve(true)),
    fakeDevices: false,
    profiles: { get: () => profile, list: () => [profile] },
    settings: { get: (key: string) => (key === 'stream.profileId' ? profile.id : undefined), set: vi.fn() },
    screens: { streamGroup: () => 'stream' },
    keys,
    ffmpegPath: () => join(dir, 'ffmpeg'),
    spawnWorker: () => ({
      send: (m: unknown) => sent.push(m),
      onMessage: vi.fn(),
      onExit: vi.fn(),
      kill: vi.fn(),
    }),
    stateFile: join(dir, 'stream-state.json'),
    sendToOperator: vi.fn(),
    screensChanged: vi.fn(),
    notice: vi.fn(),
    now: Date.now,
    log: vi.fn(),
  } as unknown as StreamServiceDeps);
  return { stream, sent };
}

function profileWith(url: string, more: string[] = []): StreamProfile {
  return {
    id: 'test-profile',
    name: 'Placeholder profile',
    url,
    preset: 'good',
    camera: null,
    sound: null,
    soundDelayMs: 0,
    mixOwnSound: false,
    hasKey: true,
    more: more.map((u, i) => ({ id: `place-${String(i + 1)}`, url: u, hasKey: true })),
  };
}

describe('going live with the library’s addresses (security PROC-1)', () => {
  it('starts nothing when the profile’s address, or another place’s, is no stream address, and says which', () => {
    for (const profile of [
      profileWith(`file://${join(dir, 'written.flv')}`),
      profileWith('rtmps://a.rtmps.youtube.com/live2', ['http://127.0.0.1:1/live']),
    ]) {
      const { stream, sent } = serviceFor(profile);
      const r = stream.goLive();
      expect(r).toMatchObject({ ok: false });
      expect(r.ok ? '' : r.message).toContain('has an address Drashti does not stream to');
      expect(sent).toEqual([]);
      stream.close();
    }
  });

  it('still goes live to rtmp:// and rtmps:// addresses', () => {
    const { stream, sent } = serviceFor(
      profileWith('rtmps://a.rtmps.youtube.com/live2', ['rtmp://127.0.0.1:1935/live2']),
    );
    expect(stream.goLive()).toMatchObject({ ok: true });
    expect(sent).toContainEqual(
      expect.objectContaining({ type: 'live', url: 'rtmps://a.rtmps.youtube.com/live2' }),
    );
    stream.end();
    stream.close();
  });
});
