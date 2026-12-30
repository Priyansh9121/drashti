import { randomUUID } from 'node:crypto';
import type { DisplayCandidate, DisplayResult } from '../../media/pictures/display-copies';
import type {
  ImportOptions,
  ImportProgress,
  ImportResult,
  ImportRunSummary,
} from '../../../shared/library/import';
import type { PicturesResult } from '../../../shared/slides/pictures';
import type { HevcKinds } from '../../convert/plan/plays-hevc';
import { finishNames } from '../../library/library-changes';
import { errorCode, fileProblem } from '../../plain-errors';
import type { ComingFile, FromWorker, StartMessage, ToWorker } from './protocol';

/*
 * Runs imports one at a time, each in a fresh worker process (see
 * worker.ts). The main process only passes messages along, so a big import
 * never delays the show.
 */

/**
 * How long a write waits for the import to give way before it goes ahead anyway (a file being
 * read or parsed for longer than this: the write then waits for the lock as before).
 */
export const GIVE_WAY_WAIT_MS = 1500;
/** The longest a cancelled import may still take over the file it is on: after it, its worker is ended (alpha.31). */
const CANCEL_WAIT_MS = 15_000;
/** ...and the longest its worker may take to end then: a read from a dead drive can hold even that off (alpha.31). */
const KILL_WAIT_MS = 5000;

/** The parts of a worker process the service uses (tests pass a fake). */
export interface WorkerProcess {
  postMessage(message: ToWorker): void;
  onMessage(listener: (message: FromWorker) => void): void;
  onExit(listener: (code: number) => void): void;
  kill(): void;
  /**
   * Run the worker at normal priority (true) or its own lowest (false) (Session 16): while the main
   * process waits for it to give way, so that waiting is not for a process starved of the processor.
   */
  boost?(on: boolean): void;
}

export interface ImportServiceDeps {
  spawn(): WorkerProcess;
  worker: Omit<
    StartMessage,
    | 'type'
    | 'job'
    | 'runId'
    | 'paths'
    | 'options'
    | 'mediaIds'
    | 'coming'
    | 'askedAt'
    | 'playsHevc'
    | 'hevcKinds'
  >;
  /**
   * Whether this computer plays HEVC video (Session 51), as the operator window says once it has opened: each
   * import waits for it before it starts (Session 51 review), a moment at most (null: not known).
   */
  playsHevc?(): Promise<boolean | null>;
  /** HEVC's other kinds, as the window said with that answer (Session 60, x36); null while not known. */
  hevcKinds?(): HevcKinds | null;
  /**
   * Resolves once no transition runs on the screens (alpha.21, Q60-60 A): each run's worker process is started only
   * then, so nothing heavy (not even starting the process) runs during a dissolve. Left out: at once.
   */
  quiet?(): Promise<void>;
  /**
   * When the screens' transitions running now end (Main's clock, ms), or null when none runs: a run whose start waits
   * for quiet() while one runs says it waits for them (alpha.22, QA22-L8-1, the owner: "Keep wait, say why").
   */
  transitionsEndAt?(): number | null;
  /** The files of a run that have their rows already (instant/coming-media.ts). */
  coming?(runId: string, paths: readonly string[]): Promise<ComingFile[]>;
  onProgress(progress: ImportProgress): void;
  /** A presentation committed; `mediaChanged`: media other presentations show changed with it (F1, alpha.27). */
  onWrote(wrote: { presentationId: string; replaced: boolean; mediaChanged?: true }): void;
  /**
   * Files the import gave start and end points or markers they had none of (Session 54), as each group is
   * committed: what is up playing them moves to them at once.
   */
  onMarked?(mediaIds: string[]): void;
  /** Files an automatic import gave points to. Live playback keeps its current points. */
  onAutoMarked?(mediaIds: string[]): void;
  /** Committed recoveries from a successfully finished worker after its library connection closed. */
  onRecovered?(mediaIds: readonly string[]): void;
  /** A run that ended with no summary: cancelled before it began or as it went, or stopped (never as Drashti quits). */
  onUnfinished?(runId: string, paths: readonly string[], cancelled: boolean): void;
  /**
   * After every run, with its summary when it finished. `names`: the presentations its end may have changed (F6,
   * alpha.27, finishNames): none (`[]`) when its writes were each named as they came, else left out (any may have).
   */
  onFinished(run: ImportRunSummary | null, names?: readonly string[]): void;
  /**
   * A run's worker is running (true), then has ended (false), once each, however it ends (Session 58): the main
   * process's library connection leaves copying the WAL into the library file to the import meanwhile
   * (db/base/database.ts, leaveCopyingToImports). Never for a worker that could not start.
   */
  running?(on: boolean): void;
  /** Record a run as failed (its worker died or could not start). */
  failRun(runId: string, paths: string[], message: string): void;
  /**
   * Whether the stream is on air or recording now (Session 54, C2): a deck's movie is never made then, as nothing
   * is converted (Session 50). Left out: never.
   */
  onAir?(): boolean;
  /** Whether files may be read several at once now (alpha.33): nothing up, on air or recording. Left out: never. */
  wide?(): boolean;
  /**
   * Whether a deck comes in with its animations (Session 54, C review: File › Decks With Their Animations on This
   * Computer), asked as each import starts so a change counts from the next; left out, the worker's own `baker`.
   */
  baker?(): boolean | 'stand-in';
  /** Draw a PDF's pages as pictures for the worker (Session 15): it cannot open the window that draws. */
  drawPdf?(pdf: string, outDir: string, signal: AbortSignal, readPageText?: boolean): Promise<PicturesResult>;
  /** Draw a deck's slides by macOS's Quick Look for the worker (alpha.28): it cannot open the window that draws. */
  quickLookPictures?(file: string, outDir: string, signal: AbortSignal): Promise<PicturesResult>;
  /** A new picture remains preparing until Main has its display rendition. */
  prepareDisplay?(candidate: DisplayCandidate, signal: AbortSignal): Promise<DisplayResult>;
  log(level: 'info' | 'warn', message: string): void;
  /** Bring the operator's window back to the front (Keynote or PowerPoint took it, Session 16). */
  refocus?(): void;
  /** Keynote or PowerPoint started by Drashti itself, and its end (Session 31, ROB-3: the leftovers record). */
  children?: { started(pid: number, app: 'PowerPoint' | 'Keynote'): void; ended(pid: number): void };
}

/** Who follows one run as it goes: the file it is at, and each time some are in the library. */
export interface RunFollower {
  at?(file: string): void;
  came?(runId: string): void;
}

/** How long a worker started ahead waits for the run it is for. */
const READY_MS = 120_000;

interface Job {
  follow?: RunFollower;
  job: 'import' | 'relink';
  runId: string;
  /** When it was asked for (an ISO time). */
  askedAt: string;
  paths: string[];
  options: ImportOptions;
  mediaIds?: string[];
  resolve(result: ImportResult): void;
}

const CANCELLED = 'Cancelled before it started.';

export class ImportService {
  private readonly queue: Job[] = [];
  /** A worker process started ahead, for the next run. */
  /** Processes told to end, and when each is ended if it has not. */
  private readonly ending = new Map<WorkerProcess, NodeJS.Timeout>();
  private spare: { worker: WorkerProcess; timer: NodeJS.Timeout } | null = null;
  /** Drashti is quitting: nothing more starts, and what the stopped worker says after is not heard. */
  private stopped = false;
  /** The next run waits for no transition on the screens before its worker process starts (Q60-60 A). */
  private waitingForQuiet = false;
  /** ...and a transition ran as it began waiting, so it really waits for the screens' transitions (QA22-L8-1). */
  private startHeld = false;
  /** The run told as waiting for the screens' transitions, with what it says otherwise (QA22-L8-1). */
  private told: { runId: string; progress: ImportProgress } | null = null;
  /** The active run's own last progress, and its display copies asked for and not answered yet. */
  private said: ImportProgress | null = null;
  /** Set once the active run is cancelled: its worker is ended if the run has not ended by then. */
  private cancelLimit: NodeJS.Timeout | null = null;
  private displayWaits = 0;
  /** The display copies' queue is held for the screens' transitions (displayHeld, from Main). */
  private copyHeld = false;
  private active: {
    job: Job;
    worker: WorkerProcess;
    drawing: AbortController;
    /** The main process's writes waiting for the import to give way, by request. */
    ways: Map<string, (how?: 'waiting' | 'at once' | 'limit' | 'ended') => void>;
    /** Writes waiting for the import, or let in and not done yet: while any are, it runs at normal priority. */
    boosted: number;
    /** Its worker has gone (its exit code), or is given up. */
    ended: (code?: number) => void;
  } | null = null;

  /** How giving way has gone (for the performance check): answers, how long they took, and limits reached. */
  readonly wayStats = {
    /** Edits during an import that found the write lock free at once. */
    free: 0,
    asked: 0,
    answeredWaiting: 0,
    answeredAtOnce: 0,
    limit: 0,
    slowestMs: 0,
  };

  constructor(private readonly deps: ImportServiceDeps) {}

  /** True while a run is going or waiting. */
  get busy(): boolean {
    return this.active !== null || this.queue.length > 0;
  }

  /** The next run has its process, or one is going: starting it takes nothing of Main's time. */
  get hasProcess(): boolean {
    return this.spare !== null || this.active !== null;
  }

  get activeRunId(): string | null {
    return this.active?.job.runId ?? null;
  }

  /** Import files and folders. Resolves when the run has ended; `signal` cancels it. */
  start(
    paths: string[],
    options: ImportOptions = {},
    signal?: AbortSignal,
    follow?: RunFollower,
    /** A file deleted since then stays deleted. */
    askedAt = new Date().toISOString(),
  ): Promise<ImportResult> {
    return this.enqueue({ job: 'import', paths, options, follow, askedAt }, signal);
  }

  /**
   * Files are being chosen: the next run's process starts now (alpha.33). Its start was the longest part of bringing in
   * one picture. Never while the screens change, as no run's is.
   */
  ready(): void {
    if (this.stopped || this.busy || this.spare || (this.deps.transitionsEndAt?.() ?? null) !== null) return;
    let worker: WorkerProcess;
    try {
      worker = this.deps.spawn();
    } catch {
      // The run itself tries again, and says so if it cannot.
      return;
    }
    const spare = {
      worker,
      timer: setTimeout(() => {
        this.spare = null;
        this.letEnd(worker);
      }, READY_MS),
    };
    this.spare = spare;
    worker.onExit(() => {
      this.hasEnded(worker);
      if (this.spare !== spare) return;
      clearTimeout(spare.timer);
      this.spare = null;
    });
  }

  private takeSpare(): WorkerProcess | null {
    const { spare } = this;
    if (!spare) return null;
    clearTimeout(spare.timer);
    this.spare = null;
    return spare.worker;
  }

  /**
   * A process with nothing more to do ends itself: ending it from here held Main up to 74 ms (alpha.33), at the end of
   * every import. One that has not ended after a while is ended.
   */
  private letEnd(worker: WorkerProcess): void {
    worker.postMessage({ type: 'end' });
    const timer = setTimeout(() => {
      this.ending.delete(worker);
      worker.kill();
    }, KILL_WAIT_MS);
    this.ending.set(worker, timer);
  }

  private hasEnded(worker: WorkerProcess): void {
    clearTimeout(this.ending.get(worker));
    this.ending.delete(worker);
  }

  /** Look for missing media in a folder (all missing items, or just these). */
  relink(folder: string, mediaIds?: string[]): Promise<ImportResult> {
    return this.enqueue({ job: 'relink', paths: [folder], options: {}, mediaIds, askedAt: '' });
  }

  private enqueue(work: Omit<Job, 'runId' | 'resolve'>, signal?: AbortSignal): Promise<ImportResult> {
    return new Promise((resolve) => {
      if (signal?.aborted) {
        resolve({ ok: false, message: CANCELLED, ended: 'cancelled' });
        return;
      }
      const job: Job = { ...work, runId: randomUUID(), resolve };
      signal?.addEventListener('abort', () => void this.cancel(job.runId), { once: true });
      this.queue.push(job);
      this.deps.onProgress({ runId: job.runId, phase: 'queued', done: 0, total: 0, current: null });
      this.next();
    });
  }

  /** The page takes a run off its line that ends with no last word of its own: never started, or its worker gone. */
  private sayOver(runId: string): void {
    this.deps.onProgress({ runId, phase: 'finished', done: 0, total: 0, current: null });
  }

  /** Whether a run that waits its turn was asked for with this very file. */
  waitsFor(path: string): boolean {
    return this.queue.some((j) => j.job === 'import' && j.paths.includes(path));
  }

  /** Stop a run: a waiting one never starts; a running one stops after the file it is on. */
  cancel(runId: string): boolean {
    const waiting = this.queue.findIndex((j) => j.runId === runId);
    if (waiting >= 0) {
      const [job] = this.queue.splice(waiting, 1);
      job?.resolve({ ok: false, message: CANCELLED, ended: 'cancelled' });
      if (job) this.deps.onUnfinished?.(runId, job.paths, true);
      this.sayOver(runId);
      this.checkHold();
      return true;
    }
    if (this.active?.job.runId === runId) {
      const { worker, ended } = this.active;
      worker.postMessage({ type: 'cancel', runId });
      // A read from a stick that hangs hears no Cancel, and every later import would wait behind it.
      this.cancelLimit ??= setTimeout(() => {
        worker.kill();
        this.cancelLimit = setTimeout(ended, KILL_WAIT_MS);
      }, CANCEL_WAIT_MS);
      // A PDF being drawn for it stops too.
      this.active.drawing.abort();
      // ...and its picture's copy is no longer waited for: it no longer says it waits (QA22-L8-1).
      this.displayWaits = 0;
      this.checkHold();
      return true;
    }
    return false;
  }

  /**
   * Before the main process writes to the library while the import holds the write lock (an
   * operator's edit; Session 16): ask the import to give way between files (it commits its group and
   * waits), running it at normal priority meanwhile. `ready` resolves when it has (or after `maxMs`,
   * or when the run ends); `done` must be called once the write is done, whenever that is.
   */
  giveWay(maxMs = GIVE_WAY_WAIT_MS): { ready: Promise<void>; done: () => void } {
    const active = this.active;
    if (!active) return { ready: Promise.resolve(), done: () => undefined };
    const id = randomUUID();
    const asked = performance.now();
    this.wayStats.asked++;
    // The import gets the processor it needs to reach the end of its file until the write is done.
    if (active.boosted++ === 0) active.worker.boost?.(true);
    let ended = false;
    const done = () => {
      if (ended) return;
      ended = true;
      if (--active.boosted === 0) active.worker.boost?.(false);
      if (this.active === active) active.worker.postMessage({ type: 'go-on', id });
    };
    const ready = new Promise<void>((resolve) => {
      const answered = (how: 'waiting' | 'at once' | 'limit' | 'ended' = 'ended') => {
        clearTimeout(timer);
        active.ways.delete(id);
        const ms = performance.now() - asked;
        if (how === 'waiting') this.wayStats.answeredWaiting++;
        else if (how === 'at once') this.wayStats.answeredAtOnce++;
        else if (how === 'limit') this.wayStats.limit++;
        this.wayStats.slowestMs = Math.max(this.wayStats.slowestMs, Math.round(ms));
        resolve();
      };
      const timer = setTimeout(() => {
        answered('limit');
      }, maxMs);
      active.ways.set(id, answered);
      active.worker.postMessage({ type: 'give-way', id });
    });
    return { ready, done };
  }

  /**
   * Stop everything (the app is quitting). An import cut short is recorded now, while the library is
   * still open (Session 23: the worker's exit came after the library had closed, and recording it then
   * threw an uncaught exception).
   */
  stop(): void {
    this.stopped = true;
    this.takeSpare()?.kill();
    for (const worker of [...this.ending.keys()]) {
      this.hasEnded(worker);
      worker.kill();
    }
    for (const job of this.queue.splice(0)) job.resolve({ ok: false, message: 'Drashti is quitting.' });
    const active = this.active;
    if (!active) return;
    this.active = null;
    this.deps.running?.(false);
    active.drawing.abort();
    for (const done of [...active.ways.values()]) done();
    active.worker.kill();
    this.deps.log('info', `Import ${active.job.runId} stopped: Drashti is quitting`);
    this.recordFailure(active.job, 'Drashti quit before the import finished.');
    active.job.resolve({ ok: false, message: 'Drashti is quitting.' });
  }

  private next(): void {
    if (this.active || this.stopped || this.waitingForQuiet || this.queue.length === 0) return;
    // The next run's worker process starts only once no transition runs on the screens (alpha.21, Q60-60 A; a21-l8a:
    // on CI's Mac starting the process itself during a dissolve cost the hall's frames). Its job waits in the queue
    // meanwhile, so Cancel and quitting end it as any waiting run, with no process started.
    const quiet = this.deps.quiet?.();
    if (quiet) {
      this.waitingForQuiet = true;
      this.startHeld = (this.deps.transitionsEndAt?.() ?? null) !== null;
      this.checkHold();
      void quiet
        .catch(() => undefined)
        .then(() => {
          this.waitingForQuiet = false;
          this.startHeld = false;
          this.launch();
          this.checkHold();
        });
      return;
    }
    this.launch();
  }

  /**
   * The display copies' queue is held for the screens' transitions, or no longer (Main, as the queue looks again at
   * each transition's end and every second): a new picture's copy waiting in it says so (QA22-L8-1).
   */
  displayHeld(waiting: boolean): void {
    if (this.copyHeld === waiting) return;
    this.copyHeld = waiting;
    this.checkHold();
  }

  /** What a run held for the screens' transitions would say: its start waiting, or a new picture's copy waiting. */
  private held(): ImportProgress | null {
    const queued = this.queue[0];
    if (this.waitingForQuiet && this.startHeld && queued)
      return { runId: queued.runId, phase: 'queued', done: 0, total: 0, current: null };
    if (this.active && this.displayWaits > 0 && this.copyHeld) {
      // Not in the moment after the transitions ended, before the queue looks again (a22-review-l8b: no flash in the
      // 250 ms wake margin). Once told, it goes on saying so until the copy starts.
      const running = this.deps.transitionsEndAt ? this.deps.transitionsEndAt() !== null : true;
      if (running || this.told?.runId === this.active.job.runId)
        return (
          this.said ?? { runId: this.active.job.runId, phase: 'importing', done: 0, total: 0, current: null }
        );
    }
    return null;
  }

  /**
   * Tell the operator, only when it changes, whether a run waits for the screens' transitions (QA22-L8-1, the owner:
   * "Keep wait, say why"): once nothing holds it, it says what it does again.
   */
  private checkHold(): void {
    const waiting = this.stopped ? null : this.held();
    const told = this.told;
    if (told && told.runId !== waiting?.runId) {
      this.told = null;
      const going = this.active?.job.runId === told.runId || this.queue.some((j) => j.runId === told.runId);
      if (going) this.deps.onProgress(told.progress);
    }
    if (waiting && !this.told) {
      this.told = { runId: waiting.runId, progress: waiting };
      this.deps.onProgress({ ...waiting, waitingFor: 'transitions' });
    }
  }

  private launch(): void {
    if (this.active || this.stopped) return;
    const job = this.queue.shift();
    if (!job) return;
    let worker: WorkerProcess;
    try {
      worker = this.takeSpare() ?? this.deps.spawn();
    } catch (error) {
      const message = 'Could not start the import. Try again; if it happens again, restart Drashti.';
      this.deps.log(
        'warn',
        `Could not start the import: ${error instanceof Error ? error.message : String(error)}`,
      );
      this.recordFailure(job, message);
      job.resolve({ ok: false, message });
      this.sayOver(job.runId);
      this.deps.onFinished(null);
      this.next();
      return;
    }
    const active = {
      job,
      worker,
      drawing: new AbortController(),
      ways: new Map<string, (how?: 'waiting' | 'at once' | 'limit' | 'ended') => void>(),
      boosted: 0,
      ended: (code?: number) => {
        this.hasEnded(worker);
        gone = true;
        if (settled || this.stopped) return;
        // The last file told, or one soon after it (progress is told ten times a second at most).
        const near = this.said?.runId === job.runId ? this.said.current : null;
        const message = this.cancelLimit
          ? `The import was stopped${near ? `: “${near}” did not answer` : ''}. Check the drive it is on, then import what is missing again.`
          : `The import stopped unexpectedly: import the files again${near ? ` without “${near}” (it stopped near it)` : ''}; if it stops again, choose Help › Report a Problem… (or Save Diagnostics when it can’t be sent).`;
        this.deps.log(
          'warn',
          code === undefined
            ? 'The import did not end when it was stopped: given up'
            : `The import ${this.cancelLimit ? 'was stopped after Cancel' : 'stopped unexpectedly'} (exit code ${code})`,
        );
        this.recordFailure(job, message);
        settle({ ok: false, message, ended: this.cancelLimit ? 'cancelled' : 'stopped' }, null);
      },
    };
    this.active = active;
    this.deps.running?.(true);
    let settled = false;
    let gone = false;
    const settle = (
      result: ImportResult,
      run: ImportRunSummary | null,
      shownChanged?: boolean,
      recoveredMediaIds?: readonly string[],
    ) => {
      if (settled || this.stopped) return;
      settled = true;
      if (this.cancelLimit) clearTimeout(this.cancelLimit);
      this.cancelLimit = null;
      this.deps.running?.(false);
      active.drawing.abort();
      // Writes waiting for the import to give way need wait no more.
      for (const done of [...active.ways.values()]) done();
      if (this.active === active) this.active = null;
      this.said = null;
      this.displayWaits = 0;
      this.checkHold();
      // The result is the worker's last message (it has closed the library by then).
      if (!gone) this.letEnd(worker);
      job.resolve(result);
      if (!run) {
        this.sayOver(job.runId);
        this.deps.onUnfinished?.(job.runId, job.paths, !result.ok && result.ended === 'cancelled');
      }
      if (run && recoveredMediaIds?.length) this.deps.onRecovered?.(recoveredMediaIds);
      this.deps.onFinished(run, finishNames({ job: job.job, finished: run !== null, shownChanged }));
      this.next();
    };
    /** The pictures Main makes for the worker, or why there are none, in words that may reach a phone. */
    const pictures = (requestId: string, made?: Promise<PicturesResult>) => {
      void (made ?? Promise.resolve<PicturesResult>({ ok: false, message: 'Pictures cannot be made here.' }))
        .catch((error: unknown): PicturesResult => {
          this.deps.log('warn', `Import: pictures were not made (${errorCode(error) ?? 'unknown'})`);
          return { ok: false, message: fileProblem(error, 'own') };
        })
        .then((result) => {
          if (!settled) worker.postMessage({ type: 'drawn', requestId, result });
        });
    };
    worker.onMessage((m) => {
      // Nor what one given up says after all.
      if (this.stopped || settled) return;
      switch (m.type) {
        case 'progress':
          if (m.progress.runId !== job.runId) break;
          this.said = m.progress;
          if (m.progress.phase === 'importing' && m.progress.current !== null)
            job.follow?.at?.(m.progress.current);
          // Still held for the screens' transitions: it goes on saying so (QA22-L8-1).
          if (this.told?.runId === job.runId && m.progress.phase !== 'finished') {
            this.told = { runId: job.runId, progress: m.progress };
            this.deps.onProgress({ ...m.progress, waitingFor: 'transitions' });
          } else this.deps.onProgress(m.progress);
          break;
        case 'came':
          job.follow?.came?.(job.runId);
          break;
        case 'wrote':
          this.deps.onWrote({
            presentationId: m.presentationId,
            replaced: m.replaced,
            ...(m.mediaChanged ? { mediaChanged: true as const } : {}),
          });
          break;
        case 'marked':
          if (job.options.automatic) this.deps.onAutoMarked?.(m.mediaIds);
          else this.deps.onMarked?.(m.mediaIds);
          break;
        case 'prepare-display': {
          // A new picture's copy may wait for the screens' transitions: the status line says so meanwhile.
          this.displayWaits++;
          this.checkHold();
          const prepared =
            this.deps.prepareDisplay?.(m.candidate, active.drawing.signal) ??
            Promise.resolve<DisplayResult>({ ok: true, copy: null });
          void prepared
            .catch((): DisplayResult => ({
              ok: false,
              message: 'The picture could not be prepared. Try importing it again.',
            }))
            .then((result) => {
              if (this.active === active) {
                this.displayWaits = Math.max(0, this.displayWaits - 1);
                this.checkHold();
              }
              if (!settled) worker.postMessage({ type: 'display-prepared', requestId: m.requestId, result });
            });
          break;
        }
        case 'draw-pdf':
          pictures(m.requestId, this.deps.drawPdf?.(m.pdf, m.outDir, active.drawing.signal, m.readPageText));
          break;
        case 'quicklook':
          pictures(m.requestId, this.deps.quickLookPictures?.(m.file, m.outDir, active.drawing.signal));
          break;
        case 'ask-on-air':
          worker.postMessage({
            type: 'on-air',
            requestId: m.requestId,
            onAir: this.deps.onAir?.() ?? false,
          });
          break;
        case 'ask-wide':
          worker.postMessage({
            type: 'wide',
            requestId: m.requestId,
            wide: this.deps.wide?.() ?? false,
          });
          break;
        case 'finished':
          if (m.run.id !== job.runId) break;
          this.deps.log(
            'info',
            `Import ${job.runId} ${m.run.status}: ${JSON.stringify(m.run.totals)}${m.timings ? `; ms ${JSON.stringify(m.timings)}` : ''}`,
          );
          settle(
            { ok: true, run: m.run, ...(m.timings ? { timings: m.timings } : {}) },
            m.run,
            m.shownChanged,
            m.recoveredMediaIds,
          );
          break;
        case 'log':
          this.deps.log(m.level, m.message);
          break;
        case 'refocus':
          this.deps.refocus?.();
          break;
        case 'app-started':
          this.deps.children?.started(m.pid, m.app);
          break;
        case 'app-ended':
          this.deps.children?.ended(m.pid);
          break;
        case 'gave-way':
          active.ways.get(m.id)?.(m.waiting ? 'waiting' : 'at once');
          break;
        case 'failed':
          this.deps.log('warn', `Import ${job.runId} failed: ${m.message}`);
          settle({ ok: false, message: m.message }, null);
          break;
      }
    });
    worker.onExit(active.ended);
    const start = async (playsHevc?: boolean | null) => {
      const coming =
        job.job === 'import' && this.deps.coming
          ? await this.deps.coming(job.runId, job.paths).catch((): ComingFile[] => [])
          : [];
      // Stopped, or ended, while it waited for the answer: never started.
      if (settled || this.active !== active) return;
      worker.postMessage({
        type: 'start',
        job: job.job,
        runId: job.runId,
        paths: job.paths,
        options: job.options,
        ...(job.mediaIds ? { mediaIds: job.mediaIds } : {}),
        ...(coming.length > 0 ? { coming } : {}),
        askedAt: job.askedAt,
        ...this.deps.worker,
        ...(this.deps.baker ? { baker: this.deps.baker() } : {}),
        ...(playsHevc === undefined ? {} : { playsHevc }),
        ...(this.deps.hevcKinds ? { hevcKinds: this.deps.hevcKinds() } : {}),
      });
    };
    // Once it is known whether this computer plays HEVC (Session 51 review: an import in the first moments after
    // the start waits for the answer, convert/plan/plays-hevc.ts, 15 s at most). No transition runs by now (next(), above).
    if (this.deps.playsHevc) void this.deps.playsHevc().then(start, () => start(null));
    else void start();
  }

  private recordFailure(job: Job, message: string): void {
    try {
      this.deps.failRun(job.runId, job.paths, message);
    } catch (error) {
      this.deps.log('warn', `Could not record the failed import: ${String(error)}`);
    }
  }
}
