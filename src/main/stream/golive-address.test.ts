import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamProfile } from '../../shared/stream/stream';
import { keyInAddress } from '../../shared/stream/stream-schema';
import { openDatabase } from '../db/base/database';
import { StreamProfileRepo } from '../db/show/stream-profiles';
import { NO_SECURE_STORAGE, type SecureStorage, StreamKeyStore } from './key-store';
import { StreamService, type StreamServiceDeps } from './stream-service';
import { connectionArgs } from './worker/pipeline';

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
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/**
 * A stream service whose active profile is `profile` (kept in `profiles`: as it is, unless given), every key saved,
 * and a worker that only records.
 */
function serviceFor(
  profile: StreamProfile,
  profiles: Pick<StreamProfileRepo, 'get' | 'list'> = { get: () => profile, list: () => [profile] },
) {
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
    profiles,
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
  return { stream, sent, keys };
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

/*
 * A key the operator moves out of a saved address into Stream key (hardening's SEC-2 notice, the lead's N08): Move
 * only changes the form (StreamSettings.tsx), and Save key saves the key alone. With the form left unsaved, the saved
 * address still ended with the key, and going live sent it twice (address/key, then the key as its play path): a
 * visible Go Live failure. The address is saved without it with the key.
 */
describe('a key moved out of a saved address into Stream key, the form left unsaved (N08)', () => {
  // Put together here so no key-shaped text is kept in the repository (the secret scan).
  const KEY = ['placeholder', 'pasted', 'key'].join('-');
  const OWN = 'rtmps://a.rtmps.youtube.com/live2';
  const OTHER = 'rtmp://127.0.0.1:1935/live2';

  /** The profile saved with `end` (the key) ending its own address, or another place's, and its service. */
  function savedWithKey(on: 'own' | 'other', end = `/${KEY}`) {
    const db = openDatabase(':memory:');
    const repo = new StreamProfileRepo(db, () => true);
    const id = repo.create({
      name: 'Placeholder profile',
      url: on === 'own' ? `${OWN}${end}` : OWN,
      preset: 'good',
      camera: null,
      sound: null,
      soundDelayMs: 0,
      mixOwnSound: false,
      more: [{ url: on === 'other' ? `${OTHER}${end}` : OTHER }],
    });
    const profile = repo.get(id);
    if (!profile) throw new Error('the profile was not saved');
    return { db, repo, profile, ...serviceFor(profile, repo) };
  }

  /** How many times each place's FFmpeg is given the key, in what going live sent: the profile's own first. */
  function keyTimes(sent: readonly unknown[]): number[] {
    const live = sent.find((m) => (m as { type?: string }).type === 'live') as
      { url: string; key: string; more: { url: string; key: string }[] } | undefined;
    if (!live) return [];
    const times = (c: { url: string; key: string }) =>
      connectionArgs(c.url, c.key, null).filter((a) => a.includes(KEY)).length;
    return [live, ...live.more].map(times);
  }

  it('sends the key once, moved from the profile’s own address or another place’s', () => {
    for (const on of ['own', 'other'] as const) {
      const { db, repo, profile, stream, sent } = savedWithKey(on);
      // Move: the key the saved address ends with, into its place's Stream key field; then only Save key.
      const place = on === 'own' ? undefined : profile.more[0]?.id;
      const found = keyInAddress(on === 'own' ? profile.url : (profile.more[0]?.url ?? ''));
      expect(found?.key, on).toBe(KEY);
      expect(stream.setKey(profile.id, found?.key, place), on).toMatchObject({ ok: true });
      expect(stream.goLive(), on).toMatchObject({ ok: true });
      expect(keyTimes(sent), on).toEqual(on === 'own' ? [1, 0] : [0, 1]);
      // Saved: each address without the key, the other place still itself (its id kept, and with it its key).
      expect(repo.get(profile.id), on).toMatchObject({
        url: OWN,
        more: [{ id: profile.more[0]?.id, url: OTHER }],
      });
      stream.end();
      stream.close();
      db.close();
    }
  });

  it('leaves the saved address as it is when the key saved is not the one it ends with', () => {
    const { db, repo, profile, stream } = savedWithKey('own');
    const typed = ['placeholder', 'other', 'typed', 'key'].join('-');
    expect(stream.setKey(profile.id, typed)).toMatchObject({ ok: true });
    expect(repo.get(profile.id)?.url).toBe(`${OWN}/${KEY}`);
    stream.close();
    db.close();
  });

  it('leaves the saved address as it is when the key is only inside it, not its end (review3’s N1)', () => {
    for (const end of [`/${KEY}/x`, `/${KEY}x`]) {
      const { db, repo, profile, stream } = savedWithKey('own', end);
      expect(stream.setKey(profile.id, KEY), end).toMatchObject({ ok: true });
      expect(repo.get(profile.id)?.url, end).toBe(`${OWN}${end}`);
      stream.close();
      db.close();
    }
  });

  /*
   * On air or recording, where the profile in use goes stays as it is (saveProfile's rule), so the address
   * cannot be saved without the key then (review3's S1). Nor is the key saved alone, as before N08: Save key
   * says why, as Save profile does, and saves both once the stream has ended.
   */
  it('on air, saves neither key nor address and says why, then both once the stream has ended', () => {
    for (const on of ['own', 'other'] as const) {
      const { db, repo, profile, stream, sent, keys } = savedWithKey(on);
      const place = on === 'own' ? undefined : profile.more[0]?.id;
      const keyId = place ?? profile.id;
      expect(stream.goLive(), on).toMatchObject({ ok: true });
      expect(stream.setKey(profile.id, KEY, place), on).toEqual({
        ok: false,
        message: 'End the stream and stop recording before changing where it goes or its preset.',
      });
      expect(keys.get(keyId), on).toBe('made-up');
      expect(repo.get(profile.id), on).toMatchObject({
        url: on === 'own' ? `${OWN}/${KEY}` : OWN,
        more: [{ url: on === 'other' ? `${OTHER}/${KEY}` : OTHER }],
      });
      expect(stream.end(), on).toMatchObject({ ok: true });
      expect(stream.setKey(profile.id, KEY, place), on).toMatchObject({ ok: true });
      expect(keys.get(keyId), on).toBe(KEY);
      expect(repo.get(profile.id), on).toMatchObject({ url: OWN, more: [{ url: OTHER }] });
      // The next Go Live sends the key once.
      sent.splice(0);
      expect(stream.goLive(), on).toMatchObject({ ok: true });
      expect(keyTimes(sent), on).toEqual(on === 'own' ? [1, 0] : [0, 1]);
      stream.end();
      stream.close();
      db.close();
    }
  });

  /** A profile saved with only its own address, `url`, as an earlier Drashti may have kept it. */
  function savedAt(url: string) {
    const db = openDatabase(':memory:');
    const repo = new StreamProfileRepo(db, () => true);
    const id = repo.create({
      name: 'Placeholder profile',
      url,
      preset: 'good',
      camera: null,
      sound: null,
      soundDelayMs: 0,
      mixOwnSound: false,
      more: [],
    });
    const profile = repo.get(id);
    if (!profile) throw new Error('the profile was not saved');
    return { db, repo, profile };
  }

  /*
   * Off air, a refusal or a failure in saving the address saves nothing, the key included (hardening's and
   * review3's NIT on S1): the key was kept while Save key said it was not.
   */
  it('saves no key when a profile saved before Session 28 (Facebook over rtmp://) cannot be kept', () => {
    const FACEBOOK = 'rtmp://live-api-s.facebook.com:80/rtmp';
    const { db, repo, profile } = savedAt(`${FACEBOOK}/${KEY}`);
    const { stream, keys } = serviceFor(profile, repo);
    expect(stream.setKey(profile.id, KEY)).toMatchObject({ ok: false });
    expect(keys.get(profile.id)).toBe('made-up');
    expect(repo.get(profile.id)?.url).toBe(`${FACEBOOK}/${KEY}`);
    stream.close();
    db.close();
  });

  it('saves no key when saving the address throws (the database)', () => {
    const { db, repo, profile } = savedAt(`${OWN}/${KEY}`);
    const failing = {
      get: (id: string) => repo.get(id),
      list: () => repo.list(),
      update: () => {
        throw new Error('placeholder database failure');
      },
      together: <T>(work: () => T) => repo.together(work),
    };
    const { stream, keys } = serviceFor(profile, failing);
    expect(() => stream.setKey(profile.id, KEY)).toThrow('placeholder database failure');
    expect(keys.get(profile.id)).toBe('made-up');
    expect(repo.get(profile.id)?.url).toBe(`${OWN}/${KEY}`);
    stream.close();
    db.close();
  });

  /*
   * The other way round (Codex upgrade27c's UP-MUST-1): the address was saved without the key, and then the key store
   * refused (no secure storage, or its encryption failing) or failed to write (a full disk). The key was then in
   * neither: the address no longer ended with it, and the store kept none (a key only ever in the address, as Move
   * offers it) or the one before. Now both stay as they were, and Save key works once the store does.
   */
  function storeFailing(how: 'unavailable' | 'refused' | 'full disk', keys: StreamKeyStore) {
    if (how === 'unavailable') return vi.spyOn(storage, 'isEncryptionAvailable').mockReturnValue(false);
    if (how === 'refused')
      return vi.spyOn(storage, 'encryptString').mockImplementation(() => {
        throw new Error('placeholder encryption failure');
      });
    return vi.spyOn(keys, 'set').mockImplementation(() => {
      throw Object.assign(new Error('placeholder full disk'), { code: 'ENOSPC' });
    });
  }

  it.each(
    (['own', 'other'] as const).flatMap((on) =>
      (['unavailable', 'refused', 'full disk'] as const).map((how) => ({ on, how })),
    ),
  )('keeps the saved address and key when the key store fails after it: $how ($on)', ({ on, how }) => {
    for (const had of ['none', 'older'] as const) {
      const { db, repo, profile, stream, sent, keys } = savedWithKey(on);
      const place = on === 'own' ? undefined : profile.more[0]?.id;
      const keyId = place ?? profile.id;
      if (had === 'none') keys.remove(keyId);
      const before = repo.get(profile.id);
      const failure = storeFailing(how, keys);
      try {
        if (how === 'full disk')
          expect(() => stream.setKey(profile.id, KEY, place), had).toThrow('placeholder full disk');
        else
          expect(stream.setKey(profile.id, KEY, place), had).toEqual({
            ok: false,
            message: NO_SECURE_STORAGE,
          });
        expect(repo.get(profile.id), had).toEqual(before);
        failure.mockRestore();
        expect(keys.get(keyId), had).toBe(had === 'none' ? null : 'made-up');
        // Once the store works: both saved, and the next Go Live sends the key once.
        expect(stream.setKey(profile.id, KEY, place), had).toMatchObject({ ok: true });
        expect(keys.get(keyId), had).toBe(KEY);
        expect(repo.get(profile.id), had).toMatchObject({ url: OWN, more: [{ url: OTHER }] });
        expect(stream.goLive(), had).toMatchObject({ ok: true });
        expect(keyTimes(sent), had).toEqual(on === 'own' ? [1, 0] : [0, 1]);
        stream.end();
      } finally {
        failure.mockRestore();
        stream.close();
        db.close();
      }
    }
  });
});
