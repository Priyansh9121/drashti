import type { Page } from '@playwright/test';

export interface PcmDiagnosticWindow {
  askedAt: number;
  fadeAt: number;
  durationMs: number;
  out: string;
  in: string;
}

/** Scratch only: installed by S5 only when the launched app's test env is set. No audio graph changes. */
export async function beginPcmDiagnostics(page: Page): Promise<void> {
  await page.evaluate(() => {
    const rows: { t: number; [key: string]: unknown }[] = [];
    let dropped = 0;
    const retain = (row: (typeof rows)[number]) => {
      if (rows.length < 20_000) rows.push(row);
      else dropped++;
    };
    let ctx: AudioContext | null = null;
    const original = Object.getOwnPropertyDescriptor(AudioContext.prototype, 'createMediaElementSource')
      ?.value as (this: AudioContext, el: HTMLMediaElement) => MediaElementAudioSourceNode;
    const observed: typeof original = function (this: AudioContext, el) {
      const source = original.call(this, el);
      ctx = source.context as AudioContext;
      retain({ t: Date.now(), kind: 'source', key: el.dataset['key'] ?? null });
      return source;
    };
    AudioContext.prototype.createMediaElementSource = observed;
    const names = ['play', 'playing', 'waiting', 'stalled', 'seeking', 'seeked', 'ratechange', 'suspend'];
    const event = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLAudioElement) || !el.dataset['key']) return;
      retain({
        t: Date.now(),
        kind: 'event',
        event: e.type,
        key: el.dataset['key'],
        currentTime: el.currentTime,
        rate: el.playbackRate,
        readyState: el.readyState,
      });
    };
    for (const name of names) document.addEventListener(name, event, true);
    const longtasks = PerformanceObserver.supportedEntryTypes.includes('longtask');
    const longtask = (entry: PerformanceEntry) =>
      retain({
        // Own windows share Main's epoch clock; S5 does not hold it. Convert monotonic entry start to that epoch.
        t: Date.now() - (performance.now() - entry.startTime),
        kind: 'longtask',
        start: entry.startTime,
        duration: entry.duration,
      });
    const observer = longtasks
      ? new PerformanceObserver((list) => list.getEntries().forEach(longtask))
      : null;
    observer?.observe({ type: 'longtask' });
    const sample = () => {
      const t = Date.now();
      const players = [...document.querySelectorAll<HTMLAudioElement>('audio[data-key^="background:"]')].map(
        (el) => ({
          key: el.dataset['key'],
          currentTime: el.currentTime,
          decodedBytes:
            (el as HTMLAudioElement & { webkitAudioDecodedByteCount?: number }).webkitAudioDecodedByteCount ??
            null,
          readyState: el.readyState,
          bufferedEnd: el.buffered.length ? el.buffered.end(el.buffered.length - 1) : null,
          paused: el.paused,
          seeking: el.seeking,
          rate: el.playbackRate,
          leadMs: Number(el.dataset['leadMs'] ?? 0),
        }),
      );
      const output = ctx?.getOutputTimestamp();
      retain({
        t,
        kind: 'sample',
        performanceNow: performance.now(),
        context: ctx
          ? {
              currentTime: ctx.currentTime,
              state: ctx.state,
              contextTime: output?.contextTime ?? null,
              performanceTime: output?.performanceTime ?? null,
            }
          : null,
        players,
      });
    };
    sample();
    const timer = setInterval(sample, 50);
    (globalThis as { s5PcmDiagnostic?: { stop: () => unknown } }).s5PcmDiagnostic = {
      stop: () => {
        clearInterval(timer);
        sample();
        observer?.takeRecords().forEach(longtask);
        observer?.disconnect();
        for (const name of names) document.removeEventListener(name, event, true);
        if (AudioContext.prototype.createMediaElementSource === observed)
          AudioContext.prototype.createMediaElementSource = original;
        return { rows, dropped, longtasks, contextObserved: ctx !== null, intervalMs: 50 };
      },
    };
  });
}

/** Emit after measurement: console IPC/JSON does not compete with the sampled fade's media work. */
export async function retainPcmDiagnostics(page: Page, windows: PcmDiagnosticWindow[]): Promise<void> {
  const result = (await page
    .evaluate(() => {
      const g = globalThis as { s5PcmDiagnostic?: { stop: () => unknown } };
      const result = g.s5PcmDiagnostic?.stop();
      delete g.s5PcmDiagnostic;
      return result;
    })
    .catch(() => null)) as {
    rows: { t: number; kind: string; duration?: number; [key: string]: unknown }[];
    dropped: number;
    longtasks: boolean;
    contextObserved: boolean;
    intervalMs: number;
  } | null;
  if (!result) {
    console.log('S5_PCM_DIAG ' + JSON.stringify({ unavailable: true, windows }));
    return;
  }
  const { rows, ...metadata } = result;
  console.log(
    'S5_PCM_DIAG ' +
      JSON.stringify({
        ...metadata,
        windows,
        firstAt: rows[0]?.t ?? null,
        lastAt: rows.at(-1)?.t ?? null,
        clock:
          'Date.now = engine epoch on own unheld page; performance fields are monotonic ms; audio fields seconds',
      }),
  );
  for (const [fade, window] of windows.entries()) {
    const start = window.askedAt - 1500;
    const end = window.fadeAt + window.durationMs + 2000;
    const selected = rows.filter((row) => row.t <= end && row.t + (row.duration ?? 0) >= start);
    // Exactly one text line per sample batch, with intervening events/longtasks, plus a tail batch.
    let pending: typeof rows = [];
    for (const row of selected) {
      pending.push(row);
      if (row.kind !== 'sample') continue;
      console.log('S5_PCM_BATCH ' + JSON.stringify({ fade, rows: pending }));
      pending = [];
    }
    if (pending.length) console.log('S5_PCM_BATCH ' + JSON.stringify({ fade, rows: pending }));
    console.log(
      'S5_PCM_WINDOW ' +
        JSON.stringify({
          fade,
          ...window,
          start,
          end,
          firstAt: selected[0]?.t ?? null,
          lastAt: selected.at(-1)?.t ?? null,
          note: 'Players removed by the unchanged scenario are absent; timer gaps are observed, never interpolated.',
        }),
    );
  }
}
