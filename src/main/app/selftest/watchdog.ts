import { cutText, plural } from '../../../shared/words/text';
import { exitText } from '../exit-code';

/** The parts of Electron's WebContents the watchdog needs (easy to fake in tests). */
export interface WatchTarget {
  on(
    event: 'render-process-gone',
    listener: (event: unknown, details: { reason: string; exitCode?: number }) => void,
  ): unknown;
  on(event: 'unresponsive' | 'responsive' | 'destroyed', listener: () => void): unknown;
  reload(): void;
  forcefullyCrashRenderer(): void;
  isDestroyed(): boolean;
  /** Its page, to ask where its JavaScript is when it hangs (Sessions 31–36, ROB-1). */
  readonly mainFrame?: { collectJavaScriptCallStack(): Promise<unknown> } | null;
}

/** How long a hung window has to say where its JavaScript is before it is crashed anyway (ROB-1). */
export const STACK_WAIT_MS = 1000;

/** A hung page's JavaScript stack as one line, at most 20 frames, or why there is none. */
export function stackLine(stack: unknown): string {
  const text = typeof stack === 'string' ? stack.trim() : '';
  const frames = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at '));
  if (frames.length > 0) return frames.slice(0, 20).join(' | ');
  return `none (${cutText(text, 200) || 'it gave none'})`;
}

export type WatchdogEventKind =
  | 'crashed'
  | 'reloaded'
  | 'unresponsive'
  | 'responsive'
  | 'hung'
  | 'restarted'
  | 'gave-up'
  | 'render-error'
  | 'retried';

export interface WatchdogEvent {
  window: string;
  kind: WatchdogEventKind;
  reason?: string;
  /** A hung window's JavaScript stack, as one line (Sessions 31–36, ROB-1). */
  stack?: string;
  /** How long restarting a hung window held the main process, in ms (Session 38): its dump is written there first. */
  heldMs?: number;
  /** How a crashed window's process ended (Session 39): its exit code, or its signal on a Mac (exit-code.ts). */
  exit?: string;
  at: number;
}

/** How long Drashti waited as the watchdog restarted a hung window, in words (Session 38). */
function waitWords(heldMs: number, crashFiles: boolean): string {
  const waited = `Drashti waited ${String(Math.round(heldMs))} ms`;
  return crashFiles
    ? `${waited} while it saved the crash file`
    : `${waited}; no crash file while Drashti runs translated`;
}

/** A watchdog event as the log says it (the stack only with the hang that has one). */
export function watchdogLine(e: WatchdogEvent): string {
  return `Watchdog: ${e.window} ${e.kind}${whyText(e)}${e.stack ? `; its JavaScript: ${e.stack}` : ''}`;
}

/** Why, in brackets: the reason, and how a crashed window's process ended (Session 39); or nothing. */
export function whyText(e: Pick<WatchdogEvent, 'reason' | 'exit'>): string {
  const parts = [e.reason, e.exit].filter((p) => p !== undefined && p !== '');
  return parts.length > 0 ? ` (${parts.join(', ')})` : '';
}

export interface WatchdogOptions {
  /** How long a renderer may stay unresponsive before it is restarted; null: never, only said. */
  hangMs?: number | null;
  /** Give up after this many crashes within a minute (a crash loop). */
  maxCrashesPerMinute?: number;
  /** Waits before each successive reload: the first crash reloads almost at once. */
  backoffMs?: readonly number[];
}

/** After giving up on a window (a crash loop), it is tried again this long after (Session 23)... */
export const RETRY_FIRST_MS = 2 * 60_000;
/** ...and then this long after each time it gives up again. */
export const RETRY_AGAIN_MS = 10 * 60_000;

interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  now: () => number;
}

const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => {
    clearTimeout(h as NodeJS.Timeout);
  },
  now: () => Date.now(),
};

/**
 * Keeps renderer processes alive. A crashed renderer is reloaded (with
 * back-off, and not forever in a crash loop); a hung one is restarted after
 * `hangMs`. Output windows are separate processes, so the operator window
 * crashing or reloading never touches what the screens show.
 */
export class RendererWatchdog {
  readonly events: WatchdogEvent[] = [];
  // Each window's own (S1-1, the alpha.24 bug hunt): by its page, never by its name, which two windows may share (two
  // TVs of one model are named after their display) and a window made again for a screen of that name keeps.
  /** When each window was last reloaded after a render error, or tried again (x53). */
  private readonly renderReloads = new Map<WatchTarget, number>();
  /** Windows with a reload for a render error on its way: what their old page still says is not a new failure. */
  private readonly renderReloading = new Set<WatchTarget>();
  /** How each window's page is loaded again after a render error, when not by a reload (a page that failed to load). */
  private readonly ownReloads = new Map<WatchTarget, () => void>();
  /** Windows given up on because their picture failed again after a reload (x53): Stopped until it draws again. */
  private readonly renderGaveUp = new Set<WatchTarget>();
  /** Each watched window's "try it again now" (Screens' Try again, Session 23). */
  private readonly retries = new Map<WatchTarget, (why: string) => void>();
  /** Each watched window's own give-up, its tries afresh, and its reload soon (x53), from its watch. */
  private readonly states = new Map<
    WatchTarget,
    { giveUp: (why: string) => void; settle: () => void; reloadSoon: (why: string) => void }
  >();
  /** Hung windows waiting to say where their JavaScript is, each with what to do if it stops first. */
  private readonly askingStack = new Map<WatchTarget, () => void>();

  constructor(
    /** Each event, with its window's page: the one window it is about, whatever its name (S1-1). */
    private readonly onEvent: (e: WatchdogEvent, page: WatchTarget) => void = () => undefined,
    private readonly timers: Timers = realTimers,
    /** Whether this run keeps crash files (crash-files.ts): then a restart writes the hung window's dump first. */
    private readonly crashFiles = true,
    /** Whose exit codes these are (Session 39): Windows' are given in hex, a Mac's crash by its signal. */
    private readonly platform: NodeJS.Platform = process.platform,
    /** Told just before a window's page is loaded again (windows/keyboard-stays.ts). */
    private readonly loading: (page: WatchTarget) => void = () => undefined,
  ) {}

  private record(
    page: WatchTarget,
    window: string,
    kind: WatchdogEventKind,
    reason?: string,
    more: Pick<WatchdogEvent, 'stack' | 'heldMs' | 'exit'> = {},
  ): void {
    const { stack, heldMs, exit } = more;
    const e: WatchdogEvent = {
      window,
      kind,
      at: this.timers.now(),
      ...(reason ? { reason } : {}),
      ...(stack ? { stack } : {}),
      ...(heldMs === undefined ? {} : { heldMs }),
      ...(exit ? { exit } : {}),
    };
    this.events.push(e);
    if (this.events.length > 200) this.events.shift();
    this.onEvent(e, page);
  }

  /**
   * A window's page failed as it drew, and said so (Session 23): its process is healthy, so nothing
   * else would notice. It is reloaded through the same reload a crash gets, once. If it fails again within
   * a minute of that reload (x53; the owner's Q60-31 bug hunt, x52's D6a: until then it was left black for
   * good, counted as showing, nobody told), it is given up on as a crash loop is: Stopped and said, tried
   * again by itself 2 minutes later (then 10), and back as soon as it draws again (drawsAgain). An error its
   * old page says before the reload is not its failing again; one after it is (a page loaded again can fail at
   * once, and missing that left it black and counted as showing).
   */
  renderError(target: WatchTarget, name: string, reason: string, reload?: () => void): void {
    if (this.renderGaveUp.has(target) || this.renderReloading.has(target)) return;
    const now = this.timers.now();
    const last = this.renderReloads.get(target);
    this.record(target, name, 'render-error', reason);
    // A page that failed to load is loaded again as itself (Session 31), not reloaded at the failed address.
    if (reload) this.ownReloads.set(target, reload);
    if (last !== undefined && now - last < 60_000) {
      this.renderGaveUp.add(target);
      this.giveUp(target, name, 'its picture failed again after a reload');
      return;
    }
    this.renderReloading.add(target);
    this.timers.setTimeout(() => {
      this.renderReloading.delete(target);
      // Gone meanwhile: nothing kept of it (its 'destroyed' has forgotten it already).
      if (target.isDestroyed()) return;
      this.renderReloads.set(target, this.timers.now());
      this.loadAgain(target);
      this.record(target, name, 'reloaded');
    }, 100);
  }

  /** A window's page loaded again: as itself, if it once failed to load (Session 31); else reloaded. */
  private loadAgain(target: WatchTarget): void {
    const own = this.ownReloads.get(target);
    this.loading(target);
    if (own) own();
    else target.reload();
  }

  /** Given up on (a crash loop, or a picture that fails again after a reload: x53): its watch's give-up, or said. */
  private giveUp(target: WatchTarget, name: string, why: string): void {
    const state = this.states.get(target);
    if (state) state.giveUp(why);
    else this.record(target, name, 'gave-up', why);
  }

  /**
   * A window given up on because its picture kept failing draws again (x53): its page drew a change after its last
   * failure, as its boundary tries each change. No longer given up on; nothing reloaded.
   */
  drawsAgain(target: WatchTarget): void {
    if (!this.renderGaveUp.delete(target)) return;
    this.states.get(target)?.settle();
  }

  /**
   * What kept bringing a window down was taken off the show (x53: a video it went down on twice within a minute): it
   * is loaded again now, its crash count and any give-up afresh, never after its longer back-off, or never at all.
   */
  tookOff(target: WatchTarget, why: string): void {
    this.renderGaveUp.delete(target);
    this.states.get(target)?.reloadSoon(why);
  }

  /**
   * Held for the owner (QA23-HEARTBEAT-1, A): an output its heartbeat restarted again and again, stuck once more, is
   * given up on without a crash: kept as it is, said, and tried again by itself 2 minutes on (then 10), as a crash
   * loop is.
   */
  stopTrying(target: WatchTarget, name: string, why: string): void {
    this.giveUp(target, name, why);
  }

  /** Held for the owner (QA23-HEARTBEAT-1, A): a window given up on is back by itself, its page drawing: no retry. */
  backByItself(target: WatchTarget): void {
    this.states.get(target)?.settle();
  }

  /**
   * A window judged stuck from outside (an output whose heartbeat stopped, Session 23): it is
   * crashed, and the crash path reloads it, as a hang Chromium noticed would be.
   */
  stuck(target: WatchTarget, name: string, reason: string): void {
    this.hung(target, name, reason);
  }

  /**
   * A hung window is asked where its JavaScript is before it is crashed into the reload (Sessions 31–36,
   * ROB-1): Chromium stops the page's script for a moment to give its stack, so the 'hung' event (and the
   * log) says what it was stuck in. One that does not answer within STACK_WAIT_MS is crashed anyway, and
   * one that stops by itself meanwhile is left to the crash path.
   */
  private hung(target: WatchTarget, name: string, reason: string): void {
    let frame: WatchTarget['mainFrame'];
    try {
      frame = target.isDestroyed() || this.askingStack.has(target) ? null : target.mainFrame;
    } catch {
      // Its page is already gone.
      frame = null;
    }
    if (!frame) {
      if (this.askingStack.has(target)) return;
      this.record(target, name, 'hung', reason);
      this.restart(target, name);
      return;
    }
    let timer: unknown = null;
    const finish = (stack: string, crash: boolean) => {
      if (this.askingStack.get(target) !== stopped) return;
      this.askingStack.delete(target);
      if (timer !== null) this.timers.clearTimeout(timer);
      this.record(target, name, 'hung', reason, { stack });
      if (crash) this.restart(target, name);
    };
    const stopped = () => {
      finish('none (it stopped first)', false);
    };
    this.askingStack.set(target, stopped);
    timer = this.timers.setTimeout(() => {
      finish(`none (no answer within ${String(STACK_WAIT_MS)} ms)`, true);
    }, STACK_WAIT_MS);
    frame.collectJavaScriptCallStack().then(
      (stack) => {
        finish(stackLine(stack), true);
      },
      (error: unknown) => {
        finish(`none (${String(error)})`, true);
      },
    );
  }

  /**
   * Crash a hung window into its reload (the crash path reloads it), and say how long that held the main
   * process (Session 38): with crash files kept, Electron writes the window's dump inside the main process
   * first, and every slide change waits meanwhile (Session 37: 40–443 ms on Windows, about a quarter of a
   * second on the dev Mac, up to 1.15 s on CI's Mac VM). Timed on the watchdog's own clock; the hang itself
   * (and its stack) is recorded before, so if the dump stopped Drashti, the journal still says it hung.
   */
  private restart(target: WatchTarget, name: string): void {
    if (target.isDestroyed()) return;
    const started = this.timers.now();
    target.forcefullyCrashRenderer();
    const heldMs = Math.max(0, this.timers.now() - started);
    this.record(target, name, 'restarted', waitWords(heldMs, this.crashFiles), { heldMs });
  }

  /** Try a window again now (after it was given up on): false when it is not watched. */
  retryNow(target: WatchTarget, why = 'asked to'): boolean {
    const retry = this.retries.get(target);
    if (!retry) return false;
    retry(why);
    return true;
  }

  watch(target: WatchTarget, name: string, options: WatchdogOptions = {}): void {
    const hangMs = options.hangMs === undefined ? 5000 : options.hangMs;
    const maxCrashes = options.maxCrashesPerMinute ?? 5;
    const backoff = options.backoffMs ?? [100, 1000, 2000, 5000];
    const crashes: number[] = [];
    let hangTimer: unknown = null;
    let reloadTimer: unknown = null;
    let retryTimer: unknown = null;
    let gaveUp = false;
    /** How many times it was given up on: the first is tried again sooner. */
    let gaveUpTimes = 0;

    // Given up on: tried again, its crash count starting afresh (Session 23). A try is its reload: a picture failing
    // again soon after it is given up on again (x53), and one given up on for that is no longer.
    const retry = (why: string) => {
      if (retryTimer !== null) this.timers.clearTimeout(retryTimer);
      retryTimer = null;
      if (target.isDestroyed()) return;
      crashes.length = 0;
      gaveUp = false;
      this.renderGaveUp.delete(target);
      this.renderReloads.set(target, this.timers.now());
      this.loadAgain(target);
      this.record(target, name, 'retried', why);
    };
    this.retries.set(target, retry);

    // Given up on (a crash loop, or its picture failing again after a reload: x53): no reload meanwhile (one may still
    // wait from the crash before), only the retry, sooner the first time.
    const giveUp = (why: string) => {
      if (!gaveUp) {
        this.record(target, name, 'gave-up', why);
        if (reloadTimer !== null) this.timers.clearTimeout(reloadTimer);
        reloadTimer = null;
        gaveUpTimes++;
        const wait = gaveUpTimes === 1 ? RETRY_FIRST_MS : RETRY_AGAIN_MS;
        retryTimer = this.timers.setTimeout(() => {
          retry(`${Math.round(wait / 60_000)} minutes after giving up`);
        }, wait);
      }
      gaveUp = true;
    };
    // Its tries afresh (x53): no longer given up on, its crashes forgotten.
    const settle = () => {
      if (retryTimer !== null) this.timers.clearTimeout(retryTimer);
      retryTimer = null;
      crashes.length = 0;
      gaveUp = false;
    };
    // What brought it down was taken off (x53): loaded again almost at once, as after a first crash.
    const reloadSoon = (why: string) => {
      settle();
      if (reloadTimer !== null) this.timers.clearTimeout(reloadTimer);
      reloadTimer = this.timers.setTimeout(() => {
        reloadTimer = null;
        if (target.isDestroyed()) return;
        this.loading(target);
        target.reload();
        this.record(target, name, 'reloaded', why);
      }, backoff[0] ?? 100);
    };
    this.states.set(target, { giveUp, settle, reloadSoon });

    const cancelHang = () => {
      if (hangTimer !== null) this.timers.clearTimeout(hangTimer);
      hangTimer = null;
    };

    target.on('render-process-gone', (_event, details) => {
      cancelHang();
      this.askingStack.get(target)?.();
      if (details.reason === 'clean-exit' || target.isDestroyed()) return;
      const exit = exitText(details.exitCode, details.reason, this.platform);
      this.record(target, name, 'crashed', details.reason, exit ? { exit } : {});
      const now = this.timers.now();
      crashes.push(now);
      while (crashes.length > 0 && now - (crashes[0] ?? now) > 60_000) crashes.shift();
      if (crashes.length > maxCrashes) {
        giveUp(`${crashes.length} crashes in a minute`);
        return;
      }
      const wait = backoff[Math.min(crashes.length - 1, backoff.length - 1)] ?? 1000;
      if (reloadTimer !== null) this.timers.clearTimeout(reloadTimer);
      reloadTimer = this.timers.setTimeout(() => {
        reloadTimer = null;
        if (target.isDestroyed()) return;
        this.loading(target);
        target.reload();
        this.record(target, name, 'reloaded');
      }, wait);
    });

    target.on('unresponsive', () => {
      this.record(target, name, 'unresponsive');
      cancelHang();
      if (hangMs === null) return;
      hangTimer = this.timers.setTimeout(() => {
        hangTimer = null;
        if (target.isDestroyed()) return;
        // Crashing it hands over to the crash path above, which reloads it.
        this.hung(target, name, `unresponsive for ${hangMs} ms`);
      }, hangMs);
    });

    target.on('responsive', () => {
      if (hangTimer !== null || hangMs === null) this.record(target, name, 'responsive');
      cancelHang();
    });

    target.on('destroyed', () => {
      cancelHang();
      this.askingStack.get(target)?.();
      if (reloadTimer !== null) this.timers.clearTimeout(reloadTimer);
      if (retryTimer !== null) this.timers.clearTimeout(retryTimer);
      this.retries.delete(target);
      this.states.delete(target);
      // A window made again for the same screen starts afresh (x53): never left given up on, never loaded again
      // through the closed window's own loader, its last reload forgotten (S1-1); another window of its name is left
      // as it is.
      this.renderGaveUp.delete(target);
      this.renderReloading.delete(target);
      this.renderReloads.delete(target);
      this.ownReloads.delete(target);
    });
  }
}

/**
 * Should closing the operator window ask first? Only while screens are showing something, or (since
 * Session 23) the stream is on air or recording.
 */
export function shouldConfirmQuit(
  outputsShowing: number,
  alreadyConfirmed: boolean,
  disabled: boolean,
  streamInUse = false,
): boolean {
  return !disabled && !alreadyConfirmed && (outputsShowing > 0 || streamInUse);
}

/** "1 screen is showing", "3 screens are showing". */
const screensShowing = (n: number) => `${plural(n, 'screen')} ${n === 1 ? 'is' : 'are'} showing`;

const andList = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;

/** What the quit question says: the screens showing, and the stream on air or recording (Session 23). */
export function quitDetail(showing: number, stream: { live: boolean; recording: boolean }): string {
  if (!stream.live && !stream.recording)
    return `${screensShowing(showing)}. If Drashti quits, ${showing === 1 ? 'it goes' : 'they go'} black.`;
  const doing = stream.live
    ? `the stream is ${stream.recording ? 'on air and recording' : 'on air'}`
    : 'Drashti is recording';
  const said = showing > 0 ? `${screensShowing(showing)}, and ${doing}` : doing;
  const ends = [
    ...(showing > 0 ? ['the screens go black'] : []),
    ...(stream.live ? ['the stream ends'] : []),
    ...(stream.recording ? ['the recording stops'] : []),
  ];
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}. If Drashti quits, ${andList(ends)}.`;
}
