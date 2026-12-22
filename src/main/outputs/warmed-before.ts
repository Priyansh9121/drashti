import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readState, writePrivateState } from '../state-file';

/*
 * No GPU warm-up at a start whose drawing an earlier start already made (alpha.31, for the owner's older Intel Mac: the
 * hall black and the operator window busy for seconds at every opening). What a warm-up is for, the graphics chip's
 * pipelines, Chromium and the system keep on the disk: at the next start each is read back, not made (measured on an
 * M5: 0.4 ms in place of 5 ms each), and drawing the warm-up's hundreds of scenes again gains nothing.
 *
 * So once a hall screen, or the LIVE picture, has drawn its warm-up whole, Main keeps what it was drawn with: this
 * Drashti, its Chromium, the system, the graphics chip with its driver, how Chromium draws, and the displays' colours
 * (many pipelines change a picture's colours to its display's as they draw it). A later start with all of it the same,
 * and Chromium's shader cache still in the data folder, needs no warm-up. Anything new, missing, not readable or not
 * known in time warms up as before; so does the start after a crash or a power cut, and the one after the GPU process
 * stopped. LIVE is kept apart from the hall: it warms up kinds of its own (native Covers, the window's own parts).
 */

/** The pages kept apart, each for what it warmed up. */
export type WarmedPage = 'hall' | 'live';
type Kept = Partial<Record<WarmedPage, string>>;

/** Chromium's shader caches in the data folder: Graphite's (Apple silicon) and Ganesh's. */
const SHADER_CACHES = ['GraphiteDawnCache', 'GrShaderCache'];

/** The longest a start waits for Chromium to say which chip it draws with: past it, warmed up as before. */
export const KIND_WAIT_MS = 4000;

/** A warm-up counts this long after it ended, when what it made is on the disk too: Drashti closed before then warms up again. */
export const KEEP_AFTER_MS = 10_000;

export interface WarmedBeforeDeps {
  /** The data folder. */
  folder: string;
  /** What this start draws with, once Chromium has said (index.ts); null where it cannot be told. */
  kind: () => Promise<string | null>;
  log: (line: string) => void;
  /** Runs `fn` after `ms`, never keeping Drashti open. */
  after?: (ms: number, fn: () => void) => void;
}

const parse = (raw: unknown): Kept | null => {
  if (typeof raw !== 'object' || raw === null) return null;
  const { hall, live } = raw as Record<string, unknown>;
  return {
    ...(typeof hall === 'string' ? { hall } : {}),
    ...(typeof live === 'string' ? { live } : {}),
  };
};

export class WarmedBefore {
  private readonly file: string;
  private readonly after: (ms: number, fn: () => void) => void;
  /** What earlier starts drew their warm-ups whole with; none where Chromium's shader cache has gone. */
  private kept: Kept;
  private said: () => void = () => undefined;
  private readonly chipSaid = new Promise<void>((resolve) => {
    this.said = resolve;
  });
  /** The GPU process stopped at this start: nothing here counts from then. */
  private stopped = false;

  constructor(private readonly deps: WarmedBeforeDeps) {
    this.file = join(deps.folder, 'warmed-before.json');
    this.after =
      deps.after ??
      ((ms, fn) => {
        setTimeout(fn, ms).unref();
      });
    // Read as Main starts, before Chromium makes its folders again.
    const read = readState(this.file, parse);
    const cached = SHADER_CACHES.some((name) => existsSync(join(deps.folder, name)));
    this.kept = read.status === 'ok' && cached ? read.value : {};
  }

  /** Whether an earlier start kept anything for this page: if not, nothing is waited for. */
  mayHave(page: WarmedPage): boolean {
    return this.kept[page] !== undefined;
  }

  /** Chromium's GPU process has said how it draws. */
  gpuSaid(): void {
    this.said();
  }

  /** Whether this page needs no warm-up at this start. */
  async answer(page: WarmedPage): Promise<boolean> {
    const before = this.kept[page];
    if (before === undefined) return false;
    const kind = await Promise.race([
      this.kind(),
      new Promise<null>((resolve) => {
        this.after(KIND_WAIT_MS, () => {
          resolve(null);
        });
      }),
    ]);
    return !this.stopped && kind === before;
  }

  /** This page drew its warm-up whole: kept for the next start, a moment later. */
  drewWhole(page: WarmedPage): void {
    this.after(KEEP_AFTER_MS, () => {
      void this.kind().then((kind) => {
        if (kind === null || this.stopped || this.kept[page] === kind) return;
        this.write({ ...this.kept, [page]: kind });
      });
    });
  }

  /** The GPU process stopped: perhaps its driver or what it kept is at fault, so the next start warms up again. */
  gpuGone(): void {
    this.stopped = true;
    this.forget();
  }

  /** What earlier starts kept no longer counts, here or at the next start: only a warm-up drawn whole from now. */
  forget(): void {
    this.kept = {};
    if (existsSync(this.file)) this.write({});
  }

  /** Asked each time: a projector may be plugged in after the start. */
  private kind(): Promise<string | null> {
    return this.chipSaid.then(() => this.deps.kind()).catch(() => null);
  }

  private write(kept: Kept): void {
    this.kept = kept;
    try {
      writePrivateState(this.file, JSON.stringify(kept));
    } catch (error) {
      this.deps.log(
        `Warm-up: not kept for the next start, which warms up again (${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }
}

/**
 * Chromium's GPU details as one line of what a pipeline depends on: each chip with its driver, and the renderer's name.
 * Null where the chip it draws with names no driver: a new one would go unseen, so every start warms up as before.
 */
export function chipOf(info: unknown): string | null {
  if (typeof info !== 'object' || info === null) return null;
  const { gpuDevice, auxAttributes } = info as { gpuDevice?: unknown; auxAttributes?: unknown };
  if (!Array.isArray(gpuDevice)) return null;
  const drawsWith = (gpuDevice as ({ active?: unknown; driverVersion?: unknown } | null)[]).filter(
    (d) => d?.active,
  );
  const named = drawsWith.every((d) => typeof d?.driverVersion === 'string' && d.driverVersion !== '');
  if (drawsWith.length === 0 || !named) return null;
  const renderer = (auxAttributes as { glRenderer?: unknown } | null | undefined)?.glRenderer;
  return JSON.stringify([gpuDevice, typeof renderer === 'string' ? renderer : '']);
}
