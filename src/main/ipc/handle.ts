import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { STOPPED_REFUSAL } from '../../shared/access/access';
import type { InvokeChannel, InvokeResult } from '../../shared/bridge/ipc';
import { isDamage } from '../library/pdf/pages';
import { ipcRequestAllowed } from '../security/ipc-authority';

/**
 * The slowest time each channel's handler has taken in the main process
 * since the last reset (milliseconds). Everything the show does passes
 * through the main process, so a slow handler delays it: diagnostics and
 * tests read this.
 */
export const handlerTimes = new Map<string, number>();

/**
 * Access by Gmail (Session 54): whether a request may run, asked before every one. While this computer is not let
 * in, only the lock screen's requests and Quit run (and, in a self-test, Drashti's own pages but the operator
 * window, showing only the self-test's placeholder content): anything else is refused before its handler runs,
 * whatever page sent it and whatever its devtools typed.
 */
let access: ((channel: string, event: IpcMainInvokeEvent) => boolean) | null = null;

/** Set the gate every request passes (null: none, as in the tests that need none). */
export function gateChannels(mayRun: ((channel: string, event: IpcMainInvokeEvent) => boolean) | null): void {
  access = mayRun;
}

/**
 * While `locked()` is true, these channels answer their refusal instead of running (Simple Mode), but a request a
 * channel's bounds say is within them (Simple Mode's offers since Session 55, Part 18).
 */
let lock: {
  locked: () => boolean;
  refusals: ReadonlyMap<string, () => unknown>;
  bounds: ReadonlyMap<string, (args: readonly unknown[]) => boolean>;
} | null = null;

/**
 * Refuse the listed channels while `locked()` says so; each answers what its refusal gives. `bounds`: of those, the
 * ones that run while locked when a request (its arguments as sent) is within their bounds. Left out, none runs: the
 * lock fails closed.
 */
export function lockChannels(
  locked: () => boolean,
  refusals: ReadonlyMap<InvokeChannel, () => unknown>,
  bounds: ReadonlyMap<InvokeChannel, (args: readonly unknown[]) => boolean> = new Map(),
): void {
  lock = { locked, refusals, bounds };
}

/**
 * What a request on this channel gets instead of running now, or undefined when it may run: Simple Mode's
 * refusal (Session 54, E5: roles, and their admin lock, are gone). A bounded channel's request runs when its
 * arguments (`args`, as sent) are within its bounds; asked with none (the network's refusedNow), it is refused.
 */
export function refusalFor(channel: string, args?: readonly unknown[]): (() => unknown) | undefined {
  if (!lock?.locked()) return undefined;
  const within = lock.bounds.get(channel);
  if (within && args !== undefined && within(args)) return undefined;
  return lock.refusals.get(channel);
}

/**
 * Whether a request on this channel would be refused now (Simple Mode): the network asks the same, with no arguments,
 * so a bounded channel is refused to a phone or Companion (Simple Mode's offers are its window's).
 */
export function refusedNow(channel: InvokeChannel): boolean {
  return refusalFor(channel) !== undefined;
}

/**
 * Why a request let in earlier is refused now, or null when it may still go ahead (sec27c SHOULD-1, lead review
 * SHOULD-B1). For a request that waits (a store's queue, or an import giving way: gw) before what it changes: the
 * gates handle() asked before its handler ran, asked again: its page's authority ('page'), the access gate ('access')
 * and Simple Mode's lock ('simple', asked with the request's arguments, `args` as sent; asked with none, a bounded
 * channel is refused).
 */
export function refusedLater(
  channel: InvokeChannel,
  event: IpcMainInvokeEvent,
  args?: readonly unknown[],
): 'page' | 'access' | 'simple' | null {
  if (!ipcRequestAllowed(event, channel)) return 'page';
  if (access && !access(channel, event)) return 'access';
  return refusalFor(channel, args) ? 'simple' : null;
}

/**
 * Before a request that may write to the library runs, what to wait for (Session 16): while an
 * import runs, it gives way between files, so the write never waits for the import's group inside
 * the main process (where every slide change would wait with it). Null: run at once. The wait
 * resolves with what to call once the request has run.
 */
let giveWay: ((channel: string) => Promise<() => void> | null) | null = null;

export function setGiveWay(wait: ((channel: string) => Promise<() => void> | null) | null): void {
  giveWay = wait;
}

/** The same wait for a phone's request, which does as the window's own on this channel (network-service.ts). */
export const giveWayFor = (channel: InvokeChannel): Promise<() => void> | null => giveWay?.(channel) ?? null;

/** The performance check's watch (Session 15): told of every request answered, and how long it took. */
let heard: ((channel: string, ms: number) => void) | null = null;

export function hearHandled(listener: ((channel: string, ms: number) => void) | null): void {
  heard = listener;
}

/**
 * The log of every operator request (alpha.21, logs for 100+ installs (a)): told, for each channel `logged` says,
 * how each request went (done, not done, refused, failed). Never its arguments or its answer.
 */
let told: {
  logged: (channel: string) => boolean;
  tell: (channel: string, outcome: string, error?: unknown) => void;
} | null = null;
const loggedChannels = new Map<string, boolean>();

export function tellRequests(listener: typeof told): void {
  told = listener;
  loggedChannels.clear();
}

/** The listener, for a channel it logs; null for any other (asked once a channel). */
function tellerFor(channel: string): ((outcome: string, error?: unknown) => void) | null {
  const t = told;
  if (!t) return null;
  let logged = loggedChannels.get(channel);
  if (logged === undefined) {
    logged = t.logged(channel);
    loggedChannels.set(channel, logged);
  }
  return logged
    ? (outcome, error) => {
        try {
          t.tell(channel, outcome, error);
        } catch {
          // The log is never in a request's way.
        }
      }
    : null;
}

/**
 * A change the library file or its drive refused (alpha.31: full, held by another program, read-only): `words` gives
 * what to say of it, null for any other error, and `tell` says it to the operator.
 */
let unsaved: { words: (error: unknown) => string | null; tell: (words: string) => void } | null = null;

export function sayUnsaved(says: typeof unsaved): void {
  unsaved = says;
}

/**
 * What a request whose handler threw answers: not done, in words, in the shape its own refusal has (the slide editor
 * waited at "Saving…" for ever for an answer that never came, and nothing said why). `again`: only for now, so an Undo
 * keeps its step to be pressed again (renderer library/undo/undo.ts); never for a damaged library, where a step refused
 * every time would stand before all the others. Any other error is thrown on.
 */
function answerFor(channel: string, error: unknown, changes: boolean): unknown {
  const words = unsaved?.words(error) ?? null;
  if (words === null) throw error;
  // Always, answered or not: a few never look at their answer.
  if (changes) unsaved?.tell(words);
  const refusal = lock?.refusals.get(channel)?.() as { ok?: unknown; message?: unknown } | null | undefined;
  if (refusal?.ok === false && typeof refusal.message === 'string')
    return { ...refusal, message: words, again: !isDamage(error) };
  throw error;
}

/** How an answer went: an `{ ok: false }` answer is not done. */
const outcomeOf = (answer: unknown): string =>
  answer !== null && typeof answer === 'object' && (answer as { ok?: unknown }).ok === false
    ? 'not done'
    : 'done';

function note(channel: string, started: number): void {
  const ms = performance.now() - started;
  if (ms > (handlerTimes.get(channel) ?? 0)) handlerTimes.set(channel, ms);
  heard?.(channel, ms);
}

/**
 * Register a handler for a request/response channel from the shared contract.
 * Arguments arrive as `unknown`: handlers must validate them. Calls from pages
 * outside their Main-assigned window, main frame or channel authority are rejected before the handler runs.
 */
export function handle<C extends InvokeChannel>(
  channel: C,
  handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => InvokeResult<C> | Promise<InvokeResult<C>>,
): void {
  ipcMain.handle(channel, (event, ...args: unknown[]) => {
    if (!ipcRequestAllowed(event, channel)) throw new Error('Refused IPC request.');
    const tell = tellerFor(channel);
    if (access && !access(channel, event)) {
      tell?.('refused (not let in)');
      throw new Error(STOPPED_REFUSAL);
    }
    const refusal = refusalFor(channel, args);
    if (refusal) {
      tell?.('refused (Simple Mode)');
      return refusal();
    }
    const run = () => {
      const started = performance.now();
      let result: InvokeResult<C> | Promise<InvokeResult<C>>;
      try {
        result = handler(event, ...args);
      } catch (error) {
        tell?.('failed', error);
        return answerFor(channel, error, tell !== null) as InvokeResult<C>;
      }
      // Time the synchronous part: that is what blocks the main process.
      note(channel, started);
      if (result instanceof Promise)
        return result.then(
          (answer) => {
            tell?.(outcomeOf(answer));
            return answer;
          },
          (error: unknown) => {
            tell?.('failed', error);
            return answerFor(channel, error, tell !== null) as InvokeResult<C>;
          },
        );
      tell?.(outcomeOf(result));
      return result;
    };
    const waiting = giveWay?.(channel) ?? null;
    if (!waiting) return run();
    return waiting.then(async (done) => {
      try {
        // Let in before the wait; every gate asked again now its turn has come (gw): one that closed while it waited
        // refuses it as that gate does before a wait, and says so in the log the same way.
        const later = refusedLater(channel, event, args);
        if (later === 'page') {
          if (tell)
            unsaved?.tell(
              'A change was not saved: its window closed while the library was busy. Make it again.',
            );
          throw new Error('Refused IPC request.');
        }
        if (later === 'access') {
          tell?.('refused (not let in)');
          throw new Error(STOPPED_REFUSAL);
        }
        if (later === 'simple') {
          tell?.('refused (Simple Mode)');
          return refusalFor(channel, args)?.();
        }
        return await run();
      } finally {
        done();
      }
    });
  });
}

/**
 * A request a page's preload makes synchronously, answered at once (Sessions 39–40: the appearance a page draws
 * in, before it draws anything). Only Drashti's own pages are answered; any other gets null.
 */
export function handleSync(channel: string, answer: (event: IpcMainEvent) => unknown): void {
  ipcMain.on(channel, (event) => {
    event.returnValue = ipcRequestAllowed(event, channel) ? answer(event) : null;
  });
}
