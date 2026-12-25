import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { StreamResult, StreamStatus } from '../../shared/stream/stream';
import { endStream, type EndStreamParts } from './end-stream';

/*
 * secfix27 endfirst (the lead's 21:23 and 21:28): End the stream… ends the stream first, always. Reading the profile
 * in use (the library) and starting YouTube's end of its broadcast come after, and a failure in either goes to the log
 * alone: the stream did end, so End says that it did. The log line names the failure by its kind only, never by its
 * own words (no path, no profile's name, no key). Made-up ids and failures only.
 */

const ENDED: StreamResult = { ok: true, status: { live: { state: 'off' } } as unknown as StreamStatus };
const NOT_ON_AIR: StreamResult = { ok: false, message: 'The stream is not on air.' };
const LINE = 'The stream ended; any YouTube broadcast of its profile was not ended with it';
/** Words a failure may carry that the log must never get. */
const NEVER_LOGGED = ['placeholder-home', 'Placeholder Sabha', 'placeholder thrown words'];

/** A failure as the library gives one: its own words carry a path and a profile's name. */
function libraryFailure(more: Record<string, unknown> = { code: 'SQLITE_BUSY' }): Error {
  return Object.assign(
    new Error('could not read /placeholder-home/placeholder-library.db for “Placeholder Sabha”'),
    more,
  );
}

/** endStream's parts as stand-ins: the stream on air, its profile read, YouTube's end started; each may be changed. */
function parts(over: Partial<Omit<EndStreamParts, 'warn'>> = {}) {
  return {
    end: vi.fn<EndStreamParts['end']>(over.end ?? (() => ENDED)),
    profileInUse: vi.fn<EndStreamParts['profileInUse']>(over.profileInUse ?? (() => 'placeholder-profile')),
    streamEnded: vi.fn<EndStreamParts['streamEnded']>(over.streamEnded),
    warn: vi.fn<EndStreamParts['warn']>(),
  };
}

/** endStream's answer, or what it threw: a row then fails by its assertion, never by the throw. */
function outcomeOf(p: EndStreamParts): StreamResult | { threw: string } {
  try {
    return endStream(p);
  } catch (error) {
    return { threw: error instanceof Error ? error.name : typeof error };
  }
}

/** The log's lines, each checked for words it must never carry. */
function logged(warn: ReturnType<typeof parts>['warn']): string[] {
  const lines = warn.mock.calls.map(([line]) => line);
  for (const line of lines) {
    for (const words of NEVER_LOGGED) expect(line, 'the log line').not.toContain(words);
  }
  return lines;
}

describe('End the stream… ends the stream first, whatever the library or YouTube does (endfirst)', () => {
  it('a profile in use that cannot be read: the stream still ends, End says so, and the log says why', () => {
    const p = parts({
      profileInUse: () => {
        throw libraryFailure();
      },
    });
    expect(outcomeOf(p), 'End answers that the stream ended').toBe(ENDED);
    expect(p.end, 'the stream is ended, once').toHaveBeenCalledTimes(1);
    expect(p.streamEnded, 'no profile to end on YouTube').not.toHaveBeenCalled();
    expect(logged(p.warn)).toEqual([`${LINE} (Error SQLITE_BUSY)`]);
  });

  it('YouTube’s end that cannot be started after the stream ended: End still says it ended, and the log says why', () => {
    const thrown: unknown = 'placeholder thrown words';
    for (const [failure, kind] of [
      [libraryFailure({ name: 'SqliteError', code: 'SQLITE_BUSY' }), 'SqliteError SQLITE_BUSY'],
      [libraryFailure({ code: 'open /placeholder-home/placeholder-library.db' }), 'Error'],
      [libraryFailure({ name: 'Placeholder Sabha', code: 42 }), 'Error'],
      [thrown, 'string'],
    ] as const) {
      const p = parts({
        streamEnded: () => {
          throw failure;
        },
      });
      expect(outcomeOf(p), `End answers that the stream ended (${kind})`).toBe(ENDED);
      expect(p.end, kind).toHaveBeenCalledTimes(1);
      expect(p.streamEnded, kind).toHaveBeenCalledWith('placeholder-profile');
      expect(logged(p.warn), kind).toEqual([`${LINE} (${kind})`]);
    }
  });

  it('the profile read: YouTube’s end is asked for that profile once, after the stream ended, and nothing is logged', () => {
    const p = parts();
    expect(outcomeOf(p)).toBe(ENDED);
    expect(p.end).toHaveBeenCalledTimes(1);
    expect(p.streamEnded).toHaveBeenCalledTimes(1);
    expect(p.streamEnded).toHaveBeenCalledWith('placeholder-profile');
    expect(p.streamEnded.mock.invocationCallOrder[0], 'after the stream ended').toBeGreaterThan(
      p.end.mock.invocationCallOrder[0] ?? Infinity,
    );
    expect(p.profileInUse.mock.invocationCallOrder[0]).toBeGreaterThan(
      p.end.mock.invocationCallOrder[0] ?? Infinity,
    );
    expect(p.warn).not.toHaveBeenCalled();
  });

  it('a stream not on air: the refusal is the answer, and nothing is ended on YouTube or logged', () => {
    const p = parts({ end: vi.fn(() => NOT_ON_AIR) });
    expect(outcomeOf(p)).toBe(NOT_ON_AIR);
    expect(p.profileInUse).not.toHaveBeenCalled();
    expect(p.streamEnded).not.toHaveBeenCalled();
    expect(p.warn).not.toHaveBeenCalled();
  });
});

describe('Main’s End the stream… (index.ts) is endStream, after the operator confirmed (endfirst)', () => {
  const main = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
  /** Main's End handler: from its handle( to the next handler's. */
  function endHandler(): string {
    const from = main.indexOf('handle(IPC.stream.end,');
    const to = main.indexOf('handle(IPC.stream.', from + 1);
    return from >= 0 && to > from ? main.slice(from, to) : '';
  }

  it('asks endStream with the service’s end, the profile in use and YouTube’s end, and never reads every profile first', () => {
    const body = endHandler();
    expect(body).toMatch(
      /if \(!fromOperator\(e\) \|\| !confirmedSchema\.safeParse\(confirm\)\.success\)\s*return \{ ok: false as const, message: 'Ending the stream needs the operator to confirm it\.' \};\s*(\/\/[^\n]*\n\s*)*return endStream\(\{\s*end: \(\) => streaming\.end\(\),\s*profileInUse: \(\) => streaming\.activeProfile\(\)\.id,\s*streamEnded: \(profileId\) => youtube\.streamEnded\(profileId\),\s*drained: \(\) => streaming\.drained\(\),\s*warn: \(line\) => log\.warn\(line\),\s*\}\);\s*\}\);\s*$/u,
    );
    expect(body).not.toContain('profilesView(');
  });
});

/*
 * endtail27 (the lead's ruling of 3 Dec 2026, 23:19): End lets the places on air take what was encoded before End, so
 * YouTube's end of the broadcast comes after that drain (drained()), never before it. End still answers at once, and
 * the profile is read right after end(): the one that was on air, even if the operator switches profile meanwhile.
 */
describe('End the stream…: YouTube’s end of the broadcast waits for the places’ drain (endtail27)', () => {
  /** endStream's parts with a drain the row ends: drained() resolves (or fails) when the row says so. */
  function drainingParts(over: Partial<Omit<EndStreamParts, 'warn'>> = {}) {
    let finish = (): void => undefined;
    let fail = (_error: unknown): void => undefined;
    const drain = new Promise<void>((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
    // A failed drain that endStream never took is the row's to see, not an unhandled rejection.
    drain.catch(() => undefined);
    const p = { ...parts(over), drained: vi.fn(() => drain) };
    return { p, over: finish, fail, settle: () => new Promise((r) => setImmediate(r)) };
  }

  it('R6: YouTube’s end is not asked until drained() resolves, then once, for the profile read right after end()', async () => {
    let profile = 'placeholder-profile';
    const { p, over, settle } = drainingParts({ profileInUse: vi.fn(() => profile) });
    expect(outcomeOf(p as EndStreamParts), 'End answers at once').toBe(ENDED);
    expect(p.profileInUse, 'the profile on air is read right after end()').toHaveBeenCalledTimes(1);
    // The operator switches profile while the places drain.
    profile = 'placeholder-other-profile';
    await settle();
    expect(p.streamEnded, 'not while the places drain').not.toHaveBeenCalled();
    over();
    await settle();
    expect(p.streamEnded).toHaveBeenCalledTimes(1);
    expect(p.streamEnded).toHaveBeenCalledWith('placeholder-profile');
    expect(p.warn).not.toHaveBeenCalled();
  });

  it('R6: a drain that fails is warned by its kind, and YouTube’s end is never asked twice or from it', async () => {
    const { p, fail, settle } = drainingParts();
    expect(outcomeOf(p as EndStreamParts)).toBe(ENDED);
    fail(libraryFailure({ name: 'SqliteError', code: 'SQLITE_BUSY' }));
    await settle();
    expect(p.streamEnded).not.toHaveBeenCalled();
    expect(logged(p.warn)).toEqual([`${LINE} (SqliteError SQLITE_BUSY)`]);
  });

  it('R6: YouTube’s end that throws after the drain is warned by its kind, once', async () => {
    const { p, over, settle } = drainingParts({
      streamEnded: () => {
        throw libraryFailure({ code: 'ECONNRESET' });
      },
    });
    expect(outcomeOf(p as EndStreamParts)).toBe(ENDED);
    expect(p.warn, 'nothing said before the drain is over').not.toHaveBeenCalled();
    over();
    await settle();
    expect(p.streamEnded).toHaveBeenCalledTimes(1);
    expect(logged(p.warn)).toEqual([`${LINE} (Error ECONNRESET)`]);
  });

  it('R6: Main’s End the stream… hands endStream the service’s drained()', () => {
    const main = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    const from = main.indexOf('handle(IPC.stream.end,');
    const body = main.slice(from, main.indexOf('handle(IPC.stream.', from + 1));
    expect(body).toContain('drained: () => streaming.drained(),');
  });
});
