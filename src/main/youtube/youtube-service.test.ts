import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  googleStandIn,
  STANDIN_CHANNEL,
  STANDIN_CLIENT_ID,
  STANDIN_CLIENT_SECRET,
  type GoogleStandIn,
} from '../../../tests/youtube-standin';
import type { StreamStatus } from '../../shared/stream/stream';
import {
  YOUTUBE_KEY_STILL_GOES,
  YOUTUBE_WORDS,
  type YouTubeResult,
  type YouTubeStatus,
} from '../../shared/stream/youtube';
import { openDatabase, type Db } from '../db/base/database';
import { SettingsRepo } from '../db/base/settings';
import { StreamProfileRepo } from '../db/show/stream-profiles';
import { endStream } from '../stream/end-stream';
import { keptBy, NO_SECURE_STORAGE, type SecureStorage, StreamKeyStore } from '../stream/key-store';
import { StreamService, type StreamServiceDeps } from '../stream/stream-service';
import {
  GOOGLE_ENDPOINTS,
  nodeGoogleTransport,
  standInEndpoints,
  type GoogleTransport,
} from './google-transport';
import { STATE_FIRST_MS, STATE_LIVE_MS, STATE_UNTIL_LIVE_MS, YouTubeService } from './youtube-service';

vi.mock('electron', () => ({
  dialog: {},
  MessageChannelMain: class {
    port1 = Object.assign(new EventEmitter(), { close: vi.fn(), start: vi.fn() });
    port2 = {};
  },
}));

/*
 * Scheduling a YouTube stream from Drashti (x31), as the main process keeps it, against the tests' stand-in for Google
 * on 127.0.0.1 and the stream service itself (its profiles and key store in a library in memory). Made-up clients,
 * tokens and keys only.
 */

const LISTENER = 'rtmp://127.0.0.1:1935/live2';

/** A stand-in for safeStorage: reversible, and never the plain text on disk. */
const fakeStorage = (available = true): SecureStorage => ({
  isEncryptionAvailable: () => available,
  encryptString: (s) => Buffer.from([...Buffer.from(s, 'utf8')].map((b) => b ^ 0x5a)),
  decryptString: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString('utf8'),
});

/**
 * Each wait below is for a round trip to the stand-in on this computer: 10 s, not vi.waitFor's own 1 s. A loaded Mac
 * took 3.3 s over one sign-in, and the wait ran out with the answer still on its way. The test's own limit is 20 s.
 */
const ROUND_TRIP = { timeout: 10_000 };

let dir: string;
let db: Db;
let standIn: GoogleStandIn;
/** The services made in this test, and the work still running for them: each browser visit and each sign-in's answer. */
const services: YouTubeService[] = [];
const running: Promise<unknown>[] = [];

/** Waits until nothing is left running, each answer's own next steps included. */
async function settled(): Promise<void> {
  for (;;) {
    await new Promise((done) => setImmediate(done));
    const left = running.splice(0);
    if (left.length === 0) return;
    await Promise.allSettled(left);
  }
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-youtube-'));
  db = openDatabase(':memory:');
  standIn = await googleStandIn({ ingestion: LISTENER });
});
afterEach(async () => {
  // A sign-in still running when its test ended (a test that failed during it) is cancelled, and its answer waited
  // for, before the stand-in and the library close. A late answer writing to a closed library was an unhandled error,
  // and an unhandled error fails the whole unit run.
  for (const youtube of services.splice(0)) youtube.cancelSignIn();
  await settled();
  await standIn.close();
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

interface Made {
  youtube: YouTubeService;
  stream: StreamService;
  keys: StreamKeyStore;
  /** The sign-in's own key store (youtube-sign-in.json). */
  secrets: StreamKeyStore;
  /** Each profiles version the windows were told, and whether a database transaction was open then. */
  told: { version: number; inTransaction: boolean }[];
  logs: string[];
  statuses: YouTubeStatus[];
  opened: string[];
  /** Pretend the stream is on air or recording. */
  onAir(on: boolean): void;
  /** Run the timer set last (YouTube's state while on air), with how long it was set for. */
  timers: { run: () => void; ms: number }[];
}

function make(
  options: {
    storage?: SecureStorage;
    /** The stream keys' own secure storage. */
    keyStorage?: SecureStorage;
    transport?: GoogleTransport;
    real?: boolean;
    /** The person never finishes in the browser. */
    away?: boolean;
  } = {},
): Made {
  const settings = new SettingsRepo(db);
  // As Drashti makes it: a key saved in a library transaction counts once the library kept it (ytsafe27).
  const keys = new StreamKeyStore(
    join(dir, 'stream-keys.json'),
    options.keyStorage ?? fakeStorage(),
    false,
    NO_SECURE_STORAGE,
    keptBy(settings),
  );
  const told: Made['told'] = [];
  const stream = new StreamService({
    profiles: new StreamProfileRepo(db, (id) => keys.has(id)),
    keys,
    settings,
    screens: { streamGroup: () => null, ensureStreamGroup: vi.fn() },
    sendToOperator: vi.fn(),
    platform: 'darwin',
    mediaAccess: () => 'granted',
    askMediaAccess: () => Promise.resolve(true),
    fakeDevices: true,
    ffmpegPath: () => null,
    now: Date.now,
    log: vi.fn(),
    statusChanged: (s: StreamStatus) => {
      told.push({ version: s.profilesVersion, inTransaction: db.inTransaction });
    },
  } as unknown as StreamServiceDeps);
  let on = false;
  const logs: string[] = [];
  const statuses: YouTubeStatus[] = [];
  const opened: string[] = [];
  const timers: { run: () => void; ms: number }[] = [];
  const secrets = new StreamKeyStore(
    join(dir, 'youtube-sign-in.json'),
    options.storage ?? fakeStorage(),
    false,
    YOUTUBE_WORDS.noStorage,
  );
  const youtube = new YouTubeService({
    secrets,
    settings,
    stream: {
      profilesView: () => stream.profilesView(),
      inUse: () => on,
      saveProfile: (id, input) => stream.saveProfile(id, input),
      setKey: (id, key) => stream.setKey(id, key),
      together: (work) => stream.together(work),
    },
    call: {
      transport: options.transport ?? nodeGoogleTransport,
      onlyThisComputer: true,
      warn: (m) => logs.push(m),
    },
    endpoints: options.real ? GOOGLE_ENDPOINTS : standInEndpoints(standIn.base),
    // The person, in the computer's own browser.
    openBrowser: (url) => {
      opened.push(url);
      if (!options.away) running.push(standIn.browse(url));
      return Promise.resolve();
    },
    changed: (s) => statuses.push(s),
    log: (level, message) => logs.push(`${level}: ${message}`),
    now: Date.now,
    setTimer: (run, ms) => {
      const timer = { run, ms };
      timers.push(timer);
      return () => {
        const at = timers.indexOf(timer);
        if (at >= 0) timers.splice(at, 1);
      };
    },
  });
  // Each sign-in's answer as the service takes it, kept so the teardown can wait for it: it writes the channel to the
  // library last.
  const service = youtube as unknown as { answered: (...args: never[]) => Promise<void> };
  const answered = service.answered.bind(youtube);
  vi.spyOn(service, 'answered').mockImplementation((...args) => {
    const handled = answered(...args);
    running.push(handled);
    return handled;
  });
  services.push(youtube);
  return {
    youtube,
    stream,
    keys,
    secrets,
    told,
    logs,
    statuses,
    opened,
    timers,
    onAir: (o) => {
      on = o;
    },
  };
}

async function signedIn(m: Made): Promise<void> {
  expect(m.youtube.setClient(STANDIN_CLIENT_ID, STANDIN_CLIENT_SECRET)).toMatchObject({ ok: true });
  expect(await m.youtube.signIn()).toMatchObject({ ok: true, status: { signingIn: true } });
  await vi.waitFor(
    () => expect(m.youtube.status().signedIn).toEqual({ channel: STANDIN_CHANNEL }),
    ROUND_TRIP,
  );
}

/** The profile in use. */
function activeOf(m: Made): string {
  const id = m.stream.profilesView().activeId;
  if (id === null) throw new Error('no profile in use');
  return id;
}

const inAnHour = () => Date.now() + 3_600_000;
const schedule = (profileId: string | null, title = 'Placeholder sabha') => ({
  title,
  description: 'Placeholder words.',
  startsAt: inAnHour(),
  privacy: 'unlisted',
  madeForKids: false,
  profileId,
});

/** Every file Drashti's side wrote here, as text, and what the windows and the log were told. */
function everythingSaid(m: Made): string {
  const files = readdirSync(dir).map((f) => readFileSync(join(dir, f), 'latin1'));
  const rows = db.prepare('SELECT key, value FROM app_meta').all() as { key: string; value: string }[];
  return [...files, JSON.stringify(rows), JSON.stringify(m.statuses), ...m.logs].join('\n');
}

function expectNoSecrets(m: Made): void {
  const said = everythingSaid(m);
  for (const s of standIn.secrets()) expect(said.includes(s.value), `${s.label} was found`).toBe(false);
}

describe('signing in', () => {
  it('opens Google’s page in the browser, keeps the lasting sign-in only in the secure storage, and shows the channel', async () => {
    const m = make();
    expect(m.youtube.status()).toMatchObject({ client: false, signedIn: null, signingIn: false });
    expect(await m.youtube.signIn()).toEqual({ ok: false, message: YOUTUBE_WORDS.noClient });
    expect(m.youtube.setClient('not-a-client-id', STANDIN_CLIENT_SECRET)).toMatchObject({ ok: false });
    await signedIn(m);
    expect(m.opened).toHaveLength(1);
    expect(new URL(m.opened[0] ?? '').origin).toBe(standIn.base);
    expect(m.youtube.status()).toMatchObject({ client: true, signingIn: false, message: null });
    expect(m.logs).toContain('info: YouTube: signed in');
    expectNoSecrets(m);
  });

  it('refused in the browser, or cancelled: nothing kept, and it says so', async () => {
    const m = make();
    m.youtube.setClient(STANDIN_CLIENT_ID, STANDIN_CLIENT_SECRET);
    standIn.consent = 'deny';
    await m.youtube.signIn();
    await vi.waitFor(() => expect(m.youtube.status().message).toBe(YOUTUBE_WORDS.denied), ROUND_TRIP);
    expect(m.youtube.status()).toMatchObject({ signedIn: null, signingIn: false });
    // A person who never finishes: Cancel.
    const away = make({ away: true });
    away.youtube.setClient(STANDIN_CLIENT_ID, STANDIN_CLIENT_SECRET);
    await away.youtube.signIn();
    expect(away.youtube.status().signingIn).toBe(true);
    // A second Sign in while waiting opens nothing more.
    await away.youtube.signIn();
    expect(away.opened).toHaveLength(1);
    away.youtube.cancelSignIn();
    await vi.waitFor(() => expect(away.youtube.status().signingIn).toBe(false), ROUND_TRIP);
    expect(away.youtube.status()).toMatchObject({ signedIn: null, message: null });
  });

  it('without secure storage, keeps no client and no sign-in, and says why', () => {
    const m = make({ storage: fakeStorage(false) });
    expect(m.youtube.setClient(STANDIN_CLIENT_ID, STANDIN_CLIENT_SECRET)).toEqual({
      ok: false,
      message: YOUTUBE_WORDS.noStorage,
    });
    expect(m.youtube.status()).toMatchObject({ client: false, signedIn: null });
  });

  it('a sign-in Google no longer takes is forgotten once, with Sign in to YouTube again: one try, never a loop', async () => {
    const m = make();
    await signedIn(m);
    standIn.refuseRefreshTokens();
    const before = standIn.calls.filter((c) => c === 'POST /token').length;
    const got = await m.youtube.upcoming();
    expect(got).toEqual({ ok: false, message: YOUTUBE_WORDS.signedOut });
    expect(standIn.calls.filter((c) => c === 'POST /token').length - before).toBe(1);
    expect(m.youtube.status()).toMatchObject({ signedIn: null, message: YOUTUBE_WORDS.signedOut });
    // Asked again: no call to Google at all, just the same plain words.
    const calls = standIn.calls.length;
    expect(await m.youtube.upcoming()).toEqual({ ok: false, message: YOUTUBE_WORDS.notSignedIn });
    expect(standIn.calls.length).toBe(calls);
  });

  it('an access token refused is renewed once and the call made once more', async () => {
    const m = make();
    await signedIn(m);
    standIn.expireAccessTokens();
    const got = await m.youtube.upcoming();
    expect(got).toMatchObject({ ok: true, broadcasts: [] });
    expect(standIn.calls.filter((c) => c === 'GET /youtube/v3/liveBroadcasts')).toHaveLength(2);
  });

  it('Sign out forgets the sign-in here only: nothing is sent to Google', async () => {
    const m = make();
    await signedIn(m);
    const calls = standIn.calls.length;
    expect(m.youtube.signOut()).toMatchObject({ ok: true, status: { signedIn: null, client: true } });
    expect(standIn.calls.length).toBe(calls);
    expect(readFileSync(join(dir, 'youtube-sign-in.json'), 'utf8')).not.toContain('refresh-token');
  });

  it('under the tests’ guard, Google’s own page is never opened and nothing is sent to it', async () => {
    const transport = vi.fn<GoogleTransport>();
    const m = make({ transport, real: true });
    m.youtube.setClient(STANDIN_CLIENT_ID, STANDIN_CLIENT_SECRET);
    expect(await m.youtube.signIn()).toEqual({ ok: false, message: YOUTUBE_WORDS.testGuard });
    expect(m.opened).toEqual([]);
    expect(transport).not.toHaveBeenCalled();
    expect(m.logs).toContain('warn: TEST GUARD: opening Google’s sign-in page was refused: not 127.0.0.1');
  });
});

describe('scheduling, and its key in the profile', () => {
  it('makes the broadcast and its own stream, saves the key into the profile in the key store, and links them', async () => {
    const m = make();
    await signedIn(m);
    const profile = activeOf(m);
    const got = await m.youtube.schedule(schedule(profile));
    expect(got).toMatchObject({ ok: true });
    const [broadcast] = [...standIn.broadcasts.values()];
    const [stream] = [...standIn.streams.values()];
    expect(broadcast).toMatchObject({
      title: 'Placeholder sabha',
      privacyStatus: 'unlisted',
      selfDeclaredMadeForKids: false,
      enableAutoStart: true,
      enableAutoStop: false,
      boundStreamId: stream?.id,
      lifeCycleStatus: 'ready',
    });
    expect(stream?.isReusable).toBe(false);
    // The key is in the stream key store, under the profile; its address is the broadcast's.
    expect(m.keys.get(profile)).toBe(stream?.key);
    const view = m.stream.profilesView().profiles.find((p) => p.id === profile);
    expect(view).toMatchObject({ url: LISTENER, hasKey: true });
    expect(m.youtube.status().links[profile]).toEqual({
      broadcastId: broadcast?.id,
      title: 'Placeholder sabha',
      startsAt: Date.parse(broadcast?.scheduledStartTime ?? ''),
      privacy: 'unlisted',
      address: LISTENER,
    });
    expectNoSecrets(m);
  });

  it('refuses a time behind now, before asking Google', async () => {
    const m = make();
    await signedIn(m);
    const calls = standIn.calls.length;
    expect(await m.youtube.schedule({ ...schedule(null), startsAt: Date.now() - 1000 })).toEqual({
      ok: false,
      message: YOUTUBE_WORDS.badTime,
    });
    expect(await m.youtube.schedule({ ...schedule(null), title: '   ' })).toEqual({
      ok: false,
      message: 'Give the broadcast a title.',
    });
    expect(standIn.calls.length).toBe(calls);
  });

  it('Stream to this one: a broadcast made in YouTube Studio gets its own stream; one with a stream gives its key', async () => {
    const m = make();
    await signedIn(m);
    const studio = standIn.addBroadcast({ title: 'Placeholder from Studio' });
    const listed = await m.youtube.upcoming();
    expect(listed).toMatchObject({
      ok: true,
      broadcasts: [{ id: studio.id, title: 'Placeholder from Studio' }],
    });
    const profile = activeOf(m);
    expect(await m.youtube.useBroadcast(profile, studio.id)).toMatchObject({ ok: true });
    expect(studio.boundStreamId).not.toBeNull();
    const key = standIn.streams.get(studio.boundStreamId ?? '')?.key;
    expect(m.keys.get(profile)).toBe(key);
    // Another profile, the same broadcast: its stream's key, no new stream.
    const second = m.stream.saveProfile(null, {
      name: 'Spare',
      url: 'rtmp://127.0.0.1:1935/live2',
      preset: 'weak',
      camera: null,
      sound: null,
      soundDelayMs: 0,
      mixOwnSound: false,
    });
    if (!second.ok) throw new Error(second.message);
    const spare = second.profiles.profiles.find((p) => p.name === 'Spare')?.id ?? '';
    const streams = standIn.streams.size;
    expect(await m.youtube.useBroadcast(spare, studio.id)).toMatchObject({ ok: true });
    expect(standIn.streams.size).toBe(streams);
    expect(m.keys.get(spare)).toBe(key);
  });

  it('while on air, the profile in use keeps its address and key: refused before Google is asked', async () => {
    const m = make();
    await signedIn(m);
    const profile = activeOf(m);
    m.stream.setKey(profile, 'test-made-up-key-0000-hand-typed');
    m.onAir(true);
    const calls = standIn.calls.length;
    expect(await m.youtube.schedule(schedule(profile))).toEqual({ ok: false, message: YOUTUBE_WORDS.inUse });
    const studio = standIn.addBroadcast({ title: 'Placeholder from Studio' });
    expect(await m.youtube.useBroadcast(profile, studio.id)).toEqual({
      ok: false,
      message: YOUTUBE_WORDS.inUse,
    });
    expect(standIn.calls.length).toBe(calls);
    expect(m.keys.get(profile)).toBe('test-made-up-key-0000-hand-typed');
    // Scheduling for later, without the profile in use, still works on air.
    expect(await m.youtube.schedule(schedule(null))).toMatchObject({ ok: true });
    expect(m.keys.get(profile)).toBe('test-made-up-key-0000-hand-typed');
  });

  it('a key typed by hand, or the address changed by hand, ends the link', async () => {
    const m = make();
    await signedIn(m);
    const profile = activeOf(m);
    await m.youtube.schedule(schedule(profile));
    expect(m.youtube.status().links[profile]).toBeDefined();
    m.stream.setKey(profile, 'test-made-up-key-0000-hand-typed');
    m.youtube.keyChangedByHand(profile);
    expect(m.youtube.status().links[profile]).toBeUndefined();
    await m.youtube.schedule(schedule(profile, 'Placeholder second'));
    expect(m.youtube.status().links[profile]?.title).toBe('Placeholder second');
    const p = m.stream.profilesView().profiles.find((x) => x.id === profile);
    if (!p) throw new Error('no profile');
    const { id: _id, hasKey: _hasKey, more: _more, ...input } = p;
    expect(m.stream.saveProfile(profile, { ...input, url: 'rtmp://127.0.0.1:1936/live2' })).toMatchObject({
      ok: true,
    });
    expect(m.youtube.status().links[profile]).toBeUndefined();
  });
});

describe('Google’s failures: a sentence, and the saved key still goes live', () => {
  it('no internet, the day’s quota, live streaming not on', async () => {
    const m = make();
    await signedIn(m);
    const profile = activeOf(m);
    m.stream.setKey(profile, 'test-made-up-key-0000-hand-typed');
    standIn.mode = 'offline';
    expect(await m.youtube.schedule(schedule(profile))).toEqual({
      ok: false,
      message: `${YOUTUBE_WORDS.offline} ${YOUTUBE_KEY_STILL_GOES}`,
    });
    standIn.mode = 'quota';
    const quota = await m.youtube.upcoming();
    expect(quota.ok).toBe(false);
    if (!quota.ok) {
      expect(quota.message).toMatch(
        /^YouTube’s daily allowance for your Google project is used up\. It starts again at /u,
      );
      expect(quota.message.endsWith(YOUTUBE_KEY_STILL_GOES)).toBe(true);
    }
    standIn.mode = 'not-enabled';
    expect(await m.youtube.schedule(schedule(profile))).toEqual({
      ok: false,
      message: YOUTUBE_WORDS.notEnabled,
    });
    // Nothing changed: the profile keeps its own key and address, and stays signed in.
    expect(m.keys.get(profile)).toBe('test-made-up-key-0000-hand-typed');
    expect(m.youtube.status().signedIn).toEqual({ channel: STANDIN_CHANNEL });
  });
});

describe('on air, and the end', () => {
  it('asks YouTube how the broadcast stands while on air, shows it, and stops asking off air', async () => {
    const m = make();
    await signedIn(m);
    const profile = activeOf(m);
    await m.youtube.schedule(schedule(profile));
    const status = (state: 'off' | 'live') =>
      ({ live: { state } }) as Parameters<YouTubeService['streamChanged']>[0];
    m.youtube.streamChanged(status('live'));
    expect(m.timers.map((t) => t.ms)).toEqual([STATE_FIRST_MS]);
    m.timers[0]?.run();
    await vi.waitFor(() => expect(m.timers.map((t) => t.ms)).toEqual([STATE_UNTIL_LIVE_MS]), ROUND_TRIP);
    expect(m.youtube.status().linkedState).toBe('upcoming');
    // YouTube hears the stream and starts the broadcast by itself.
    standIn.streamArrived(m.keys.get(profile) ?? '');
    m.timers[0]?.run();
    await vi.waitFor(() => expect(m.youtube.status().linkedState).toBe('live'), ROUND_TRIP);
    expect(m.timers.map((t) => t.ms)).toEqual([STATE_LIVE_MS]);
    m.youtube.streamChanged(status('off'));
    expect(m.timers).toEqual([]);
  });

  it('End the stream ends the broadcast on YouTube; offline, it says YouTube may still show it live', async () => {
    const m = make();
    await signedIn(m);
    const profile = activeOf(m);
    await m.youtube.schedule(schedule(profile));
    const broadcast = [...standIn.broadcasts.values()][0];
    standIn.streamArrived(m.keys.get(profile) ?? '');
    standIn.mode = 'offline';
    const failed = await m.youtube.endBroadcast(profile);
    expect(failed).toEqual({
      ok: false,
      message: `YouTube may still show “Placeholder sabha” as live. ${YOUTUBE_WORDS.offline} ${YOUTUBE_KEY_STILL_GOES}`,
    });
    expect(m.youtube.status().linkedState).toBe('live');
    standIn.mode = 'answer';
    m.youtube.streamEnded(profile);
    await vi.waitFor(() => expect(broadcast?.lifeCycleStatus).toBe('complete'), ROUND_TRIP);
    await vi.waitFor(
      () => expect(m.youtube.status()).toMatchObject({ linkedState: 'ended', message: null }),
      ROUND_TRIP,
    );
  });

  it('a broadcast that never went live has nothing to end there', async () => {
    const m = make();
    await signedIn(m);
    const profile = activeOf(m);
    await m.youtube.schedule(schedule(profile));
    expect(await m.youtube.endBroadcast(profile)).toMatchObject({
      ok: true,
      status: { message: 'YouTube had not started “Placeholder sabha”, so there was nothing to end there.' },
    });
  });

  it('End with no profile in use: the one put in its place has no broadcast, so nothing is ended on YouTube or logged (endfirst (a))', () => {
    const m = make();
    // The setting names a profile the library no longer has: activeProfile() puts one in its place, as
    // profilesView() did before the stream ended (it reads activeProfile() too). It never throws for it.
    new SettingsRepo(db).set('stream.profileId', 'placeholder-gone');
    const calls = standIn.calls.length;
    const logs = m.logs.length;
    const ended = { ok: true as const, status: m.stream.status() };
    const streamEnded = vi.fn((profileId: string) => {
      m.youtube.streamEnded(profileId);
    });
    const warn = vi.fn<(line: string) => void>();
    const outcome = endStream({
      end: () => ended,
      profileInUse: () => m.stream.activeProfile().id,
      streamEnded,
      warn,
    });
    expect(outcome, 'End answers that the stream ended').toBe(ended);
    const inUse = m.stream.activeProfile().id;
    expect(inUse, 'a profile is in use again').not.toBe('placeholder-gone');
    expect(streamEnded, 'for the profile put in its place').toHaveBeenCalledWith(inUse);
    expect(warn, 'nothing logged as a failure').not.toHaveBeenCalled();
    expect(m.logs.slice(logs), 'YouTube logs nothing').toEqual([]);
    expect(standIn.calls.length, 'nothing is sent to Google').toBe(calls);
    expect(m.youtube.status().message).toBeNull();
  });
});

// ---- pairsafe27: a failed or interrupted save leaves the old state whole --------------------------------------

/*
 * A failed or interrupted save leaves the old sign-in, and a profile's old address, key and link, whole and usable:
 * nothing is removed or overwritten until the new state is kept (Codex pairsafe27 PS1 and PS2, alpha.27 MUSTs). Each
 * fault is made at the step itself: the secure storage refusing to encrypt, the disk filling part way through a key
 * file's writes, the library refusing a write. Made-up clients and keys, built from words.
 */

const SECOND_CLIENT_ID = '000000000000-placeholder-second.apps.googleusercontent.com';
const SECOND_CLIENT_SECRET = ['placeholder', 'second', 'client', 'secret'].join('-');

/** The secure storage, refusing to encrypt what `refuses` says (the keychain saying no). */
function refusing(refuses: (plain: string) => boolean): SecureStorage {
  const storage = fakeStorage();
  return {
    ...storage,
    encryptString: (plain) => {
      if (refuses(plain)) throw new Error('Placeholder: the keychain said no.');
      return storage.encryptString(plain);
    },
  };
}

/** The disk filling: this key store's writes to its file fail once `writes` more have been made. */
function diskFullAfter(store: StreamKeyStore, writes: number): void {
  const file = store as unknown as { write(keys: Record<string, string>): void };
  const write = file.write.bind(store);
  let made = 0;
  vi.spyOn(file, 'write').mockImplementation((keys) => {
    if (made >= writes)
      throw Object.assign(new Error('Placeholder: no room left on the disk.'), { code: 'ENOSPC' });
    made += 1;
    write(keys);
  });
}

/** What the sign-in's file keeps, read back, and the channel shown. */
function signInKept(m: Made): { kept: Record<string, string | null>; channel: unknown } {
  return {
    kept: Object.fromEntries(m.secrets.ids().map((id) => [id, m.secrets.get(id)])),
    channel: new SettingsRepo(db).get('youtube.channel'),
  };
}

/** What a save says: a refusal's own sentence, or notSaved, logged with the code of the error that took it back. */
type Said = { refused: string } | { code: string };

/**
 * A save refused or failing part way comes back as a sentence the window shows (the form, or the YouTube line for Stream
 * to this one), never as a throw and never in the error's own words (P10: a throw reached the window as nothing).
 */
function expectSaid(m: Made, answer: YouTubeResult, said: Said): void {
  const words = 'refused' in said ? said.refused : YOUTUBE_WORDS.notSaved;
  expect(answer).toMatchObject({ ok: false });
  const message = answer.ok ? '' : answer.message;
  expect(message).toBe(words);
  expect(message, 'a sentence').toMatch(/\.$/u);
  expect(message, 'not the error’s own words').not.toMatch(
    /placeholder|sqlite|enospc|foreign key|constraint/iu,
  );
  expect(m.youtube.status().message, 'the window says it').toBe(message);
  if ('refused' in said) return;
  // Logged once, by the error's code alone (its text can hold a path), and that code is the fault's own (P10).
  const logged = m.logs.filter((line) => line.includes('were not saved in the profile'));
  expect(logged).toEqual([
    `warn: YouTube: a broadcast's key and address were not saved in the profile (${said.code})`,
  ]);
  expect(m.logs.join('\n'), 'never the error’s own words').not.toMatch(
    /placeholder: (?:no room|the library)/iu,
  );
}

/** The old sign-in, usable as it was: its access token still good, and its lasting sign-in renewing it. */
async function stillSignedIn(m: Made): Promise<void> {
  expect(m.youtube.status()).toMatchObject({ client: true, signedIn: { channel: STANDIN_CHANNEL } });
  const renewals = () => standIn.calls.filter((c) => c === 'POST /token').length;
  const before = renewals();
  expect(await m.youtube.upcoming()).toMatchObject({ ok: true });
  expect(renewals(), 'its access token still good').toBe(before);
  standIn.expireAccessTokens();
  expect(await m.youtube.upcoming()).toMatchObject({ ok: true });
  expect(renewals(), 'renewed by its lasting sign-in and the old client').toBe(before + 1);
}

describe('a sign-in client saved, refused or failing part way: the old client and sign-in stay whole and usable (pairsafe27 PS1)', () => {
  const clients = [
    { what: 'another client', id: SECOND_CLIENT_ID, secret: SECOND_CLIENT_SECRET },
    { what: 'the same client again', id: STANDIN_CLIENT_ID, secret: STANDIN_CLIENT_SECRET },
  ];
  for (const client of clients)
    for (const step of ['Client ID', 'Client secret'] as const)
      it(`${client.what}, the secure storage refusing its ${step}: nothing removed, and it says why`, async () => {
        let refuse = false;
        const refused = step === 'Client ID' ? client.id : client.secret;
        const m = make({ storage: refusing((plain) => refuse && plain === refused) });
        await signedIn(m);
        const file = readFileSync(join(dir, 'youtube-sign-in.json'));
        const before = signInKept(m);
        refuse = true;
        expect(m.youtube.setClient(client.id, client.secret)).toEqual({
          ok: false,
          message: YOUTUBE_WORDS.noStorage,
        });
        expect(readFileSync(join(dir, 'youtube-sign-in.json')), 'its file not written at all').toEqual(file);
        expect(signInKept(m)).toEqual(before);
        await stillSignedIn(m);
      });

  for (const writes of [0, 1, 2])
    it(`another client, the disk full after ${String(writes)} more writes: the old sign-in whole, or the new client whole, never part of each`, async () => {
      const m = make();
      await signedIn(m);
      const before = signInKept(m);
      diskFullAfter(m.secrets, writes);
      try {
        m.youtube.setClient(SECOND_CLIENT_ID, SECOND_CLIENT_SECRET);
      } catch {
        // A failed write is thrown, as before: what is kept is the question.
      }
      const after = signInKept(m);
      const replaced = {
        kept: { 'client-id': SECOND_CLIENT_ID, 'client-secret': SECOND_CLIENT_SECRET },
        channel: '',
      };
      expect([before, replaced]).toContainEqual(after);
      if (isDeepStrictEqual(after, before)) await stillSignedIn(m);
      else expect(m.youtube.status()).toMatchObject({ client: true, signedIn: null });
    });
});

const HALL = 'rtmp://127.0.0.1:1935/placeholder-hall';
const HALL_KEY = ['placeholder', 'old', 'hall', 'stream'].join('-');
const profileOf = (m: Made, id: string) => m.stream.profilesView().profiles.find((p) => p.id === id);

/** The profile saved again with this address, every other setting as it was. */
function giveAddress(m: Made, id: string, url: string): void {
  const profile = profileOf(m, id);
  if (!profile) throw new Error('no profile');
  expect(
    m.stream.saveProfile(id, {
      name: profile.name,
      url,
      preset: profile.preset,
      camera: profile.camera,
      sound: profile.sound,
      soundDelayMs: profile.soundDelayMs,
      mixOwnSound: profile.mixOwnSound,
    }),
  ).toMatchObject({ ok: true });
}

describe('a broadcast given to a profile, refused or failing part way: the profile’s old address, key and link stay (pairsafe27 PS2)', () => {
  const olds = [
    { what: 'its own address and a saved key', url: HALL, key: HALL_KEY },
    { what: 'an older address with its key at its end', url: `${HALL}/${HALL_KEY}`, key: null },
  ];
  const faults = [
    'the secure storage refusing the new key',
    'the key file’s write failing',
    'the library refusing the link’s write',
  ] as const;

  /** The fault, made at its step (refuse: the secure storage says no from now on). */
  function failAt(fault: (typeof faults)[number], m: Made, refuse: () => void): void {
    if (fault === 'the secure storage refusing the new key') refuse();
    else if (fault === 'the key file’s write failing') diskFullAfter(m.keys, 0);
    else
      for (const when of ['INSERT', 'UPDATE'])
        db.exec(
          `CREATE TRIGGER placeholder_links_${when.toLowerCase()} BEFORE ${when} ON app_meta WHEN NEW.key = 'setting.youtube.links' BEGIN SELECT RAISE(ABORT, 'Placeholder: the library refused the write.'); END`,
        );
  }

  /** What each fault says: the refusal's own sentence, or notSaved with its error's code. */
  const saidOf = (fault: (typeof faults)[number]): Said =>
    fault === 'the secure storage refusing the new key'
      ? { refused: NO_SECURE_STORAGE }
      : { code: fault === 'the key file’s write failing' ? 'ENOSPC' : 'SQLITE_CONSTRAINT_TRIGGER' };

  for (const old of olds)
    for (const fault of faults)
      it(`${old.what}, ${fault}`, async () => {
        let refuse = false;
        const m = make({ keyStorage: refusing(() => refuse) });
        await signedIn(m);
        const id = activeOf(m);
        giveAddress(m, id, old.url);
        if (old.key) expect(m.stream.setKey(id, old.key)).toMatchObject({ ok: true });
        const was = { profile: profileOf(m, id), key: m.keys.get(id), links: m.youtube.links() };
        expect(was.profile?.url).toBe(old.url);
        failAt(fault, m, () => {
          refuse = true;
        });
        m.told.length = 0;
        const answer = await m.youtube.schedule(schedule(id));
        expectSaid(m, answer, saidOf(fault));
        expect(profileOf(m, id), 'its address as it was').toEqual(was.profile);
        expect(m.keys.get(id), 'its key as it was').toBe(was.key);
        expect(m.youtube.links(), 'its link as it was').toEqual(was.links);
        // The windows told of an address taken back learn it again, after the transaction.
        const last = m.told.at(-1);
        expect(last?.inTransaction).toBe(false);
        expect(m.told.filter((t) => t.inTransaction).map((t) => t.version)).not.toContain(last?.version);
      });

  for (const fault of faults)
    it(`Stream to this one (a broadcast made in YouTube Studio), ${fault}: said, the profile as it was (P10)`, async () => {
      let refuse = false;
      const m = make({ keyStorage: refusing(() => refuse) });
      await signedIn(m);
      const id = activeOf(m);
      giveAddress(m, id, HALL);
      expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
      const was = { profile: profileOf(m, id), key: m.keys.get(id), links: m.youtube.links() };
      const studio = standIn.addBroadcast({ title: 'Placeholder from Studio' });
      failAt(fault, m, () => {
        refuse = true;
      });
      const answer = await m.youtube.useBroadcast(id, studio.id);
      expectSaid(m, answer, saidOf(fault));
      expect(profileOf(m, id), 'its address as it was').toEqual(was.profile);
      expect(m.keys.get(id), 'its key as it was').toBe(was.key);
      expect(m.youtube.links(), 'its link as it was').toEqual(was.links);
    });
});

/*
 * The library's COMMIT failing, or Drashti stopping (a crash, the power), right after a key's write: the library
 * takes its part back (at COMMIT, or as it opens again), so the key file must not keep the new key either (the lead,
 * 13:2x: PS2's residual, and UP-MUST-1's Save key of a moved key, the same shape).
 */
describe('the library’s COMMIT failing, or Drashti stopping, after a key’s write: the old address and key stay, now and after a restart (pairsafe27 PS2’s residual, UP-MUST-1)', () => {
  const OLDER_KEY = ['placeholder', 'older', 'hall', 'stream'].join('-');
  const stops = [
    'the library’s COMMIT failing after the key’s write',
    'Drashti stopping right after the key’s write',
  ] as const;

  /**
   * The library's COMMIT fails once the step's own write is made (a deferred foreign key it breaks, checked only at
   * COMMIT); stopping: also, the key's write made, nothing more is written to the key file. Gives back the undoing.
   */
  function stop(m: Made, how: (typeof stops)[number], after: 'the link' | 'the address'): () => void {
    db.exec(`CREATE TABLE placeholder_parent (id INTEGER PRIMARY KEY);
      CREATE TABLE placeholder_child (parent INTEGER REFERENCES placeholder_parent (id) DEFERRABLE INITIALLY DEFERRED)`);
    const breaks = 'BEGIN INSERT INTO placeholder_child (parent) VALUES (1); END';
    const triggers =
      after === 'the address'
        ? [`placeholder_breaks AFTER UPDATE ON stream_profiles ${breaks}`]
        : ['INSERT', 'UPDATE'].map(
            (when) =>
              `placeholder_breaks_${when.toLowerCase()} AFTER ${when} ON app_meta WHEN NEW.key = 'setting.youtube.links' ${breaks}`,
          );
    for (const trigger of triggers) db.exec(`CREATE TRIGGER ${trigger}`);
    if (how === 'Drashti stopping right after the key’s write') diskFullAfter(m.keys, 1);
    return () => {
      for (const trigger of triggers) db.exec(`DROP TRIGGER ${trigger.split(' ')[0] ?? ''}`);
      vi.restoreAllMocks();
    };
  }

  interface Was {
    profile: ReturnType<typeof profileOf>;
    key: string | null;
    links: Record<string, unknown>;
  }
  const wasOf = (m: Made, id: string): Was => ({
    profile: profileOf(m, id),
    key: m.keys.get(id),
    links: m.youtube.links(),
  });

  /** The stream key file as written (what older Drashti reads: its keys alone). */
  const keyFile = (): { keys: Record<string, string>; next?: unknown } =>
    JSON.parse(readFileSync(join(dir, 'stream-keys.json'), 'utf8')) as {
      keys: Record<string, string>;
      next?: unknown;
    };

  /** The library's marks for the stream keys (one row, its token). */
  const marks = () =>
    (
      db.prepare("SELECT value FROM app_meta WHERE key LIKE 'setting.stream.keys%'").all() as {
        value: string;
      }[]
    ).map((row) => row.value);

  /** As it was, here and once Drashti starts again (a new service on the same library and files). */
  function expectKept(m: Made, id: string, was: Was): void {
    for (const [when, now] of [
      ['now', m],
      ['after a restart', make()],
    ] as const) {
      expect(profileOf(now, id), `its address as it was, ${when}`).toEqual(was.profile);
      expect(now.keys.get(id), `its key as it was, ${when}`).toBe(was.key);
      expect(now.youtube.links(), `its link as it was, ${when}`).toEqual(was.links);
    }
  }

  for (const old of [
    { what: 'its own address and a saved key', url: HALL, key: HALL_KEY },
    { what: 'an older address with its key at its end', url: `${HALL}/${HALL_KEY}`, key: null },
  ])
    for (const how of stops)
      it(`Stream to a YouTube broadcast, ${old.what}: ${how}`, async () => {
        const m = make();
        await signedIn(m);
        const id = activeOf(m);
        giveAddress(m, id, old.url);
        if (old.key) expect(m.stream.setKey(id, old.key)).toMatchObject({ ok: true });
        const was = wasOf(m, id);
        const undo = stop(m, how, 'the link');
        const answer = await m.youtube.schedule(schedule(id));
        undo();
        // Both stops break the deferred foreign key at COMMIT, so the code logged is that one's.
        expectSaid(m, answer, { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });
        if (how === stops[0]) expect(keyFile().next, 'the new key let go').toBeUndefined();
        expectKept(m, id, was);
        // Never a key as plain text, kept for the transaction or not.
        expectNoSecrets(m);
      });

  for (const how of stops)
    it(`Stream to this one (a broadcast made in YouTube Studio): ${how}: said, the profile as it was (P10)`, async () => {
      const m = make();
      await signedIn(m);
      const id = activeOf(m);
      giveAddress(m, id, HALL);
      expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
      const was = wasOf(m, id);
      const studio = standIn.addBroadcast({ title: 'Placeholder from Studio' });
      const undo = stop(m, how, 'the link');
      const answer = await m.youtube.useBroadcast(id, studio.id);
      undo();
      expectSaid(m, answer, { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });
      expectKept(m, id, was);
    });

  for (const had of ['an older key', 'no key'] as const)
    for (const how of stops)
      it(`Save key of the key its address ends with (UP-MUST-1), ${had} saved before: ${how}`, () => {
        const m = make();
        const id = activeOf(m);
        giveAddress(m, id, `${HALL}/${HALL_KEY}`);
        if (had === 'an older key') expect(m.stream.setKey(id, OLDER_KEY)).toMatchObject({ ok: true });
        const was = wasOf(m, id);
        expect(was.key).toBe(had === 'an older key' ? OLDER_KEY : null);
        const undo = stop(m, how, 'the address');
        expect(() => m.stream.setKey(id, HALL_KEY)).toThrow('FOREIGN KEY constraint failed');
        undo();
        if (how === stops[0]) expect(keyFile().next, 'the new key let go').toBeUndefined();
        expect(readFileSync(join(dir, 'stream-keys.json'), 'utf8'), 'never as plain text').not.toContain(
          HALL_KEY,
        );
        expectKept(m, id, was);
      });

  it('kept: the key and its address, and the key file holds the key alone, as older Drashti reads it', () => {
    const m = make();
    const id = activeOf(m);
    giveAddress(m, id, `${HALL}/${HALL_KEY}`);
    expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
    expect(keyFile().next).toBeUndefined();
    expect(new StreamKeyStore(join(dir, 'stream-keys.json'), fakeStorage()).get(id)).toBe(HALL_KEY);
    for (const now of [m, make()]) {
      expect(profileOf(now, id)?.url).toBe(HALL);
      expect(now.keys.get(id)).toBe(HALL_KEY);
    }
  });

  it('kept, Drashti stopping right after the COMMIT (the key file not yet tidied): the key stays, through the next save too', () => {
    const m = make();
    const id = activeOf(m);
    giveAddress(m, id, `${HALL}/${HALL_KEY}`);
    diskFullAfter(m.keys, 1);
    expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
    vi.restoreAllMocks();
    expect(keyFile().next, 'not yet tidied').toBeDefined();
    const again = make();
    expect(again.keys.get(id)).toBe(HALL_KEY);
    expect(profileOf(again, id)?.url).toBe(HALL);
    // The next transaction (any) settles it first: kept for good.
    again.stream.together(() => undefined);
    expect(keyFile().next).toBeUndefined();
    for (const now of [again, make()]) expect(now.keys.get(id)).toBe(HALL_KEY);
  });

  it('a transaction inside another is part of it: its key counts only with that one, whose COMMIT may fail', () => {
    const m = make();
    const id = activeOf(m);
    giveAddress(m, id, `${HALL}/${HALL_KEY}`);
    const was = wasOf(m, id);
    const undo = stop(m, stops[0], 'the address');
    expect(() =>
      m.stream.together(() => {
        expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
      }),
    ).toThrow('FOREIGN KEY constraint failed');
    undo();
    expectKept(m, id, was);
    m.stream.together(() => {
      expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
    });
    for (const now of [m, make()]) {
      expect(profileOf(now, id)?.url).toBe(HALL);
      expect(now.keys.get(id)).toBe(HALL_KEY);
    }
  });

  it('one mark in the library, a token of its own each time: a transaction that fails never counts, after one kept', () => {
    const m = make();
    const id = activeOf(m);
    const NEXT_KEY = ['placeholder', 'next', 'hall', 'stream'].join('-');
    giveAddress(m, id, `${HALL}/${HALL_KEY}`);
    expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
    const [first] = marks();
    giveAddress(m, id, `${HALL}/${NEXT_KEY}`);
    const was = wasOf(m, id);
    expect(was.key).toBe(HALL_KEY);
    const undo = stop(m, stops[1], 'the address');
    expect(() => m.stream.setKey(id, NEXT_KEY)).toThrow('FOREIGN KEY constraint failed');
    undo();
    expect(marks()).toEqual([first]);
    expectKept(m, id, was);
    expect(m.stream.setKey(id, NEXT_KEY)).toMatchObject({ ok: true });
    expect(marks()).toHaveLength(1);
    expect(marks()).not.toContain(first);
    expect(m.keys.get(id)).toBe(NEXT_KEY);
  });

  it('read inside its transaction, the key counts there; once the COMMIT fails, the same store reads the old one (the mark read each time)', () => {
    const m = make();
    const id = activeOf(m);
    giveAddress(m, id, `${HALL}/${HALL_KEY}`);
    const was = wasOf(m, id);
    const undo = stop(m, stops[0], 'the address');
    expect(() =>
      m.stream.together(() => {
        expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
        expect(m.keys.get(id), 'inside it, its own key').toBe(HALL_KEY);
        expect(profileOf(m, id)?.url, 'inside it, its own address').toBe(HALL);
      }),
    ).toThrow('FOREIGN KEY constraint failed');
    undo();
    expect(keyFile().next, 'the new key let go').toBeUndefined();
    expectKept(m, id, was);
  });

  it('a key kept but not yet tidied, the tidying refused at the next transaction: that one stops before its mark, the key still counts', () => {
    const m = make();
    const id = activeOf(m);
    giveAddress(m, id, `${HALL}/${HALL_KEY}`);
    diskFullAfter(m.keys, 1);
    expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
    expect(keyFile().next, 'not yet tidied').toBeDefined();
    const kept = marks();
    expect(kept).toHaveLength(1);
    const work = vi.fn<() => void>();
    expect(() => m.stream.together(work)).toThrow('no room left on the disk');
    expect(work, 'stopped before its work').not.toHaveBeenCalled();
    expect(marks(), 'and before its mark').toEqual(kept);
    expect(m.keys.get(id)).toBe(HALL_KEY);
    vi.restoreAllMocks();
    for (const now of [m, make()]) {
      expect(now.keys.get(id)).toBe(HALL_KEY);
      expect(profileOf(now, id)?.url).toBe(HALL);
    }
  });

  it('a transaction inside another that throws, caught there while the outer goes on: none of it is kept, the inner key never counts', () => {
    const m = make();
    const id = activeOf(m);
    giveAddress(m, id, `${HALL}/${HALL_KEY}`);
    const was = wasOf(m, id);
    expect(() =>
      m.stream.together(() => {
        try {
          m.stream.together(() => {
            expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
            throw new Error('Placeholder: a later step failing.');
          });
        } catch {
          // Caught here: the outer one goes on.
        }
      }),
    ).toThrow('none of it is kept');
    expectKept(m, id, was);
    // The next one is whole again.
    expect(m.stream.setKey(id, HALL_KEY)).toMatchObject({ ok: true });
    for (const now of [m, make()]) {
      expect(profileOf(now, id)?.url).toBe(HALL);
      expect(now.keys.get(id)).toBe(HALL_KEY);
    }
  });
});
