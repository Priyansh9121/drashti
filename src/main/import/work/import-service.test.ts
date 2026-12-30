import { describe, expect, it, vi } from 'vitest';
import type { ImportProgress, ImportRunSummary } from '../../../shared/library/import';
import { emptyTotals } from '../../../shared/library/import';
import type { DisplayResult } from '../../media/pictures/display-copies';
import { ImportService, type ImportServiceDeps, type WorkerProcess } from './import-service';
import type { FromWorker, ToWorker } from './protocol';

class FakeWorker implements WorkerProcess {
  sent: ToWorker[] = [];
  killed = false;
  private messageListener: (m: FromWorker) => void = () => undefined;
  private exitListener: (code: number) => void = () => undefined;
  postMessage(message: ToWorker) {
    this.sent.push(message);
  }
  onMessage(listener: (m: FromWorker) => void) {
    this.messageListener = listener;
  }
  onExit(listener: (code: number) => void) {
    this.exitListener = listener;
  }
  kill() {
    this.killed = true;
  }
  boosts: boolean[] = [];
  boost(on: boolean) {
    this.boosts.push(on);
  }
  emit(m: FromWorker) {
    this.messageListener(m);
  }
  exit(code: number) {
    this.exitListener(code);
  }
  get runId(): string {
    const start = this.sent.find((m) => m.type === 'start');
    return start?.runId ?? '';
  }
}

const summary = (id: string): ImportRunSummary => ({
  id,
  status: 'done',
  startedAt: '2026-09-28T00:00:00.000Z',
  finishedAt: '2026-09-28T00:00:01.000Z',
  paths: ['/x'],
  totals: emptyTotals(),
  message: null,
});

function setup(overrides: Partial<ImportServiceDeps> = {}) {
  const workers: FakeWorker[] = [];
  const mocks = {
    onProgress: vi.fn<(progress: ImportProgress) => void>(),
    onWrote: vi.fn<ImportServiceDeps['onWrote']>(),
    onFinished: vi.fn<ImportServiceDeps['onFinished']>(),
    failRun: vi.fn<ImportServiceDeps['failRun']>(),
  };
  const deps: ImportServiceDeps = {
    spawn: () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    },
    worker: {
      dbFile: '/data/drashti.sqlite',
      mediaDir: '/data/Media',
      userDataDir: '/data',
      schemaVersion: 2,
    },
    ...mocks,
    log: () => undefined,
    ...overrides,
  };
  return { service: new ImportService(deps), mocks, workers };
}

describe('ImportService', () => {
  it('tells each import, as it starts, whether decks come with their animations on this computer (Session 54, C review)', () => {
    let on = false;
    const { service, workers } = setup({ baker: () => on });
    void service.start(['/deck.pptx']);
    expect(workers[0]?.sent[0]).toMatchObject({ type: 'start', baker: false });
    const first = workers[0];
    first?.emit({
      type: 'finished',
      run: { id: first.runId, status: 'done', totals: emptyTotals() } as unknown as ImportRunSummary,
    });
    on = true;
    void service.start(['/deck.pptx']);
    expect(workers[1]?.sent[0]).toMatchObject({ type: 'start', baker: true });
  });

  it('lets go of an import by its signal: one that waits never starts, one at work is told to stop', async () => {
    const { service, workers, mocks } = setup();
    const [first, second] = [new AbortController(), new AbortController()];
    const running = service.start(['/one.jpg'], {}, first.signal);
    const waiting = service.start(['/two.jpg'], {}, second.signal);
    second.abort();
    const cancelled = { ok: false, message: 'Cancelled before it started.', ended: 'cancelled' };
    await expect(waiting).resolves.toEqual(cancelled);
    // The page takes it off its line, where it would stand as waiting for ever.
    const [queued, over] = mocks.onProgress.mock.calls.slice(-2).map(([said]) => said);
    expect([queued?.phase, over?.phase]).toEqual(['queued', 'finished']);
    expect(over?.runId).toBe(queued?.runId);
    first.abort();
    const w = workers[0];
    expect(w?.sent.at(-1)).toEqual({ type: 'cancel', runId: w?.runId });
    w?.emit({ type: 'finished', run: summary(w.runId) });
    await expect(running).resolves.toMatchObject({ ok: true });
    await expect(service.start(['/three.jpg'], {}, second.signal)).resolves.toEqual(cancelled);
    expect(workers).toHaveLength(1);
    expect(service.busy).toBe(false);
  });

  it('tells the page that a run is over when its worker stopped or never started: neither has a last word', async () => {
    const over = { phase: 'finished', done: 0, total: 0, current: null };
    const { service, workers, mocks } = setup();
    const stopped = service.start(['/one.jpg']);
    const runId = workers[0]?.runId;
    workers[0]?.exit(1);
    await expect(stopped).resolves.toMatchObject({ ok: false });
    expect(mocks.onProgress).toHaveBeenLastCalledWith({ runId, ...over });
    const none = setup({
      spawn: () => {
        throw new Error('Placeholder: no worker');
      },
    });
    await expect(none.service.start(['/one.jpg'])).resolves.toMatchObject({ ok: false });
    expect(none.mocks.onProgress).toHaveBeenLastCalledWith(expect.objectContaining(over));
  });

  it('runs an import in a worker and passes its messages on', async () => {
    const { service, mocks, workers } = setup();
    const done = service.start(['/lyrics'], { onConflict: 'skip' });
    const w = workers[0];
    expect(w?.sent).toEqual([
      {
        type: 'start',
        job: 'import',
        runId: w?.runId,
        paths: ['/lyrics'],
        options: { onConflict: 'skip' },
        askedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/u) as unknown,
        dbFile: '/data/drashti.sqlite',
        mediaDir: '/data/Media',
        userDataDir: '/data',
        schemaVersion: 2,
      },
    ]);
    expect(mocks.onProgress).toHaveBeenCalledWith({
      runId: w?.runId,
      phase: 'queued',
      done: 0,
      total: 0,
      current: null,
    });
    expect(service.busy).toBe(true);
    const progress = {
      runId: w?.runId ?? '',
      phase: 'importing' as const,
      done: 1,
      total: 2,
      current: 'a.txt',
    };
    w?.emit({ type: 'progress', progress });
    w?.emit({ type: 'wrote', runId: w.runId, presentationId: 'p1', replaced: false });
    w?.emit({ type: 'finished', run: summary(w.runId) });
    await expect(done).resolves.toEqual({ ok: true, run: summary(w?.runId ?? '') });
    expect(mocks.onProgress).toHaveBeenLastCalledWith(progress);
    expect(mocks.onWrote).toHaveBeenCalledWith({ presentationId: 'p1', replaced: false });
    expect(mocks.onFinished).toHaveBeenCalledWith(summary(w?.runId ?? ''), undefined);
    expect(service.busy).toBe(false);
    // The result is the worker's last message: it is told to end then (it never exits by itself first).
    expect(w?.sent.at(-1)).toEqual({ type: 'end' });
  });

  it('a process whose import is over ends itself, and is ended only if it does not, or as Drashti quits (alpha.33)', async () => {
    vi.useFakeTimers();
    try {
      const { service, workers } = setup();
      const over = async (path: string) => {
        const run = service.start([path]);
        const w = workers.at(-1);
        if (!w) throw new Error('no worker');
        w.emit({ type: 'finished', run: summary(w.runId) });
        await run;
        return w;
      };
      const good = await over('/a');
      expect(good.killed).toBe(false);
      good.exit(0);
      const stuck = await over('/b');
      await vi.advanceTimersByTimeAsync(4900);
      expect(stuck.killed).toBe(false);
      await vi.advanceTimersByTimeAsync(200);
      expect([good.killed, stuck.killed]).toEqual([false, true]);
      const last = await over('/c');
      service.stop();
      expect(last.killed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  // Session 54 (Session 53's question 10): what is up playing a file the import gave points to moves at once.
  it('passes on which files the import gave start and end points, as each group is committed', async () => {
    const onMarked = vi.fn<NonNullable<ImportServiceDeps['onMarked']>>();
    const { service, workers } = setup({ onMarked });
    const done = service.start(['/presentations'], {});
    const w = workers[0];
    w?.emit({ type: 'marked', runId: w.runId, mediaIds: ['m1', 'm2'] });
    expect(onMarked).toHaveBeenCalledWith(['m1', 'm2']);
    w?.emit({ type: 'finished', run: summary(w.runId) });
    await expect(done).resolves.toMatchObject({ ok: true });
    expect(onMarked).toHaveBeenCalledTimes(1);
  });

  it('passes an automatic import’s points to the playback hold callback only', async () => {
    const onMarked = vi.fn<NonNullable<ImportServiceDeps['onMarked']>>();
    const onAutoMarked = vi.fn<NonNullable<ImportServiceDeps['onAutoMarked']>>();
    const { service, workers } = setup({ onMarked, onAutoMarked });
    const done = service.start(['/presentations'], { automatic: true });
    const worker = workers[0];
    worker?.emit({ type: 'marked', runId: worker.runId, mediaIds: ['m1'] });
    expect(onMarked).not.toHaveBeenCalled();
    expect(onAutoMarked).toHaveBeenCalledExactlyOnceWith(['m1']);
    worker?.emit({ type: 'finished', run: summary(worker.runId) });
    await expect(done).resolves.toMatchObject({ ok: true });
  });

  it('tells each import whether this computer plays HEVC; one starting before the window has said waits for it (Session 51)', async () => {
    let tell: (plays: boolean | null) => void = () => undefined;
    const answer = new Promise<boolean | null>((resolve) => {
      tell = resolve;
    });
    const { service, workers } = setup({ playsHevc: () => answer });
    const first = service.start(['/Placeholder phone.mov']);
    await Promise.resolve();
    // Not started before the window has said (Session 51 review: HEVC from the first moments went in as it was).
    expect(workers[0]?.sent).toEqual([]);
    tell(false);
    await vi.waitFor(() => {
      expect(workers[0]?.sent[0]).toMatchObject({ type: 'start', playsHevc: false });
    });
    workers[0]?.emit({ type: 'finished', run: summary(workers[0].runId) });
    await first;
  });

  it('starts an import only once no transition runs on the screens: one started during a dissolve waits for it to end (alpha.21, Q60-60 A)', async () => {
    let end: () => void = () => undefined;
    const quiet = new Promise<void>((resolve) => {
      end = resolve;
    });
    const { service, workers } = setup({ playsHevc: () => Promise.resolve(true), quiet: () => quiet });
    const first = service.start(['/Placeholder picture.png']);
    await Promise.resolve();
    await Promise.resolve();
    // The HEVC answer is in, but the dissolve still runs: nothing heavy starts (no worker is even started now).
    expect(workers.flatMap((w) => w.sent)).toEqual([]);
    end();
    await vi.waitFor(() => {
      expect(workers[0]?.sent[0]).toMatchObject({ type: 'start', playsHevc: true });
    });
    workers[0]?.emit({ type: 'finished', run: summary(workers[0].runId) });
    await first;
  });

  it('starts no worker process while a transition runs on the screens: the process itself starts only once it ends (alpha.21, Q60-60 A; a21-l8a: on CI’s Mac starting it during a dissolve cost the hall’s frames)', async () => {
    let end: () => void = () => undefined;
    const quiet = new Promise<void>((resolve) => {
      end = resolve;
    });
    const { service, mocks, workers } = setup({ playsHevc: () => Promise.resolve(true), quiet: () => quiet });
    const first = service.start(['/Placeholder picture.png']);
    await Promise.resolve();
    await Promise.resolve();
    // It shows as waiting; no process is started while the dissolve runs.
    expect(mocks.onProgress).toHaveBeenCalledWith(expect.objectContaining({ phase: 'queued' }));
    expect(service.busy).toBe(true);
    expect(workers).toHaveLength(0);
    end();
    await vi.waitFor(() => {
      expect(workers[0]?.sent[0]).toMatchObject({ type: 'start', playsHevc: true });
    });
    expect(workers).toHaveLength(1);
    workers[0]?.emit({ type: 'finished', run: summary(workers[0].runId) });
    await first;
  });

  it('never starts a worker for a run cancelled, or for Drashti quitting, while it waits for a transition to end (alpha.21, Q60-60 A)', async () => {
    let end: () => void = () => undefined;
    const quiet = new Promise<void>((resolve) => {
      end = resolve;
    });
    const { service, mocks, workers } = setup({ quiet: () => quiet });
    const first = service.start(['/Placeholder one.png']);
    const second = service.start(['/Placeholder two.png']);
    expect(workers).toHaveLength(0);
    const [firstId = ''] = mocks.onProgress.mock.calls.map(([progress]) => progress.runId);
    expect(service.cancel(firstId)).toBe(true);
    await expect(first).resolves.toEqual({
      ok: false,
      message: 'Cancelled before it started.',
      ended: 'cancelled',
    });
    service.stop();
    await expect(second).resolves.toEqual({ ok: false, message: 'Drashti is quitting.' });
    end();
    await quiet;
    await Promise.resolve();
    await Promise.resolve();
    expect(workers).toHaveLength(0);
    expect(mocks.failRun).not.toHaveBeenCalled();
  });

  it('says a run held for the screens’ transitions is waiting for them, and stops once they end (QA22-L8-1, the owner: "Keep wait, say why")', async () => {
    let end: () => void = () => undefined;
    const quiet = new Promise<void>((resolve) => {
      end = resolve;
    });
    let ends: number | null = Date.now() + 5000;
    const { service, mocks, workers } = setup({ quiet: () => quiet, transitionsEndAt: () => ends });
    const first = service.start(['/Placeholder picture.png']);
    expect(mocks.onProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ phase: 'queued', waitingFor: 'transitions' }),
    );
    ends = null;
    end();
    await vi.waitFor(() => {
      expect(workers).toHaveLength(1);
    });
    // Its worker started: it no longer says it waits.
    expect(mocks.onProgress.mock.calls.at(-1)?.[0].waitingFor).toBeUndefined();
    workers[0]?.emit({ type: 'finished', run: summary(workers[0].runId) });
    await first;
  });

  it('stops saying a cancelled run waits for the screens’ transitions; the run behind it, waiting for them, says so (QA22-L8-1)', () => {
    const { service, mocks } = setup({
      quiet: () => new Promise<void>(() => undefined),
      transitionsEndAt: () => 1,
    });
    void service.start(['/Placeholder one.png']);
    void service.start(['/Placeholder two.png']);
    const [first = '', second = ''] = mocks.onProgress.mock.calls
      .filter(([progress]) => progress.waitingFor === undefined)
      .map(([progress]) => progress.runId);
    expect(mocks.onProgress).toHaveBeenCalledWith(
      expect.objectContaining({ runId: first, waitingFor: 'transitions' }),
    );
    expect(service.cancel(first)).toBe(true);
    expect(mocks.onProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ runId: second, phase: 'queued', waitingFor: 'transitions' }),
    );
    service.stop();
  });

  it('says a new picture waits for the screens’ transitions only while its display copy is held for them, telling each change once (QA22-L8-1)', async () => {
    let made: (result: DisplayResult) => void = () => undefined;
    const prepared = new Promise<DisplayResult>((resolve) => {
      made = resolve;
    });
    const { service, mocks, workers } = setup({ prepareDisplay: () => prepared });
    const first = service.start(['/Placeholder large.png']);
    const w = workers[0];
    if (!w) throw new Error('no worker');
    const reading = {
      runId: w.runId,
      phase: 'importing' as const,
      done: 0,
      total: 1,
      current: 'Placeholder large.png',
    };
    w.emit({ type: 'progress', progress: reading });
    w.emit({
      type: 'prepare-display',
      requestId: 'r1',
      candidate: { path: 'a.png', sha256: 'a'.repeat(64) },
    });
    // Asked for, not held: it says what it does, as before.
    expect(mocks.onProgress).toHaveBeenLastCalledWith(reading);
    const before = mocks.onProgress.mock.calls.length;
    // The copies' queue is held for the screens' transitions, and still a second later: told once.
    service.displayHeld(true);
    service.displayHeld(true);
    expect(mocks.onProgress).toHaveBeenLastCalledWith({ ...reading, waitingFor: 'transitions' });
    expect(mocks.onProgress.mock.calls.length).toBe(before + 1);
    // The copy starts: it says what it does again.
    service.displayHeld(false);
    expect(mocks.onProgress).toHaveBeenLastCalledWith(reading);
    // Held again, then Cancel: it no longer says it waits.
    service.displayHeld(true);
    expect(service.cancel(w.runId)).toBe(true);
    expect(mocks.onProgress.mock.calls.at(-1)?.[0].waitingFor).toBeUndefined();
    made({ ok: false, message: 'Picture preparation was cancelled.' });
    await vi.waitFor(() => {
      expect(w.sent.some((m) => m.type === 'display-prepared')).toBe(true);
    });
    w.emit({ type: 'finished', run: summary(w.runId) });
    await first;
  });

  it('does not say a new picture waits when its copy is asked for in the moment after the transitions ended (a22-review-l8b: no flash in the 250 ms wake margin)', () => {
    let ends: number | null = null;
    const { service, mocks, workers } = setup({
      prepareDisplay: () => new Promise<DisplayResult>(() => undefined),
      transitionsEndAt: () => ends,
    });
    void service.start(['/Placeholder large.png']);
    const w = workers[0];
    if (!w) throw new Error('no worker');
    const reading = {
      runId: w.runId,
      phase: 'importing' as const,
      done: 0,
      total: 1,
      current: 'Placeholder large.png',
    };
    // The copies' queue was held for a transition that has just ended; it looks again within 250 ms.
    service.displayHeld(true);
    w.emit({ type: 'progress', progress: reading });
    w.emit({
      type: 'prepare-display',
      requestId: 'r1',
      candidate: { path: 'a.png', sha256: 'a'.repeat(64) },
    });
    expect(mocks.onProgress).toHaveBeenLastCalledWith(reading);
    // Held again while a transition runs: now it says so.
    ends = Date.now() + 5000;
    service.displayHeld(false);
    service.displayHeld(true);
    expect(mocks.onProgress).toHaveBeenLastCalledWith({ ...reading, waitingFor: 'transitions' });
    service.stop();
  });

  it('tells each import HEVC’s other kinds as the window said them with its answer, read as it starts (Session 60, x36)', async () => {
    let kinds: { main10: boolean; rext: boolean } | null = null;
    const { service, workers } = setup({ playsHevc: () => Promise.resolve(true), hevcKinds: () => kinds });
    const first = service.start(['/Placeholder camera.mov']);
    await vi.waitFor(() => {
      expect(workers[0]?.sent[0]).toMatchObject({ type: 'start', playsHevc: true, hevcKinds: null });
    });
    workers[0]?.emit({ type: 'finished', run: summary(workers[0].runId) });
    await first;
    kinds = { main10: true, rext: false };
    const second = service.start(['/Placeholder camera.mov']);
    await vi.waitFor(() => {
      expect(workers[1]?.sent[0]).toMatchObject({
        type: 'start',
        playsHevc: true,
        hevcKinds: { main10: true, rext: false },
      });
    });
    workers[1]?.emit({ type: 'finished', run: summary(workers[1].runId) });
    await second;
  });

  it('an import stopped while it waits for the answer never starts', async () => {
    let tell: (plays: boolean | null) => void = () => undefined;
    const answer = new Promise<boolean | null>((resolve) => {
      tell = resolve;
    });
    const { service, workers } = setup({ playsHevc: () => answer });
    const run = service.start(['/Placeholder phone.mov']);
    service.stop();
    await expect(run).resolves.toEqual({ ok: false, message: 'Drashti is quitting.' });
    tell(true);
    await answer;
    await Promise.resolve();
    expect(workers[0]?.sent).toEqual([]);
  });

  it('runs one import at a time, in order', async () => {
    const { service, workers } = setup();
    const first = service.start(['/a']);
    const second = service.start(['/b']);
    expect(workers).toHaveLength(1);
    workers[0]?.emit({ type: 'finished', run: summary(workers[0].runId) });
    await first;
    expect(workers).toHaveLength(2);
    expect(workers[1]?.sent[0]).toMatchObject({ type: 'start', paths: ['/b'] });
    workers[1]?.emit({ type: 'failed', runId: workers[1].runId, message: 'disk on fire' });
    await expect(second).resolves.toEqual({ ok: false, message: 'disk on fire' });
  });

  it('does not count the worker stopping after its result as a failure', async () => {
    const { service, mocks, workers } = setup();
    const done = service.start(['/a']);
    const w = workers[0];
    w?.emit({ type: 'finished', run: summary(w.runId) });
    w?.exit(0);
    await expect(done).resolves.toMatchObject({ ok: true });
    expect(mocks.failRun).not.toHaveBeenCalled();
  });

  it('records a run as failed when its worker dies', async () => {
    const { service, mocks, workers } = setup();
    const done = service.start(['/a']);
    const w = workers[0];
    w?.exit(9);
    // What happened and what to do; the exit code goes to the log only.
    const said =
      'The import stopped unexpectedly: import the files again; if it stops again, choose Help › Report a Problem… (or Save Diagnostics when it can’t be sent).';
    await expect(done).resolves.toEqual({ ok: false, message: said, ended: 'stopped' });
    expect(mocks.failRun).toHaveBeenCalledWith(w?.runId, ['/a'], said);
    expect(mocks.onFinished).toHaveBeenCalledWith(null, undefined);
  });

  it('names the file it was near when its worker dies, so that one can be left out (alpha.31)', async () => {
    const { service, workers } = setup();
    const done = service.start(['/a']);
    const w = workers[0];
    const progress = { runId: w?.runId ?? '', phase: 'importing' as const, done: 3, total: 9 };
    w?.emit({ type: 'progress', progress: { ...progress, current: 'Placeholder.pro6x' } });
    w?.exit(133);
    await expect(done).resolves.toMatchObject({
      ok: false,
      message: expect.stringMatching(
        /^The import stopped unexpectedly: import the files again without “Placeholder\.pro6x” \(it stopped near it\); if it stops again, /u,
      ) as string,
    });
  });

  it('reports a worker that cannot start', async () => {
    const { service, mocks } = setup({
      spawn: () => {
        throw new Error('no such file');
      },
    });
    await expect(service.start(['/a'])).resolves.toEqual({
      ok: false,
      message: 'Could not start the import. Try again; if it happens again, restart Drashti.',
    });
    expect(mocks.failRun).toHaveBeenCalledTimes(1);
  });

  it('cancels a waiting run before it starts, and asks a running one to stop', async () => {
    const { service, mocks, workers } = setup();
    void service.start(['/a']);
    const waiting = service.start(['/b']);
    expect(workers).toHaveLength(1);
    // Every run announces its id as soon as it is queued.
    const queued = mocks.onProgress.mock.calls.map(([p]) => p.runId);
    expect(queued).toHaveLength(2);
    expect(service.cancel(queued[1] ?? '')).toBe(true);
    await expect(waiting).resolves.toEqual({
      ok: false,
      message: 'Cancelled before it started.',
      ended: 'cancelled',
    });
    const active = workers[0];
    expect(service.cancel(active?.runId ?? '')).toBe(true);
    expect(active?.sent.at(-1)).toEqual({ type: 'cancel', runId: active?.runId });
    expect(service.cancel('nope')).toBe(false);
  });

  it('a cancelled run whose file never answers (a stick that hangs) is ended, and the next one starts (alpha.31)', async () => {
    vi.useFakeTimers();
    try {
      const log = vi.fn<ImportServiceDeps['log']>();
      const { service, mocks, workers } = setup({ log });
      const hung = service.start(['/stick']);
      void service.start(['/b']);
      const w = workers[0];
      const progress = { runId: w?.runId ?? '', phase: 'importing' as const, done: 3, total: 9 };
      w?.emit({ type: 'progress', progress: { ...progress, current: 'Placeholder.txt' } });
      expect(service.cancel(w?.runId ?? '')).toBe(true);
      expect(service.cancel(w?.runId ?? '')).toBe(true);
      await vi.advanceTimersByTimeAsync(14_000);
      expect(w?.killed).toBe(false);
      await vi.advanceTimersByTimeAsync(2000);
      expect(w?.killed).toBe(true);
      w?.exit(15);
      expect(log).toHaveBeenCalledExactlyOnceWith(
        'warn',
        'The import was stopped after Cancel (exit code 15)',
      );
      const message =
        'The import was stopped: “Placeholder.txt” did not answer. Check the drive it is on, then import what is missing again.';
      await expect(hung).resolves.toEqual({ ok: false, message, ended: 'cancelled' });
      expect(mocks.failRun).toHaveBeenCalledExactlyOnceWith(w?.runId, ['/stick'], message);
      expect(workers).toHaveLength(2);
      // One that ends in time is left alone.
      const second = workers[1];
      expect(service.cancel(second?.runId ?? '')).toBe(true);
      second?.emit({ type: 'finished', run: summary(second.runId) });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(mocks.failRun).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a worker that cannot even be ended does not hold up the next import (alpha.31)', async () => {
    vi.useFakeTimers();
    try {
      const { service, mocks, workers } = setup();
      const hung = service.start(['/stick']);
      const next = service.start(['/b']);
      const [w] = workers;
      service.cancel(w?.runId ?? '');
      await vi.advanceTimersByTimeAsync(19_900);
      expect(w?.killed).toBe(true);
      expect(workers, 'the next one started while the first may still end').toHaveLength(1);
      await vi.advanceTimersByTimeAsync(200);
      const message = 'The import was stopped. Check the drive it is on, then import what is missing again.';
      await expect(hung).resolves.toEqual({ ok: false, message, ended: 'cancelled' });
      expect(mocks.failRun).toHaveBeenCalledExactlyOnceWith(w?.runId, ['/stick'], message);
      const second = workers[1];
      expect(second?.runId).toBeTruthy();
      // The drive comes back, and with it the first one's last words and its end: nobody asked any more.
      const told = mocks.onProgress.mock.calls.length;
      const late = {
        runId: w?.runId ?? '',
        phase: 'importing' as const,
        done: 1,
        total: 2,
        current: 'a.txt',
      };
      w?.emit({ type: 'progress', progress: late });
      w?.emit({ type: 'finished', run: summary(w.runId) });
      w?.exit(15);
      expect(mocks.onProgress).toHaveBeenCalledTimes(told);
      expect(mocks.onFinished).toHaveBeenCalledTimes(1);
      second?.emit({ type: 'finished', run: summary(second.runId) });
      await expect(next).resolves.toMatchObject({ ok: true });
      expect(mocks.failRun).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(mocks.onFinished).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    [{ type: 'draw-pdf', requestId: 'r-1', pdf: '/x.pdf', outDir: '/out' }, 'drawPdf'],
    [{ type: 'quicklook', requestId: 'r-1', file: '/x.key', outDir: '/out' }, 'quickLookPictures'],
  ] as const)(
    'pictures that fail to be made say so plainly, never in the system’s words: %o',
    async (asked, way) => {
      const log = vi.fn<ImportServiceDeps['log']>();
      const full = Object.assign(
        new Error("ENOSPC: no space left on device, mkdir '/Users/placeholder/T/x'"),
        {
          code: 'ENOSPC',
        },
      );
      const { service, workers } = setup({ log, [way]: () => Promise.reject(full) });
      void service.start(['/a']);
      workers[0]?.emit(asked);
      await vi.waitFor(() => {
        expect(workers[0]?.sent.at(-1)).toEqual({
          type: 'drawn',
          requestId: 'r-1',
          result: {
            ok: false,
            message: 'This computer’s drive is full. Free some space on it, then try again.',
          },
        });
      });
      expect(log).toHaveBeenCalledExactlyOnceWith('warn', 'Import: pictures were not made (ENOSPC)');
    },
  );

  it('stops everything when the app quits', async () => {
    const { service, workers } = setup();
    void service.start(['/a']);
    const waiting = service.start(['/b']);
    service.stop();
    await expect(waiting).resolves.toEqual({ ok: false, message: 'Drashti is quitting.' });
    expect(workers[0]?.killed).toBe(true);
  });

  it('at quit, records the run cut short while the library is open, and never touches it after (Session 23)', async () => {
    const { service, mocks, workers } = setup();
    const running = service.start(['/a']);
    service.stop();
    await expect(running).resolves.toEqual({ ok: false, message: 'Drashti is quitting.' });
    expect(mocks.failRun).toHaveBeenCalledTimes(1);
    expect(mocks.failRun.mock.calls[0]?.[2]).toBe('Drashti quit before the import finished.');
    // The library closes now; the killed worker's last words and exit come after it.
    mocks.failRun.mockImplementation(() => {
      throw new TypeError('The database connection is not open');
    });
    mocks.onFinished.mockImplementation(() => {
      throw new TypeError('The database connection is not open');
    });
    const w = workers[0];
    w?.emit({ type: 'failed', runId: w.runId, message: 'killed' });
    w?.exit(1);
    expect(mocks.failRun).toHaveBeenCalledTimes(1);
    expect(mocks.onFinished).not.toHaveBeenCalled();
    // Nothing new starts while Drashti quits.
    void service.start(['/b']);
    expect(workers).toHaveLength(1);
  });
});

describe('ImportService and the library file’s copying (Session 58)', () => {
  it('says once that an import’s worker runs, and once that it has ended, however it ends; never for one that could not start', async () => {
    const said: boolean[] = [];
    const { service, workers } = setup({
      running: (on) => {
        said.push(on);
      },
    });
    // Finished.
    const first = service.start(['/a']);
    expect(said).toEqual([true]);
    workers[0]?.emit({ type: 'finished', run: summary(workers[0].runId) });
    workers[0]?.exit(0);
    await first;
    expect(said).toEqual([true, false]);
    // Failed, as the worker says.
    const second = service.start(['/b']);
    workers[1]?.emit({ type: 'failed', runId: workers[1].runId, message: 'Placeholder failure' });
    await second;
    expect(said).toEqual([true, false, true, false]);
    // Its worker stopped unexpectedly.
    const third = service.start(['/c']);
    workers[2]?.exit(9);
    await third;
    expect(said).toEqual([true, false, true, false, true, false]);
    // Stopped as Drashti quits, a run waiting behind it never started.
    void service.start(['/d']);
    void service.start(['/e']);
    service.stop();
    expect(said).toEqual([true, false, true, false, true, false, true, false]);
  });

  it('says nothing for a worker that could not start', async () => {
    const said: boolean[] = [];
    const { service } = setup({
      spawn: () => {
        throw new Error('Placeholder: no such file');
      },
      running: (on) => {
        said.push(on);
      },
    });
    await service.start(['/a']);
    expect(said).toEqual([]);
  });
});

describe('ImportService and pictures (Session 15)', () => {
  it('has the main process draw a PDF for the worker, and stops the drawing when the run is cancelled', async () => {
    const asked: { pdf: string; outDir: string; signal: AbortSignal }[] = [];
    let answer: (result: { ok: false; message: string }) => void = () => undefined;
    const { service, workers } = setup({
      drawPdf: (pdf, outDir, signal) => {
        asked.push({ pdf, outDir, signal });
        return new Promise((resolve) => {
          answer = resolve;
        });
      },
    });
    const done = service.start(['/decks']);
    const w = workers[0];
    if (!w) throw new Error('no worker');
    w.emit({ type: 'draw-pdf', requestId: 'r1', pdf: '/decks/a.pdf', outDir: '/tmp/pages' });
    expect(asked.map((a) => [a.pdf, a.outDir])).toEqual([['/decks/a.pdf', '/tmp/pages']]);
    answer({ ok: false, message: 'Placeholder reason.' });
    await Promise.resolve();
    await Promise.resolve();
    expect(w.sent.at(-1)).toEqual({
      type: 'drawn',
      requestId: 'r1',
      result: { ok: false, message: 'Placeholder reason.' },
    });
    // Cancelling the run stops a drawing under way.
    w.emit({ type: 'draw-pdf', requestId: 'r2', pdf: '/decks/b.pdf', outDir: '/tmp/pages-b' });
    expect(asked[1]?.signal.aborted).toBe(false);
    service.cancel(w.runId);
    expect(asked[1]?.signal.aborted).toBe(true);
    w.emit({ type: 'finished', run: summary(w.runId) });
    await done;
  });

  it('has the main process draw a deck by Quick Look for the worker (alpha.28), stopped with the run', async () => {
    const asked: { file: string; outDir: string; signal: AbortSignal }[] = [];
    let answer: (result: { ok: false; message: string }) => void = () => undefined;
    const { service, workers } = setup({
      quickLookPictures: (file, outDir, signal) => {
        asked.push({ file, outDir, signal });
        return new Promise((resolve) => {
          answer = resolve;
        });
      },
    });
    const done = service.start(['/decks']);
    const w = workers[0];
    if (!w) throw new Error('no worker');
    w.emit({ type: 'quicklook', requestId: 'q1', file: '/decks/a.key', outDir: '/tmp/ql' });
    expect(asked.map((a) => [a.file, a.outDir])).toEqual([['/decks/a.key', '/tmp/ql']]);
    answer({ ok: false, message: 'Placeholder reason.' });
    await Promise.resolve();
    await Promise.resolve();
    expect(w.sent.at(-1)).toEqual({
      type: 'drawn',
      requestId: 'q1',
      result: { ok: false, message: 'Placeholder reason.' },
    });
    w.emit({ type: 'quicklook', requestId: 'q2', file: '/decks/b.ppt', outDir: '/tmp/ql-b' });
    expect(asked[1]?.signal.aborted).toBe(false);
    service.cancel(w.runId);
    expect(asked[1]?.signal.aborted).toBe(true);
    w.emit({ type: 'finished', run: summary(w.runId) });
    await done;
  });

  it('says plainly, as a drawing’s answer, when this process cannot use Quick Look', async () => {
    const { service, workers } = setup();
    const done = service.start(['/decks']);
    const w = workers[0];
    if (!w) throw new Error('no worker');
    w.emit({ type: 'quicklook', requestId: 'q1', file: '/decks/a.key', outDir: '/tmp/ql' });
    await Promise.resolve();
    await Promise.resolve();
    expect(w.sent.at(-1)).toEqual({
      type: 'drawn',
      requestId: 'q1',
      result: { ok: false, message: 'Pictures cannot be made here.' },
    });
    w.emit({ type: 'finished', run: summary(w.runId) });
    await done;
  });

  describe('giving way to the main process’s writes (Session 16)', () => {
    it('lets a write go at once when no import runs', async () => {
      const { service } = setup();
      const way = service.giveWay();
      await way.ready;
      expect(typeof way.done).toBe('function');
    });

    it('asks the running import to give way, waits for it, and tells it to go on once written', async () => {
      const { service, workers } = setup();
      void service.start(['/x']);
      const w = workers[0];
      if (!w) throw new Error('no worker');
      let let_in = false;
      const way = service.giveWay();
      const waiting = way.ready.then(() => {
        let_in = true;
      });
      const ask = w.sent.find((m) => m.type === 'give-way');
      expect(ask).toBeDefined();
      // Raised to normal priority while the write waits, so it is not waiting on a starved process.
      expect(w.boosts).toEqual([true]);
      await Promise.resolve();
      expect(let_in).toBe(false);
      w.emit({ type: 'gave-way', id: ask?.id ?? '', waiting: true });
      await waiting;
      expect(let_in).toBe(true);
      way.done();
      expect(w.sent.at(-1)).toEqual({ type: 'go-on', id: ask?.id });
      expect(w.boosts).toEqual([true, false]);
    });

    it('goes ahead after its limit if the import does not answer, and when the run ends', async () => {
      vi.useFakeTimers();
      try {
        const { service, workers } = setup();
        void service.start(['/x']);
        const w = workers[0];
        if (!w) throw new Error('no worker');
        let first = false;
        void service.giveWay(1500).ready.then(() => (first = true));
        await vi.advanceTimersByTimeAsync(1499);
        expect(first).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(first).toBe(true);
        let second = false;
        void service.giveWay(1500).ready.then(() => (second = true));
        w.emit({ type: 'finished', run: summary(w.runId) });
        await vi.advanceTimersByTimeAsync(0);
        expect(second).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe('an import’s write, and media other presentations show (F1, alpha.27)', () => {
  it('passes on that a write changed media other presentations show, and nothing of it for one that did not', async () => {
    const { service, mocks, workers } = setup();
    const done = service.start(['/presentations'], {});
    const w = workers[0];
    w?.emit({ type: 'wrote', runId: w.runId, presentationId: 'p1', replaced: false, mediaChanged: true });
    w?.emit({ type: 'wrote', runId: w.runId, presentationId: 'p2', replaced: true });
    expect(mocks.onWrote.mock.calls).toEqual([
      [{ presentationId: 'p1', replaced: false, mediaChanged: true }],
      [{ presentationId: 'p2', replaced: true }],
    ]);
    expect(mocks.onWrote.mock.calls[1]?.[0]).not.toHaveProperty('mediaChanged');
    w?.emit({ type: 'finished', run: summary(w.runId) });
    await expect(done).resolves.toMatchObject({ ok: true });
  });
});

describe('what an import’s end names (F6, alpha.27)', () => {
  /** What each run's end named: onFinished's second argument, undefined when any may have changed. */
  const named = (mocks: ReturnType<typeof setup>['mocks']) =>
    mocks.onFinished.mock.calls.map((call) => call[1]);

  it('names none of the presentations when its worker says nothing others show changed after its last write', async () => {
    const { service, mocks, workers } = setup();
    const done = service.start(['/placeholder-photos'], {});
    const w = workers[0];
    w?.emit({ type: 'wrote', runId: w.runId, presentationId: 'p1', replaced: false });
    w?.emit({ type: 'finished', run: summary(w.runId), shownChanged: false });
    await expect(done).resolves.toMatchObject({ ok: true });
    expect(mocks.onFinished.mock.calls).toEqual([[summary(w?.runId ?? ''), []]]);
  });

  it('names none (any may have changed) when its worker says some did, or says nothing of it', async () => {
    const { service, mocks, workers } = setup();
    const first = service.start(['/placeholder-a'], {});
    workers[0]?.emit({ type: 'finished', run: summary(workers[0].runId), shownChanged: true });
    await first;
    const second = service.start(['/placeholder-b'], {});
    workers[1]?.emit({ type: 'finished', run: summary(workers[1].runId) });
    await second;
    expect(named(mocks)).toEqual([undefined, undefined]);
  });

  it('names none when the run failed, its worker died, or it was Find missing media…', async () => {
    const { service, mocks, workers } = setup();
    const failed = service.start(['/placeholder-a'], {});
    workers[0]?.emit({ type: 'failed', runId: workers[0].runId, message: 'placeholder failure' });
    await failed;
    const died = service.start(['/placeholder-b'], {});
    workers[1]?.exit(9);
    await died;
    // A relink fills in files and moves what used them, with no 'wrote' to name them: whatever its worker says.
    const relinked = service.relink('/placeholder-folder', ['placeholder-media']);
    workers[2]?.emit({ type: 'finished', run: summary(workers[2].runId), shownChanged: false });
    await relinked;
    expect(mocks.onFinished.mock.calls.map((call) => call[0])).toEqual([
      null,
      null,
      summary(workers[2]?.runId ?? ''),
    ]);
    expect(named(mocks)).toEqual([undefined, undefined, undefined]);
  });
});

describe('committed worker recovery delivery', () => {
  it('delivers matching finished recoveries once after stopping the closed worker', () => {
    const onRecovered = vi.fn<NonNullable<ImportServiceDeps['onRecovered']>>();
    const { service, workers } = setup({ onRecovered });
    void service.start(['/placeholder.png']);
    const w = workers[0];
    if (!w) throw new Error('No worker started.');
    onRecovered.mockImplementation(() => {
      expect(w.sent.at(-1)).toEqual({ type: 'end' });
    });
    const finished: FromWorker = {
      type: 'finished',
      run: summary(w.runId),
      recoveredMediaIds: ['placeholder-repaired'],
    };
    w.emit(finished);
    w.emit(finished);
    expect(onRecovered).toHaveBeenCalledExactlyOnceWith(['placeholder-repaired']);
    service.stop();
  });

  it('ignores a mismatched run and never delivers failed-worker or late recovery lists', () => {
    const onRecovered = vi.fn<NonNullable<ImportServiceDeps['onRecovered']>>();
    const { service, workers, mocks } = setup({ onRecovered });
    void service.start(['/placeholder.png']);
    const w = workers[0];
    if (!w) throw new Error('No worker started.');
    w.emit({
      type: 'finished',
      run: summary('placeholder-wrong-run'),
      recoveredMediaIds: ['placeholder-repaired'],
    });
    expect(onRecovered).not.toHaveBeenCalled();
    expect(mocks.onFinished).not.toHaveBeenCalled();
    w.emit({ type: 'failed', runId: w.runId, message: 'Placeholder failed worker' });
    w.emit({ type: 'finished', run: summary(w.runId), recoveredMediaIds: ['placeholder-repaired'] });
    expect(onRecovered).not.toHaveBeenCalled();
    service.stop();
  });
});

describe('an import’s process started as files are chosen (alpha.33)', () => {
  it('is the next run’s, and is started once however often it is asked for', async () => {
    const { service, workers } = setup();
    service.ready();
    service.ready();
    expect(workers).toHaveLength(1);
    expect(workers[0]?.sent).toEqual([]);
    const run = service.start(['/x']);
    expect(workers).toHaveLength(1);
    const [worker] = workers;
    if (!worker) throw new Error('no worker');
    worker.emit({ type: 'finished', run: summary(worker.runId) });
    expect((await run).ok).toBe(true);
    void service.start(['/y']);
    expect(workers).toHaveLength(2);
  });

  it('is not kept for ever, nor past quitting, and one that ended meanwhile is not used', () => {
    vi.useFakeTimers();
    try {
      const { service, workers } = setup();
      service.ready();
      vi.advanceTimersByTime(10 * 60_000);
      expect(workers[0]?.sent).toEqual([{ type: 'end' }]);
      vi.advanceTimersByTime(5000);
      expect(workers[0]?.killed).toBe(true);
      service.ready();
      workers[1]?.exit(1);
      void service.start(['/x']);
      expect(workers).toHaveLength(3);
      const other = setup();
      other.service.ready();
      other.service.stop();
      expect(other.workers[0]?.killed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is not started while the screens change', () => {
    const { service, workers } = setup({ transitionsEndAt: () => Date.now() + 1000 });
    service.ready();
    expect(workers).toEqual([]);
  });

  it('tells who follows the run where it is, and each time files are in', () => {
    const { service, workers } = setup({ wide: () => true });
    const heard: string[] = [];
    void service.start(['/x'], { automatic: true }, undefined, {
      at: (file) => heard.push(file),
      came: () => heard.push('came'),
    });
    const [worker] = workers;
    if (!worker) throw new Error('no worker');
    const { runId } = worker;
    worker.emit({
      type: 'progress',
      progress: { runId, phase: 'importing', done: 0, total: 2, current: 'Placeholder.mp4' },
    });
    worker.emit({ type: 'came', runId });
    expect(heard).toEqual(['Placeholder.mp4', 'came']);
    worker.emit({ type: 'ask-wide', requestId: 'a' });
    expect(worker.sent.at(-1)).toEqual({ type: 'wide', requestId: 'a', wide: true });
  });
});
