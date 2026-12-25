import { createHash } from 'node:crypto';
import { existsSync, rmSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readState, writePrivateState } from '../../files/state-file';

/*
 * No GPU warm-up at a start whose drawing an earlier start already made (alpha.31, for the owner's older Intel Mac: the
 * hall black and the operator window busy for seconds at every opening). What a warm-up is for, the graphics chip's
 * pipelines, Chromium and the system keep on the disk: at the next start each is read back, not made (measured on an
 * M5: 0.4 ms in place of 5 ms each), and drawing the warm-up's hundreds of scenes again gains nothing.
 *
 * So once a hall screen, or the LIVE picture, has drawn its warm-up whole, Main keeps what it was drawn with: this
 * Drashti and its drawing's own code, its Chromium, the system, the graphics chip with its driver, how Chromium draws,
 * the displays' colours (many pipelines change a picture's colours to its display's as they draw it), and Chromium's
 * shader stores in the data folder. A later start with all of it the same needs no warm-up. Anything new, missing, not
 * readable or not known in time warms up as before; so does the start after a crash or a power cut, and the one after
 * the GPU process stopped. LIVE is kept apart from the hall: it warms up kinds of its own (native Covers, the window's
 * own parts).
 */

/** The pages kept apart, each for what it warmed up. */
export type WarmedPage = 'hall' | 'live';
type Kept = Partial<Record<WarmedPage, string>>;

/** Chromium's shader stores in the data folder: Graphite's (Apple silicon), Ganesh's, WebGL's (the Max effects), and the rest. */
const SHADER_STORES = [
  'GraphiteDawnCache',
  'GrShaderCache',
  'GPUCache',
  'ShaderCache',
  'DawnGraphiteCache',
  'GPUPersistentCache',
];

/** Those there now, each with when it was made (one taken away and made again is empty); null where there is none. */
function storesOf(folder: string): string | null {
  const there = SHADER_STORES.flatMap((name) => {
    try {
      return [`${name} ${String(statSync(join(folder, name)).birthtimeMs)}`];
    } catch {
      return [];
    }
  });
  return there.length > 0 ? there.join(', ') : null;
}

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
  /** What earlier starts drew their warm-ups whole with. */
  private kept: Kept;
  /** Chromium's shader stores as Main started. */
  private readonly stores: string | null;
  /** What each page's warm-up began to be drawn with, at this start. */
  private readonly begun: Partial<Record<WarmedPage, Promise<string | null>>> = {};
  private said: () => void = () => undefined;
  private readonly chipSaid = new Promise<void>((resolve) => {
    this.said = resolve;
  });
  /** The GPU process stopped at this start: nothing here counts from then. */
  private stopped = false;
  /** What no longer counts could not be taken off the disk: tried again as Drashti quits. */
  private owed = false;

  constructor(private readonly deps: WarmedBeforeDeps) {
    this.file = join(deps.folder, 'warmed-before.json');
    this.after =
      deps.after ??
      ((ms, fn) => {
        setTimeout(fn, ms).unref();
      });
    const read = readState(this.file, parse);
    this.kept = read.status === 'ok' ? read.value : {};
    // Read as Main starts, before Chromium makes its folders again. Gone, what was kept goes too: the next start would
    // find them made again, and empty.
    this.stores = storesOf(deps.folder);
    if (this.stores === null) this.forget();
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
    // The stores as Main started, and still: Chromium may have made one again since.
    const stores = storesOf(this.deps.folder);
    return !this.stopped && kind !== null && stores === this.stores && `${String(stores)} ${kind}` === before;
  }

  /** This page's warm-up begins (its first here): what it is drawn with. */
  begins(page: WarmedPage): void {
    this.begun[page] ??= this.kind();
  }

  /**
   * This page drew its warm-up whole: kept for the next start, a moment later, if all of it was drawn with the same: a
   * projector plugged in since it began has had nothing drawn in its colours.
   */
  drewWhole(page: WarmedPage): void {
    const { [page]: begun = null } = this.begun;
    this.after(KEEP_AFTER_MS, () => {
      void Promise.all([begun, this.kind()]).then(([first, now]) => {
        const stores = storesOf(this.deps.folder);
        if (now === null || first !== now || stores === null || this.stopped) return;
        const kept = `${stores} ${now}`;
        if (this.kept[page] !== kept) this.write({ ...this.kept, [page]: kept });
      });
    });
  }

  /** The GPU process stopped: perhaps its driver or what it kept is at fault, so the next start warms up again. */
  gpuGone(): void {
    this.stopped = true;
    this.forget();
  }

  /**
   * What earlier starts kept no longer counts, here or at the next start: only a warm-up drawn whole from now. A file
   * that cannot be written is taken away; and where a lock holds that off too, it is tried again at quit.
   */
  forget(flush = false): void {
    this.kept = {};
    this.owed = existsSync(this.file) && !this.write({}, flush) && !this.removed();
  }

  /** Drashti quits: what could not be forgotten is, now, waiting through a moment's lock (state-file.ts). */
  quits(): void {
    if (this.owed) this.forget(true);
  }

  /** Asked each time: a projector may be plugged in after the start. */
  private kind(): Promise<string | null> {
    return this.chipSaid.then(() => this.deps.kind()).catch(() => null);
  }

  private removed(): boolean {
    try {
      rmSync(this.file, { force: true });
      return true;
    } catch {
      return false;
    }
  }

  private write(kept: Kept, flush = false): boolean {
    this.kept = kept;
    try {
      // Never held for the disk, on Main's thread: lost to a power cut, the next start warms up again.
      writePrivateState(this.file, JSON.stringify(kept), { flush });
      this.owed = false;
      return true;
    } catch (error) {
      this.deps.log(
        `Warm-up: not kept for the next start, which warms up again (${error instanceof Error ? error.message : String(error)})`,
      );
      return false;
    }
  }
}

/**
 * The drawing's own code, as this build has it: its two pages name every script and style they are made of, each by what
 * is in it, so any change to what is drawn changes them. A build with the same version number too.
 */
export async function drawingCode(rendererDir: string): Promise<string> {
  const pages = await Promise.all(
    ['output.html', 'index.html'].map((page) => readFile(join(rendererDir, page))),
  );
  return createHash('sha256').update(Buffer.concat(pages)).digest('hex');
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
