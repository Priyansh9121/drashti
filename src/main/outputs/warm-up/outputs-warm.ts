import type { OutputWarmUpEnd, ScreenRole } from '../../../shared/screens/screens';
import { drewEveryScene } from './warm-up-choice';

/*
 * An output's own GPU warm-up once this GPU process has warmed one up (bh-outputs, the lead's ruling of 16 Dec 2026 for
 * the owner: X21's rule, stream/stream-warm.ts, extended to the outputs). Each output page warmed its graphics chip up
 * before it drew the show (render/warm-up/WarmUp.tsx), black meanwhile, and with alpha.29's 48 transition kinds that is 3-7 s on
 * a Mac (alpha.28: about 1 s): a projector turned on again mid-show, a screen moved to another display, or a Stage
 * screen given the Audience job (its page never warmed up as a stage screen) showed the hall black that long. What a
 * warm-up makes the GPU process keeps, for every window, until it stops. So once a hall screen here has drawn its
 * warm-up whole since the GPU process last started (or drawn the rest of it at once at its cap: render/warm-up/WarmUp.tsx), an
 * output page decided from then draws the show at once, with no warm-up of its own. The first output of a start, and
 * every one decided before then, warms up as before; after the GPU process stops (what it made went with it) the next
 * page warms up again. Where Chromium draws without a graphics chip nothing warms up anywhere (warm-up-choice.ts), as
 * before. A node's outputs are its own GPU's, and keep their warm-up.
 *
 * Each page's answer is decided once, as its warm-up would begin, and stays that page's (as the stream page's does): a
 * page warming itself up is never told later that it needs none, nor the log said so; a stage screen's page, which
 * draws no warm-up, is decided when it is first given a job that would (Audience, say); and a page that drew the show
 * at once goes on so after the GPU process stopped.
 *
 * The stream's page's warm-up counts too (K15, sc-warm-2, the lead's ruling of 17 Dec: X21 the other way round). A hall
 * screen opened while the stream is live drew its own warm-up, and that drawing held the stream's picture (its frames
 * stopped while its sound ran on: 3 s on a Mac, stream-sound-under-load.spec.ts :336); with none of the hall's
 * own, nothing held. Both pages warm the same scenes up. So once the stream's page says it drew its warm-up whole (one
 * word, `streamSaid`), an output decided from then draws the show at once. Anything else it says, or nothing, changes
 * nothing: a hall screen then warms itself up as before, as it does after the GPU process stops.
 *
 * One warm-up at a time across this app's output pages (O47, the lead's ruling of 17 Dec 2026). Screens opened together
 * each warmed their 276 transition scenes at once: 10-11 GB in the GPU process for a few seconds with three screens on
 * a 16 GB Mac (alpha.28: 4.6 GB), real memory on Apple silicon, where an 8 GB Mac or a 7 GB virtual one has none to
 * spare. So a page decided while another of this app's is warming waits, told so in its context (alpha.33: it draws the
 * show from its first frame all the same, as the one warming does), then is decided as that warm-up ends: drawn whole, it draws at once (the rule above); else it warms next, one
 * page at a time. Every way the warming page can stop lets them go: its end, its window closed, its page loaded again
 * (no warm-up and no end then) or crashed, the GPU process stopped, and at the latest WARM_UP_WAIT_MS. The stream's page (stream/stream-warm.ts) and the LIVE picture
 * keep their own warm-ups, beside this one.
 */

/**
 * The longest a page waits for another's warm-up (O47). Since alpha.33 each draws the show meanwhile, and a warm-up
 * that gives way to the show and to a person takes minutes on a slow computer.
 */
export const WARM_UP_WAIT_MS = 600_000;

/** An output page's warm-up, decided (O47): its own, none (drawn at once), or waiting for another's to end. */
export type OutputWarmUpDecision = 'warms' | 'skips' | 'waits';

/** Runs `fn` once after `ms`, unless stopped first (setTimeout's, unref'd: it never keeps Drashti open). */
export type After = (ms: number, fn: () => void) => () => void;

const afterTimeout: After = (ms, fn) => {
  const timer = setTimeout(fn, ms);
  timer.unref();
  return () => {
    clearTimeout(timer);
  };
};

/** The log's line for an output page that draws the show with no warm-up of its own: its warm-up's end, once. */
export function outputNoWarmUpLine(name: string, by: 'hall' | 'stream' | 'before' = 'hall'): string {
  if (by === 'before')
    return `Warm-up of ${name}: none of its own, an earlier start drew it whole with this Drashti and graphics chip`;
  return by === 'stream'
    ? `Warm-up of ${name}: none of its own, the stream’s page drew its warm-up whole at this start`
    : `Warm-up of ${name}: none of its own, a hall screen here drew its warm-up whole at this start`;
}

/** The stream's page's one word for its warm-up drawn whole (K15; preload's stream.page.reportWarmUp). */
export const STREAM_WARM_UP_WHOLE = 'whole';

export class OutputsWarmedHere {
  /**
   * What has drawn its warm-up whole here since the GPU process last started: a hall screen, else the stream's page
   * (K15), an earlier start of the same kind (warmed-before.ts), else nothing.
   */
  private drew: 'hall' | 'stream' | 'before' | null = null;
  /** Whether an earlier start's warm-up still counts is being asked (warmed-before.ts): the pages wait for the answer. */
  private asking = false;
  /** Each page's answer once decided, by its page's id: true, it draws the show with no warm-up of its own. */
  private readonly kept = new Map<number, boolean>();
  /** The GPU process's start, counted (O47): a warm-up counts only in the one it began in. */
  private gpu = 0;
  /** Each page that warms itself up, by its page's id: the GPU process's start it began in (O47). */
  private readonly began = new Map<number, number>();
  /**
   * The turn warming now (O47): one page, or a key and fill group's pages together (F3: a key never drawn while its
   * fill is black, the keyer cutting black shapes in); and its time limit's stop. Never two turns at once.
   */
  private warming: { pages: Set<number>; group?: string; stop: () => void } | null = null;
  /** The pages whose turn ran out, their warm-up still to come: under a film that plays all evening, say. */
  private readonly late = new Set<number>();
  /** The pages waiting for it, in the order they were first decided (O47): their names, for the log. */
  private readonly waiting = new Map<number, string>();
  /** Stage screens' pages Main has given a context (F2): on screen, so never black for a turn of their own. */
  private readonly staged = new Set<number>();
  /** Pages whose next load is afresh, as a new page (load-failures.ts): they warm up, so never let go as loaded again. */
  private readonly fresh = new Set<number>();
  /** Told once no page here warms up or waits to (settled). */
  private readonly quiet: (() => void)[] = [];
  /** Told the pages let go (O47): Main sends each its context again, so it is decided. */
  private release: (pageIds: number[]) => void = () => undefined;

  constructor(
    private readonly log: (line: string) => void,
    private readonly after: After = afterTimeout,
    /** Whether pages warm up at all here (O47): where they draw at once (translated), none takes a turn. */
    private readonly pagesWarmUp: () => boolean = () => true,
  ) {}

  /** An earlier start drew its warm-up whole: whether that still counts is told by `before`, in a moment. */
  asks(): void {
    this.asking = true;
  }

  /** Whether an earlier start's warm-up counts at this one (warmed-before.ts): the pages waiting are let go. */
  before(counts: boolean): void {
    this.asking = false;
    if (counts) this.drew ??= 'before';
    this.letGo();
  }

  /**
   * Resolves once no output page here warms up or waits to: the LIVE picture's warm-up begins then (alpha.31). Beside a
   * hall screen's it filled the same GPU process, and its first read waited for all the hall had queued there: the
   * operator window stood still for 3-6 s at a computer's first start.
   */
  settled(): Promise<void> {
    return new Promise((resolve) => {
      this.quiet.push(resolve);
      this.tellQuiet();
    });
  }

  /**
   * Whether an output page here warms up beside its show, or waits to, its turn run out or not: the stream's page needs
   * none then (stream-warm.ts).
   */
  busy(): boolean {
    return this.warming !== null || this.waiting.size > 0 || this.late.size > 0;
  }

  private tellQuiet(): void {
    if (this.warming || this.waiting.size > 0) return;
    for (const tell of this.quiet.splice(0)) tell();
  }

  /** Main's way to send the pages let go their context again (O47). */
  onRelease(release: (pageIds: number[]) => void): void {
    this.release = release;
  }

  /**
   * A hall screen here said how its warm-up ended (Session 58, WU-2): drawn whole, or at its cap with the rest drawn at
   * once or every pass of it drawn (every scene drawn, as sc-warm's cap rule does), counts; ended otherwise (unseen, a
   * failed scene, cut short) not.
   * Said by page `pageId` (O47): it counts only if it began in this GPU process, and the pages waiting on it are let go.
   * Returns whether it counted: the stream's page goes by the same word (stream/stream-warm.ts).
   */
  ended(end: Pick<OutputWarmUpEnd, 'how' | 'atOnce' | 'whole'>, pageId?: number): boolean {
    const counts = (pageId === undefined || this.began.get(pageId) === this.gpu) && drewEveryScene(end);
    if (counts) {
      this.drew = 'hall';
      // Drawn whole (one whose turn ran out included): every page waiting draws at once now.
      this.letGo();
    }
    if (pageId === undefined) this.over();
    else this.leaves(pageId);
    return counts;
  }

  /**
   * The stream's page said how its warm-up ended (K15): only its one word for drawn whole counts; anything else is
   * nothing. A hall screen's own whole warm-up, if there was one, stays the one the log names.
   */
  streamSaid(word: unknown): void {
    if (word === STREAM_WARM_UP_WHOLE && this.drew === null) {
      this.drew = 'stream';
      // Every page waiting draws at once now (O47).
      this.letGo();
    }
  }

  /**
   * The GPU process stopped: what the warm-ups made went with it (a page's answer stays its own). One warming then
   * counts for nothing as it ends, and the pages waiting on it are let go (O47).
   */
  gpuGone(): void {
    this.drew = null;
    this.gpu += 1;
    this.late.clear();
    this.over();
  }

  /**
   * Whether output page `pageId` (`name` for the log), showing as `role`, draws the show with no warm-up of its own.
   * Decided as its warm-up would begin, and kept: a stage screen's page is not decided until its role would warm up.
   * One waiting for another's warm-up (O47) is not decided yet: false, as before it is.
   */
  skips(pageId: number, name: string, role: ScreenRole): boolean {
    return this.decide(pageId, name, role) === 'skips';
  }

  /**
   * Output page `pageId`'s warm-up (O47): its own, none, or waiting while another page of this app's warms (decided
   * again as that one ends). A stage screen's page draws none and holds no one: 'warms', undecided, as before.
   */
  decide(pageId: number, name: string, role: ScreenRole, group?: string): OutputWarmUpDecision {
    // A page given a stage screen's job holds no turn (O47): it draws no warm-up, so it would never say an end. One
    // decided as another job's as its window opened, before its page loaded, and turned to Stage then, leaves its turn
    // now: the pages waiting go on, never black for its 30 s (GA29i, stage-hall-picture.spec.ts:518).
    if (role === 'stage') this.leaves(pageId);
    const kept = this.kept.get(pageId);
    if (kept !== undefined) return kept ? 'skips' : 'warms';
    if (role === 'stage' || !this.pagesWarmUp()) {
      if (role === 'stage') this.staged.add(pageId);
      return 'warms';
    }
    const by = this.drew;
    // Never one waiting here: whatever draws whole lets every page waiting go (letGo).
    if (by) {
      this.kept.set(pageId, true);
      this.log(outputNoWarmUpLine(name, by));
      return 'skips';
    }
    // The answer is a moment away: with no context the page begins no warm-up it may not need.
    if (this.asking) {
      this.waiting.set(pageId, name);
      return 'waits';
    }
    // Key and fill (F3): one turn for the group's pages, so a key never draws while its fill is still black.
    if (role === 'keyfill' && group !== undefined && this.warming?.group === group) {
      this.waiting.delete(pageId);
      this.warming.pages.add(pageId);
      this.kept.set(pageId, false);
      this.began.set(pageId, this.gpu);
      return 'warms';
    }
    // On screen already (a stage screen's page given the audience's or key and fill's job: F2): its new job drawn at
    // once, never its stage picture left up for a turn; warming beside the other then, in this rare case.
    if (this.staged.has(pageId) && this.warming && !this.warming.pages.has(pageId)) {
      this.kept.set(pageId, false);
      return 'warms';
    }
    if (this.warming && !this.warming.pages.has(pageId)) {
      if (!this.waiting.has(pageId))
        this.log(`Warm-up of ${name}: waits for another screen’s here to end, one at a time`);
      this.waiting.set(pageId, name);
      return 'waits';
    }
    this.waiting.delete(pageId);
    this.kept.set(pageId, false);
    this.began.set(pageId, this.gpu);
    const turn = {
      pages: new Set([pageId]),
      group: role === 'keyfill' ? group : undefined,
      stop: this.after(WARM_UP_WAIT_MS, () => {
        if (this.warming !== turn) return;
        this.log(
          `Warm-up of ${name}: not over after ${String(WARM_UP_WAIT_MS / 1000)} s, the screens waiting on it go on`,
        );
        for (const page of turn.pages) this.late.add(page);
        this.over();
      }),
    };
    this.warming = turn;
    return 'warms';
  }

  /** Whether output page `pageId` waits for another's warm-up (O47). */
  waits(pageId: number): boolean {
    return this.waiting.has(pageId);
  }

  /**
   * Output page `pageId` began loading again (O47): the watchdog, the dashboard's Reload, after a crash. Main hears no
   * first load (Electron says it inside loadFile, before its listener: sc-rvmaxk-2 L1), and a page is decided only
   * after that. Loaded again, its page draws no warm-up (LOADED_AGAIN) and says no end: one warming lets the others go,
   * and one waiting is let go to draw at once with its context, as before O47, taking no turn (F1: never drawn with no
   * context, a key page's whole picture). Loaded afresh (its page failed to load) it warms up as a new page: its answer
   * is forgotten, and one waiting stays waiting.
   */
  loading(pageId: number): void {
    this.leaves(pageId);
    if (this.fresh.delete(pageId)) {
      this.kept.delete(pageId);
      this.began.delete(pageId);
      this.staged.delete(pageId);
      return;
    }
    if (!this.waiting.delete(pageId)) return;
    this.kept.set(pageId, false);
    this.release([pageId]);
  }

  /** Output page `pageId`'s next load is afresh, its page failed to load (load-failures.ts, O47 F1): see loading. */
  afresh(pageId: number): void {
    this.fresh.add(pageId);
  }

  /** Output page `pageId`'s renderer is gone (O47): one warming says no end, so the others are let go. */
  crashed(pageId: number): void {
    this.leaves(pageId);
  }

  /** An output window closed: forgotten, and one warming lets the others go (O47). */
  forget(pageId: number): void {
    this.kept.delete(pageId);
    this.began.delete(pageId);
    this.waiting.delete(pageId);
    this.staged.delete(pageId);
    this.fresh.delete(pageId);
    this.leaves(pageId);
  }

  /** Page `pageId` is done with the turn warming now (ended, closed, loaded again, gone): over once none is left (F3). */
  private leaves(pageId: number): void {
    this.late.delete(pageId);
    const turn = this.warming;
    if (!turn?.pages.delete(pageId)) return;
    if (turn.pages.size === 0) this.over();
  }

  /** The warm-up warming now is over, however (O47): the pages waiting are let go, to be decided again. */
  private over(): void {
    if (!this.warming) return;
    this.warming.stop();
    this.warming = null;
    this.letGo();
  }

  /** The pages waiting are let go (O47): Main sends each its context again, and each is decided then. */
  private letGo(): void {
    const waiting = [...this.waiting.keys()];
    this.waiting.clear();
    if (waiting.length > 0) this.release(waiting);
    this.tellQuiet();
  }
}
