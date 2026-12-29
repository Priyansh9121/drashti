import { sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  callBody,
  COMPUTERS,
  core,
  linkParams,
  PEOPLE,
  PLACEHOLDER_APPROVER,
  placeholderComputer,
  readAnswer,
  TestList,
} from '../../../tests/access-core';
import { ACCESS_CHECK_EVERY_MS } from '../../shared/access/access-protocol';
import { flushesLeftOut } from '../testing/processes/unit-no-flush';
import { AccessClient, bodyText, type AccessReply, type AccessTransport } from './client';
import { accessState, isLetIn, setAccessState } from './gate';
import { type AccessAsked, AccessService, AskedFile, keptAt } from './service';
import { AccessStore } from './store';

// Access logic here, not durability: a save writes without waiting for the disk (testing/processes/unit-no-flush.ts).
// And a file another program holds, as a Windows PC answers it: its name, and how many removals it refuses.
const held = vi.hoisted(() => new Map<string, number>());
vi.mock('node:fs', async (importOriginal) => {
  const real = await (await import('../testing/processes/unit-no-flush')).withoutFlush(importOriginal);
  const rmSync: typeof real.rmSync = (path, options) => {
    const name = basename(String(path));
    const more = held.get(name) ?? 0;
    if (more > 0) {
      held.set(name, more - 1);
      throw Object.assign(new Error('EBUSY: placeholder answer'), { code: 'EBUSY' });
    }
    real.rmSync(path, options);
  };
  return { ...real, rmSync };
});

/*
 * The attacker's review of Session 55's Parts 3 and 19 together (30 Oct 2026): its proofs, kept as tests that each
 * attack now fails. The real client (the list's signatures checked), the real store (an access.json in a folder of its
 * own) and the real service, against the list's own rules (access-list/core.js, through tests/access-core.ts) behind
 * an in-process "Google": no network at all, placeholder Gmails only. Time is three clocks: the list's, this
 * computer's own, and the time Drashti runs (the monotonic clock its timers run on, which a Mac's sleep stops).
 */

const PERSON = 'placeholder.user@example.com';
const SECOND_PERSON = 'placeholder.second@example.com';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const YEAR = 365 * DAY;
/** An address in the shape of Google's, never reached: the transport below answers in this process. */
const GOOGLE = 'https://script.google.com/macros/s/placeholder-review-deployment/exec';
const START_STATE = {
  phase: 'checking',
  gmail: null,
  owner: false,
  reason: null,
  stopsAt: null,
  mode: 'pro',
} as const;

/** The main process's monotonic clock (its timers run on it) and this computer's own clock, which the test moves. */
class TestClock {
  t = 50_000;
  wall = Date.UTC(2026, 10, 1, 10, 0, 0);
  private timers: { at: number; run: () => void }[] = [];
  setTimer = (ms: number, run: () => void): (() => void) => {
    const timer = { at: this.t + Math.max(0, ms), run };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((x) => x !== timer);
    };
  };
  /** The monotonic clock moves `ms`, each timer due on the way run (this computer's clock is moved by the caller). */
  async move(ms: number): Promise<void> {
    const end = this.t + ms;
    for (;;) {
      await settle();
      const due = this.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x !== due);
      this.t = Math.max(this.t, due.at);
      due.run();
    }
    this.t = end;
    await settle();
  }
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve));
};

let clock = new TestClock();
let list = new TestList();

/** Time passes for everyone: the list's clock, this computer's clock and the time Drashti runs. */
async function passBoth(ms: number): Promise<void> {
  list.move(ms);
  clock.wall += ms;
  await clock.move(ms);
}

/** Time passes with Drashti not running, or with a Mac asleep: the list's clock and this computer's clock only. */
function passOff(ms: number): void {
  list.move(ms);
  clock.wall += ms;
}

const reply = (status: number, location: string | null, text = ''): AccessReply => ({
  status,
  location,
  text: () => Promise.resolve(text),
  cancel: () => undefined,
});

/** "Google": the list's rules behind its HTTPS address, with Apps Script's one redirect, in this process. */
class Google {
  offline = false;
  /** The next call reaches the list, and its answer never comes back. */
  loseNext = false;
  /** How long each answer takes (on the monotonic clock); given up, it ends at once. */
  delayMs = 0;
  posts = 0;
  private answer = '';
  constructor(private readonly handle: (text: string) => { payload: string; sig: string }) {}
  readonly transport: AccessTransport = async ({ method, body, signal }) => {
    if (this.offline) throw new Error('net::ERR_INTERNET_DISCONNECTED');
    if (method === 'POST') {
      this.posts += 1;
      if (this.delayMs > 0) await takes(this.delayMs, signal);
      this.answer = JSON.stringify(this.handle(bodyText(body)));
      if (this.loseNext) {
        this.loseNext = false;
        throw new Error('net::ERR_CONNECTION_RESET');
      }
      return reply(302, 'https://script.googleusercontent.com/macros/echo?user_content_key=placeholder');
    }
    return reply(200, null, this.answer);
  };
}

/** An answer on its way for `ms` of the monotonic clock, or given up. */
function takes(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const cancel = clock.setTimer(ms, resolve);
    signal.addEventListener(
      'abort',
      () => {
        cancel();
        reject(new Error('aborted'));
      },
      { once: true },
    );
  });
}

class MemoryAsked {
  gmail: string | null = null;
  read = (): string | null => this.gmail;
  write = (gmail: string | null): void => {
    this.gmail = gmail;
  };
}

let dir = '';
let google = new Google((t) => list.handle(t));
let running: AccessService[] = [];
const COMPUTER = placeholderComputer('placeholder-review-mac');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-review-attacks-'));
  clock = new TestClock();
  // The list's clock and this computer's a few minutes apart, as two clocks are.
  list = new TestList({ start: clock.wall - 3 * MINUTE });
  google = new Google((t) => list.handle(t));
  running = [];
  setAccessState({ ...START_STATE });
});

afterEach(() => {
  for (const s of running) s.dispose();
  setAccessState({ ...START_STATE });
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const file = (): string => join(dir, 'access.json');

/** One run of Drashti on this computer. */
function start(
  o: { computer?: typeof COMPUTER; checkEveryMs?: number; asked?: AccessAsked } = {},
): AccessService {
  const computer = o.computer ?? COMPUTER;
  const store = new AccessStore(dir);
  const client = new AccessClient({
    url: GOOGLE,
    publicKey: list.keys.publicKey,
    computer,
    transport: google.transport,
    at: keptAt(
      store,
      () => clock.wall,
      () => undefined,
    ),
  });
  const service = new AccessService({
    calls: client,
    kept: store,
    asked: o.asked ?? new MemoryAsked(),
    computer: { ok: true, id: computer.id },
    selfTest: false,
    version: '1.0.0-alpha.14',
    monotonic: () => clock.t,
    now: () => clock.wall,
    setTimer: clock.setTimer,
    log: () => undefined,
    ...(o.checkEveryMs ? { checkEveryMs: o.checkEveryMs } : {}),
  });
  running.push(service);
  service.start();
  return service;
}

function quit(s: AccessService): void {
  s.dispose();
  running = running.filter((x) => x !== s);
  setAccessState({ ...START_STATE });
}

/** Asked, approved on the Approve page as the owner presses it, the token typed: let in. */
async function letIn(
  gmail: string,
  o: { mode?: 'pro' | 'simple'; length?: string; checkEveryMs?: number; asked?: AccessAsked } = {},
): Promise<AccessService> {
  const s = start({
    ...(o.checkEveryMs ? { checkEveryMs: o.checkEveryMs } : {}),
    ...(o.asked ? { asked: o.asked } : {}),
  });
  await clock.move(0);
  expect(accessState().phase).toBe('locked');
  await s.requestAccess(gmail, 'Placeholder Person');
  const page = core.answerLink(list.env, {
    ...linkParams(list.linksFor(gmail)?.approve ?? ''),
    length: o.length ?? 'unlimited',
    mode: o.mode ?? 'simple',
  });
  expect(page.kind).toBe('done');
  await s.redeemToken(gmail, list.tokenFor(gmail) ?? '');
  // The first check, which goes beside the opening (alpha.32), has answered: its answer is what is kept.
  await passBoth(0);
  expect(accessState().phase).toBe('in');
  return s;
}

/** Started, and the list asked (offline, it answers nothing): what the start comes to. */
async function startOffline(): Promise<AccessService> {
  const s = start();
  await clock.move(0);
  return s;
}

const revoke = (gmail = PERSON): void => list.sheet.type(PEOPLE, 'Gmail', gmail, 'Status', 'revoked');

describe('this file’s saves: access logic, not durability (state-file-flush.test.ts pins the flush)', () => {
  it('a let-in’s saves of the access kept here ask for the flush, and here none waits for the disk', async () => {
    const before = flushesLeftOut().length;
    await letIn(PERSON);
    expect(
      [...new Set(flushesLeftOut().slice(before))],
      'asked to flush, written without it (testing/processes/unit-no-flush.ts)',
    ).toEqual([`${file()}.writing`]);
  });
});

describe('finding 1: the 15 days count from the list’s own time, so a clock set forward for one check gains nothing', () => {
  it('the clock set forward ten years for one check, then put right: 60 days later, revoked meanwhile, an offline start opens nothing; the lock says to ask again', async () => {
    const s = await letIn(PERSON, { mode: 'pro' });
    clock.wall += 10 * YEAR;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    clock.wall -= 10 * YEAR;
    google.offline = true;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    quit(s);
    revoke();
    passOff(60 * DAY);
    await startOffline();
    expect(accessState()).toMatchObject({ phase: 'locked', reason: 'no-contact' });
  });

  it('…and with Drashti kept open, a Mac asleep 16 days after such a check counts its sleep: it stops (no-contact)', async () => {
    await letIn(PERSON, { mode: 'pro' });
    clock.wall += 10 * YEAR;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    clock.wall -= 10 * YEAR;
    google.offline = true;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    revoke();
    // Asleep: the list's clock and this computer's go on; the monotonic clock does not (macOS).
    passOff(16 * DAY);
    await passBoth(ACCESS_CHECK_EVERY_MS);
    expect(accessState()).toMatchObject({ phase: 'stopped', reason: 'no-contact' });
  });

  it('a computer whose clock stays a month ahead (set wrong, never put right) is not stopped for it while the list answers', async () => {
    await letIn(PERSON, { mode: 'pro' });
    clock.wall += 30 * DAY;
    for (let i = 0; i < 8; i++) await passBoth(ACCESS_CHECK_EVERY_MS);
    expect(accessState()).toMatchObject({ phase: 'in', mode: 'pro' });
  });

  it('control: the clock right all along, 60 days later: locked (no-contact)', async () => {
    const s = await letIn(PERSON, { mode: 'pro' });
    google.offline = true;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    quit(s);
    passOff(60 * DAY);
    await startOffline();
    expect(accessState()).toMatchObject({ phase: 'locked', reason: 'no-contact' });
  });
});

describe('alpha.31: a date once set far ahead, then put right, is no time gone by, and gains nothing', () => {
  const kept = () => JSON.parse(readFileSync(file(), 'utf8')) as Record<string, unknown>;
  /** One check with the date 30 days ahead; the date put right, and the list's answer heard once more. */
  const aheadOnce = async (): Promise<AccessService> => {
    const s = await letIn(PERSON, { mode: 'pro' });
    clock.wall += 30 * DAY;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    clock.wall -= 30 * DAY;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    return s;
  };
  /** Drashti started without the internet, and what it comes to; then quit. */
  const offline = async () => {
    google.offline = true;
    const s = await startOffline();
    const { phase, reason } = accessState();
    quit(s);
    return { phase, reason };
  };
  const OPEN = { phase: 'in', reason: null };
  const SHUT = { phase: 'locked', reason: 'no-contact' };

  it('a start without the internet an hour after the list’s answer opens; 16 days after it, not', async () => {
    quit(await aheadOnce());
    passOff(HOUR);
    expect(await offline()).toEqual(OPEN);
    passOff(16 * DAY);
    expect(await offline()).toEqual(SHUT);
  });

  it('the date set back again and again brings nothing back: the latest day seen since the answer counts', async () => {
    quit(await aheadOnce());
    passOff(10 * DAY);
    expect(await offline()).toEqual(OPEN);
    passOff(6 * DAY);
    expect(await offline()).toEqual(SHUT);
    for (const back of [15 * DAY, HOUR, 30 * DAY]) {
      clock.wall -= back;
      expect(await offline()).toEqual(SHUT);
    }
  });

  it('taken off the list meanwhile: stopped at the list’s first answer, and shut from then on', async () => {
    quit(await aheadOnce());
    revoke();
    passOff(10 * DAY);
    const s = await startOffline();
    expect(accessState()).toMatchObject({ phase: 'stopped', reason: 'revoked' });
    quit(s);
    expect((await offline()).phase).toBe('locked');
  });

  it('a file as alpha.30 wrote it counts as it did there, until the list has answered once', async () => {
    quit(await aheadOnce());
    const { clockSeen: _clockSeen, ...before } = kept();
    writeFileSync(file(), JSON.stringify(before));
    expect(await offline()).toEqual(SHUT);
    google.offline = false;
    const s = await startOffline();
    expect(accessState().phase).toBe('in');
    quit(s);
    expect(await offline()).toEqual(OPEN);
  });

  it('the file edited by hand gains no day: the list’s own signed time counts', async () => {
    quit(await aheadOnce());
    passOff(16 * DAY);
    for (const edit of [{ clockSeen: 0 }, { clockSeen: 0, lastAt: 0, offlineMs: 0 }]) {
      writeFileSync(file(), JSON.stringify({ ...kept(), ...edit }));
      expect(await offline()).toEqual(SHUT);
    }
  });
});

describe('finding 3: an answer kept here is believed only for this grant', () => {
  it('another grant’s signed Pro answer on this computer, put into a Simple grant’s access.json, opens nothing at once', async () => {
    const first = await letIn(PERSON, { mode: 'pro' });
    const proAnswer = (JSON.parse(readFileSync(file(), 'utf8')) as { answer: unknown }).answer;
    revoke();
    await passBoth(ACCESS_CHECK_EVERY_MS);
    expect(accessState().phase).toBe('stopped');
    quit(first);
    // A second Gmail, given Simple, lets the same computer in: a new grant, a new access.json.
    const second = start();
    await clock.move(0);
    await second.requestAccess(SECOND_PERSON, 'Placeholder Second');
    const approved = core.answerLink(list.env, {
      ...linkParams(list.linksFor(SECOND_PERSON)?.approve ?? ''),
      mode: 'simple',
    });
    expect(approved.kind).toBe('done');
    await second.redeemToken(SECOND_PERSON, list.tokenFor(SECOND_PERSON) ?? '');
    expect(accessState()).toMatchObject({ phase: 'in', mode: 'simple', gmail: SECOND_PERSON });
    quit(second);
    const kept = JSON.parse(readFileSync(file(), 'utf8')) as Record<string, unknown>;
    writeFileSync(file(), JSON.stringify({ ...kept, answer: proAnswer }));
    google.offline = true;
    await startOffline();
    expect(accessState()).toMatchObject({ phase: 'locked', reason: 'no-answer' });
  });

  it('an older access.json of the same grant put back is believed only within the 15 days of its own answer, by the list’s clock', async () => {
    const s = await letIn(PERSON, { mode: 'pro' });
    const older = readFileSync(file(), 'utf8');
    revoke();
    await passBoth(ACCESS_CHECK_EVERY_MS);
    expect(accessState()).toMatchObject({ phase: 'stopped', reason: 'revoked' });
    quit(s);
    google.offline = true;
    passOff(16 * DAY);
    writeFileSync(file(), older);
    await startOffline();
    expect(accessState()).toMatchObject({ phase: 'locked', reason: 'no-contact' });
  });
});

describe('finding 4: a length’s end counts on the same two clocks as the 15 days', () => {
  it('a 1-day length: a Mac asleep 3 days with Drashti open stops at the first check after, its length ended', async () => {
    const s = await letIn(PERSON, { mode: 'pro', length: '1' });
    expect(s.view().endsInMs).toBeLessThanOrEqual(DAY);
    google.offline = true;
    await passBoth(HOUR);
    passOff(3 * DAY);
    await passBoth(ACCESS_CHECK_EVERY_MS);
    expect(accessState()).toMatchObject({ phase: 'stopped', reason: 'expired' });
  });

  it('a clock set back gains nothing: the day runs out on the time run', async () => {
    await letIn(PERSON, { mode: 'pro', length: '1', checkEveryMs: HOUR });
    google.offline = true;
    await passBoth(HOUR);
    clock.wall -= 10 * DAY;
    await passBoth(DAY);
    expect(accessState()).toMatchObject({ phase: 'stopped', reason: 'expired' });
  });
});

describe('finding 5: a list that echoes no `at` (as the one from before)', () => {
  it('counts the 15 days from the list’s signed time, never from the time access.json says it was heard', async () => {
    // The list's answers without the check's own time, signed again with its key.
    google = new Google((text) => {
      const answer = list.handle(text);
      const { at: _at, ...payload } = JSON.parse(answer.payload) as Record<string, unknown>;
      if (payload['op'] !== 'check') return answer;
      const again = JSON.stringify(payload);
      return {
        payload: again,
        sig: sign('sha256', Buffer.from(again, 'utf8'), list.keys.privateKey).toString('base64'),
      };
    });
    const s = await letIn(PERSON, { mode: 'pro' });
    quit(s);
    google.offline = true;
    passOff(20 * DAY);
    const before = await startOffline();
    expect(accessState()).toMatchObject({ phase: 'locked', reason: 'no-contact' });
    quit(before);
    const kept = JSON.parse(readFileSync(file(), 'utf8')) as { answer: { heardAt: number } };
    writeFileSync(
      file(),
      JSON.stringify({ ...kept, answer: { ...kept.answer, heardAt: clock.wall - MINUTE } }),
    );
    await startOffline();
    expect(accessState()).toMatchObject({ phase: 'locked', reason: 'no-contact' });
  });
});

describe('finding 6: the network coming back never keeps a slow list from being heard', () => {
  it('the network changing every 3 s and a list answering in 6 s: the revoke is heard all the same', async () => {
    const s = await letIn(PERSON, { mode: 'pro' });
    revoke();
    google.delayMs = 6_000;
    for (let i = 0; i < 40 && accessState().phase !== 'stopped'; i++) {
      s.networkBack('the computer is on another network');
      await passBoth(3_000);
    }
    expect(accessState()).toMatchObject({ phase: 'stopped', reason: 'revoked' });
  });

  it('…with checks missed before: the check after one given up runs to its end, so the revoke is heard', async () => {
    const s = await letIn(PERSON, { mode: 'pro' });
    google.offline = true;
    await passBoth(4 * ACCESS_CHECK_EVERY_MS);
    google.offline = false;
    revoke();
    google.delayMs = 6_000;
    for (let i = 0; i < 40 && accessState().phase !== 'stopped'; i++) {
      s.networkBack('the computer is on another network');
      await passBoth(3_000);
    }
    expect(accessState()).toMatchObject({ phase: 'stopped', reason: 'revoked' });
  });

  it('control: the same slow list with the network still: stopped (revoked)', async () => {
    await letIn(PERSON, { mode: 'pro' });
    revoke();
    google.delayMs = 6_000;
    await passBoth(MINUTE);
    expect(accessState()).toMatchObject({ phase: 'stopped', reason: 'revoked' });
  });
});

// The owner, 25 Dec 2026: "how do i log out and log in using different gmail?" (another-gmail.ts).
describe('alpha.31: signed out for another Gmail', () => {
  const asked = () => new AskedFile(dir);
  const signOut = (s: AccessService): void => {
    expect(s.whyNotForget()).toBeNull();
    s.forget();
    quit(s);
  };
  const startAgain = async (): Promise<AccessService> => {
    const s = start({ asked: asked() });
    await clock.move(0);
    return s;
  };
  const approve = (gmail: string, mode: 'pro' | 'simple') =>
    core.answerLink(list.env, { ...linkParams(list.linksFor(gmail)?.approve ?? ''), mode }).kind;

  it('the lock knows nothing of the first Gmail; the same computer is let in for a second one, in its own mode; and the first one’s used token brings nobody back', async () => {
    const first = await letIn(PERSON, { mode: 'pro', asked: asked() });
    // A check of it recorded since its token was used (the list records one a minute): until then the list lets the same
    // computer use that token again (its usedHere, for a Drashti that stopped before it kept its access).
    await passBoth(2 * MINUTE);
    // One left over, as a token used while the folder took no writes leaves it.
    asked().write(PERSON);
    const oldToken = list.tokenFor(PERSON) ?? '';
    signOut(first);
    expect([existsSync(file()), existsSync(asked().file)]).toEqual([false, false]);

    const second = await startAgain();
    expect(second.view()).toMatchObject({ phase: 'locked', reason: null, gmail: null, request: null });
    await second.requestAccess(SECOND_PERSON, '');
    expect(approve(SECOND_PERSON, 'simple')).toBe('done');
    // The first Gmail's token was used: it opens nothing again.
    await passBoth(ACCESS_CHECK_EVERY_MS);
    await second.redeemToken(PERSON, oldToken);
    expect(accessState().phase).toBe('locked');
    await second.redeemToken(SECOND_PERSON, list.tokenFor(SECOND_PERSON) ?? '');
    expect(accessState()).toMatchObject({ phase: 'in', gmail: SECOND_PERSON, mode: 'simple' });
    signOut(second);

    const back = await startAgain();
    // The list still counts the first Gmail as let in here: only the owner’s Give Access Again brings a token.
    await back.requestAccess(PERSON, '');
    expect(back.view().message?.text).toContain('already approved');
    expect(accessState().phase).toBe('locked');
  });

  it('gets round nothing: with no internet after it, the 15 days open nothing', async () => {
    signOut(await letIn(PERSON));
    google.offline = true;
    await startAgain();
    expect(accessState()).toMatchObject({ phase: 'locked', gmail: null });
  });

  it('waits while the list does not answer: nobody could be let in again', async () => {
    const s = await letIn(PERSON);
    expect(s.whyNotForget()).toBeNull();
    google.offline = true;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    expect(s.whyNotForget()).toContain('the access list does not answer');
    google.offline = false;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    expect(s.whyNotForget()).toBeNull();
    // Awake after a night: not before the list has answered again.
    passOff(8 * HOUR);
    expect(s.whyNotForget()).toContain('the access list does not answer');
  });

  it('a data folder that takes no writes: said, and let in as before, at the next start too', async () => {
    const s = await letIn(PERSON, { asked: asked() });
    const kept = readFileSync(file(), 'utf8');
    mkdirSync(`${file()}.writing`);
    expect(s.whyNotForget()).toBe('Drashti could not write in its data folder');
    // Found out only as Drashti quits, or Drashti ends in the middle: the way in goes last, so it is whole.
    asked().write(PERSON);
    expect(() => {
      s.forget();
    }).toThrow();
    expect(readFileSync(file(), 'utf8')).toBe(kept);
    quit(s);
    rmSync(`${file()}.writing`, { recursive: true });
    await startAgain();
    expect(accessState()).toMatchObject({ phase: 'in', gmail: PERSON });
  });

  describe('on Windows, with a file another program holds (its antivirus, reading one just written)', () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    /** The sign-out as Drashti quits, there; its waits counted, never waited. */
    const forgetThere = (s: AccessService): number => {
      const waits = vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out');
      Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
      try {
        s.forget();
        return waits.mock.calls.length;
      } finally {
        if (platform) Object.defineProperty(process, 'platform', platform);
        waits.mockRestore();
        held.clear();
      }
    };

    it('held for a moment: waited out, and signed out', async () => {
      const s = await letIn(PERSON, { asked: asked() });
      asked().write(PERSON);
      held.set('access-request.json', 1).set('access.json.writing', 2).set('access.json', 6);
      expect(forgetThere(s)).toBe(9);
      expect([existsSync(file()), existsSync(asked().file)]).toEqual([false, false]);
    });

    it('the Gmail last asked for held for good: signed out all the same', async () => {
      const s = await letIn(PERSON, { asked: asked() });
      asked().write(PERSON);
      held.set('access-request.json', Infinity);
      forgetThere(s);
      expect(existsSync(file())).toBe(false);
      quit(s);
      await startAgain();
      expect(accessState()).toMatchObject({ phase: 'locked', gmail: null });
    });

    it('the way in held for good: thrown on (and said at the next start), let in as before', async () => {
      const s = await letIn(PERSON, { asked: asked() });
      const kept = readFileSync(file(), 'utf8');
      held.set('access.json', Infinity);
      expect(() => forgetThere(s)).toThrow('EBUSY');
      expect(readFileSync(file(), 'utf8')).toBe(kept);
      quit(s);
      await startAgain();
      expect(accessState()).toMatchObject({ phase: 'in', gmail: PERSON });
    });
  });

  it('an answer on its way meanwhile, a show counted or a minute gone by: nothing writes the first Gmail back', async () => {
    const s = await letIn(PERSON);
    google.delayMs = 5_000;
    await passBoth(ACCESS_CHECK_EVERY_MS);
    s.forget();
    s.count('shows');
    await passBoth(2 * MINUTE);
    expect(existsSync(file())).toBe(false);
  });
});

/*
 * alpha.33: Ask to sign in again, in any order anyone could do it. Four hundred steps by chance for each seed: the owner asks,
 * revokes and gives access again, the person starts, asks, types a token, presses Not Now, answers get lost on the way, the
 * internet goes, days go by. What must hold after every step is said once, below.
 */
describe('asked to sign in again: whatever the order, revoked is out, let in is never locked out, and a token is for one computer', () => {
  const MODEL = placeholderComputer('placeholder-again-owner');
  const THIEF = placeholderComputer('placeholder-again-thief');

  /** The same row of numbers for the same seed (mulberry32). */
  const chance = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const call = (op: string, computer: typeof COMPUTER, fields: Record<string, unknown>, grant?: never) =>
    readAnswer(list.handle(JSON.stringify(callBody(op, computer, fields, grant).body)), list.keys.publicKey);

  it.each([22, 47, 74, 133, 167, 171])(
    'seed %i',
    async (seed) => {
      const next = chance(seed);
      list.mailQuota = 100_000;
      core.letOwnerIn(list.env);
      const mine = call('redeem', MODEL, {
        gmail: PLACEHOLDER_APPROVER,
        token: list.tokenFor(PLACEHOLDER_APPROVER) ?? '',
      });
      const me = {
        gmail: PLACEHOLDER_APPROVER,
        grantId: String(mine['grantId']),
        secret: String(mine['secret']),
      };
      const owner = (op: string, fields: Record<string, unknown>) => {
        list.inTouch([PERSON]);
        expect(call(op, MODEL, { at: list.t, ...fields }, me as never), op).toMatchObject({ ok: true });
      };
      const asked = new MemoryAsked();
      let s = await letIn(PERSON, { asked });
      let revoked = false;
      /** The newest token lets in any one computer (the owner sent it), not one alone (this computer asked for it). */
      let anyones = false;
      const done: string[] = [];
      const said = () => `seed ${String(seed)}: ${done.slice(-12).join(', ')}`;
      const kept = () => (JSON.parse(readFileSync(file(), 'utf8')) as { grantId: string }).grantId;
      const rowOf = (grant: string) => list.sheet.find(COMPUTERS, 'Grant', grant);
      const again = () => accessState().reason === 'again';

      const steps: Record<string, () => Promise<void> | void> = {
        asks: () => {
          if (!revoked) owner('again', { targets: [PERSON] });
        },
        starts: async () => {
          quit(s);
          passOff(Math.floor(next() * 2 * DAY));
          s = start({ asked });
          await clock.move(0);
        },
        requests: async () => {
          if (!again()) return;
          const before = list.mailTo(PERSON).length;
          await s.requestAccess(PERSON, '');
          if (list.mailTo(PERSON).length > before) anyones = false;
        },
        types: async () => {
          if (accessState().phase === 'locked') await s.redeemToken(PERSON, list.tokenFor(PERSON) ?? '');
          await clock.move(0);
        },
        typesAndItsAnswerIsLost: async () => {
          if (accessState().phase !== 'locked') return;
          google.loseNext = true;
          await s.redeemToken(PERSON, list.tokenFor(PERSON) ?? '');
          google.loseNext = false;
        },
        notNow: async () => {
          const wasAgain = again();
          s.notNow();
          await clock.move(0);
          if (wasAgain && !rowOf(kept())?.['Ended']) expect(isLetIn(), said()).toBe(true);
        },
        theft: () => {
          const stolen = list.tokenFor(PERSON) ?? '';
          if (!anyones)
            expect(call('redeem', THIEF, { gmail: PERSON, token: stolen }), said()).toMatchObject({
              ok: false,
              error: 'bad-token',
            });
        },
        offline: () => {
          google.offline = true;
        },
        online: () => {
          google.offline = false;
        },
        waits: () => passBoth(ACCESS_CHECK_EVERY_MS + Math.floor(next() * MINUTE)),
        revokes: () => {
          if (next() > 0.3 || list.sheet.find(PEOPLE, 'Gmail', PERSON)?.['Status'] !== 'approved') return;
          owner('revoke', { target: PERSON });
          revoked = true;
        },
        givesAgain: () => {
          if (!revoked) return;
          owner('regrant', { target: PERSON });
          revoked = false;
          anyones = true;
        },
      };
      const names = Object.keys(steps);
      /** What a person does who is asked: most of the time, so that signing in again is what is tried most. */
      const whenAsked = ['requests', 'types', 'types', 'typesAndItsAnswerIsLost', 'theft', 'online'];
      let signedIn = 0;
      for (let i = 0; i < 400; i++) {
        const from = again() && next() < 0.7 ? whenAsked : [...names, 'asks', 'starts', 'starts'];
        const name = from[Math.floor(next() * from.length)] ?? '';
        const was = kept();
        done.push(name);
        await steps[name]?.();
        if (kept() !== was) signedIn += 1;
        // The hour's limits are tried elsewhere: here each step has its own few minutes.
        passOff(7 * MINUTE);
        const row = rowOf(kept());
        if (row?.['Why ended'] === 'replaced')
          throw new Error(`${said()}: the way in kept here was taken away`);
        if (google.offline) continue;
        // Heard from the list since: a revoked Gmail has nothing open, and one let in is never turned away.
        await passBoth(ACCESS_CHECK_EVERY_MS);
        if (row?.['Ended']) expect(isLetIn(), said()).toBe(false);
        else expect(isLetIn() || again(), `${said()}: ${JSON.stringify(accessState())}`).toBe(true);
      }
      expect(signedIn, 'signed in again at least this often').toBeGreaterThan(5);
    },
    120_000,
  );
});
