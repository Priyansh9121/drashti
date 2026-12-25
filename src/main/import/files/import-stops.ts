import { basename } from 'node:path';
import type { AutomaticImportNotice } from '../../../shared/library/import';
import type { Found } from '../../playlists/smart-folders';

/*
 * A file that stops the import's own process (alpha.31), in a folder Drashti takes from by itself: the drop folder, or
 * a smart playlist's. Tried again at every look, it kept out for ever all that came with it. So the files are halved,
 * each half by itself, down to the one the process stops at, and the others come in. That one is left alone after three
 * times in a row, the last by itself, and said once: the file as it lies, until it changes or Drashti starts again.
 * Where it stops whatever the file (no memory, a virus scanner), no file is to blame: none is left alone, and the folder
 * is tried whole at each look until something comes in. A Cancel ends it all.
 */

const STOPS_MAX = 3;
/** So many files stop it, each by itself, with none taken between: it is not the files. */
const NOT_THE_FILES = 5;
export const STOPS_IT =
  'Drashti could not read it: the import stopped at it each time. It is left where it is; a new copy of it may work.';

/** What the import of a folder's files came to: without a run, how it ended (shared/library/import.ts). */
export type FolderImport =
  { ok: true; runId: string } | { ok: false; message: string; ended?: 'stopped' | 'cancelled' };

/** What became of some files: in the library or told of, the import's process stopped with them in it, or cancelled. */
export type Taken = 'taken' | 'stopped' | 'cancelled';

export class ImportStops {
  /** By name in the folder: how often in a row, each file as it was then. */
  private readonly stops = new Map<string, Found & { times: number }>();
  /** Files left alone in this look, to be said at its end. */
  private blamed: string[] = [];
  /** How many stopped it by themselves in a row, with none taken between, and those left alone for it. */
  private row: { stopped: number; blamed: string[] } = { stopped: 0, blamed: [] };
  /** It stops whatever the file: no halving until something is taken. */
  private whatever = false;

  constructor(private readonly notice: (notice: AutomaticImportNotice) => void) {}

  /** Whether this file, as it is now, is left alone. */
  leaves(name: string, now: Found): boolean {
    const stop = this.stops.get(name);
    if (!stop) return false;
    if (stop.size === now.size && stop.mtimeMs === now.mtimeMs) return stop.times === STOPS_MAX;
    this.stops.delete(name);
    return false;
  }

  /** The files left alone. */
  left(): string[] {
    return [...this.stops].flatMap(([name, { times }]) => (times === STOPS_MAX ? [name] : []));
  }

  /** Files gone from the folder are forgotten. */
  keep(files: ReadonlyMap<string, Found>): void {
    for (const name of this.stops.keys()) if (!files.has(name)) this.stops.delete(name);
  }

  clear(): void {
    this.stops.clear();
    this.whatever = false;
  }

  /**
   * Take these files. `take` imports some together; once `goesOn` says no (on air, the folder no longer followed), the
   * rest wait for the next look. False: cancelled.
   */
  async take(
    names: readonly string[],
    files: ReadonlyMap<string, Found>,
    take: (names: readonly string[]) => Promise<Taken>,
    goesOn: () => boolean,
  ): Promise<boolean> {
    this.blamed = [];
    this.row = { stopped: 0, blamed: [] };
    const over = await this.part(names, files, take, goesOn);
    for (const name of [...this.blamed, ...this.row.blamed])
      this.notice({ refused: [{ name: basename(name), reason: STOPS_IT }] });
    return over !== 'cancelled';
  }

  private notTheFiles(): boolean {
    return this.whatever;
  }

  private async part(
    names: readonly string[],
    files: ReadonlyMap<string, Found>,
    take: (names: readonly string[]) => Promise<Taken>,
    goesOn: () => boolean,
  ): Promise<Taken> {
    const came = await take(names);
    if (came === 'cancelled') return came;
    if (came === 'taken') {
      this.whatever = false;
      this.blamed.push(...this.row.blamed);
      this.row = { stopped: 0, blamed: [] };
      for (const name of names) this.stops.delete(name);
      return came;
    }
    if (this.whatever) return came;
    const alone = names.length === 1;
    for (const name of names) {
      const times = Math.min((this.stops.get(name)?.times ?? 0) + 1, alone ? STOPS_MAX : STOPS_MAX - 1);
      this.stops.set(name, { ...(files.get(name) ?? { size: 0, mtimeMs: 0 }), times });
      if (times === STOPS_MAX) this.row.blamed.push(name);
    }
    if (alone) {
      this.row.stopped += 1;
      if (this.row.stopped < NOT_THE_FILES) return came;
      this.whatever = true;
      for (const name of this.row.blamed) this.stops.delete(name);
      this.row.blamed = [];
      return came;
    }
    const half = Math.ceil(names.length / 2);
    for (const some of [names.slice(0, half), names.slice(half)]) {
      if (!goesOn()) break;
      if ((await this.part(some, files, take, goesOn)) === 'cancelled') return 'cancelled';
      if (this.notTheFiles()) break;
    }
    return came;
  }
}
