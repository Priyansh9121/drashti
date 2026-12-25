import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type SecureStorage, StreamKeyStore } from '../../stream/key-store';
import { StreamService, type StreamServiceDeps } from '../../stream/stream-service';
import { type Db, openDatabase } from '../base/database';
import { SettingsRepo } from '../base/settings';
import { StreamProfileRepo } from '../show/stream-profiles';
import { ThemeRepo } from './themes';

/*
 * Two things made with a choice that names them (pairsafe27 NIT-1): a new stream profile and the profile in use, the
 * default theme and the library's mark of it.
 * Each is one transaction, so the choice's write refused (a full drive, a busy library) leaves no new row behind,
 * and the next try makes one, never a second. The refusal is the library's own: a trigger that refuses that one
 * key's write in app_meta. Placeholder names, bytes and addresses only; nothing goes live.
 */

vi.mock('electron', () => ({
  dialog: {},
  MessageChannelMain: class {
    port1 = Object.assign(new EventEmitter(), { close: vi.fn(), start: vi.fn() });
    port2 = {};
  },
}));

/** The library refuses every write of `key` in app_meta, as a full drive would; the way to let it go again. */
function refuse(db: Db, key: string): () => void {
  db.exec(`
    CREATE TRIGGER refuse_choice_insert BEFORE INSERT ON app_meta WHEN NEW.key = '${key}'
      BEGIN SELECT RAISE(ABORT, 'choice refused'); END;
    CREATE TRIGGER refuse_choice_update BEFORE UPDATE ON app_meta WHEN NEW.key = '${key}'
      BEGIN SELECT RAISE(ABORT, 'choice refused'); END;
  `);
  return () => {
    db.exec('DROP TRIGGER refuse_choice_insert; DROP TRIGGER refuse_choice_update;');
  };
}

/** A stand-in for this computer's secure storage: no key is saved in these rows. */
const storage: SecureStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s),
  decryptString: (b) => b.toString(),
};

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-made-with-choice-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('the default theme and its mark (themes.ts defaultId)', () => {
  it('is not made when its mark cannot be kept, and the next try makes one', () => {
    const db = openDatabase(':memory:');
    const themes = new ThemeRepo(db);
    const allow = refuse(db, 'theme.default');
    expect(() => themes.defaultId()).toThrow(/choice refused/);
    expect(themes.list()).toEqual([]);
    allow();
    const id = themes.defaultId();
    expect(themes.list().map((t) => t.id)).toEqual([id]);
    expect(themes.defaultId()).toBe(id);
  });
});

describe('a new stream profile and the profile in use (stream-service.ts saveProfile)', () => {
  function service(db: Db): StreamService {
    const keys = new StreamKeyStore(join(dir, 'stream-keys.json'), storage);
    return new StreamService({
      platform: 'darwin',
      mediaAccess: () => 'granted',
      askMediaAccess: vi.fn(() => Promise.resolve(true)),
      fakeDevices: false,
      profiles: new StreamProfileRepo(db, (id) => keys.has(id)),
      settings: new SettingsRepo(db),
      screens: { streamGroup: () => 'stream' },
      keys,
      ffmpegPath: () => join(dir, 'ffmpeg'),
      stateFile: join(dir, 'stream-state.json'),
      sendToOperator: vi.fn(),
      screensChanged: vi.fn(),
      notice: vi.fn(),
      now: Date.now,
      log: vi.fn(),
    } as unknown as StreamServiceDeps);
  }
  const input = {
    name: 'Placeholder second profile',
    url: 'rtmp://127.0.0.1/live',
    preset: 'good',
    camera: null,
    sound: null,
    soundDelayMs: 0,
    mixOwnSound: false,
  };
  const names = (db: Db): string[] => new StreamProfileRepo(db).list().map((p) => p.name);

  it('is not made when it cannot be the one in use, and the next save makes one', () => {
    const db = openDatabase(':memory:');
    const stream = service(db);
    const before = names(db);
    expect(before).toHaveLength(1);
    const allow = refuse(db, 'setting.stream.profileId');
    expect(() => stream.saveProfile(null, input)).toThrow(/choice refused/);
    expect(names(db)).toEqual(before);
    allow();
    expect(stream.saveProfile(null, input)).toMatchObject({ ok: true });
    expect(names(db)).toEqual([...before, 'Placeholder second profile']);
    expect(stream.activeProfile().name).toBe('Placeholder second profile');
  });
});
