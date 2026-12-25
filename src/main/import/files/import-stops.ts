import { basename } from 'node:path';
import type { AutomaticImportNotice } from '../../../shared/library/import';
import type { Found } from '../../playlists/smart-folders';

/*
 * A file that stops the import's own process (alpha.31), in a folder Drashti takes from by itself: the drop folder, or
 * a smart playlist's. Tried again at every look, it kept out for ever all that came with it. So the files are halved,
 * each half by itself, down to the one the process stops at, and the others come in. That one is left alone after three
 * times in a row, the last by itself, and said once: the file as it lies, until it changes or Drashti starts again.
 */

const STOPS_MAX = 3;
export const STOPS_IT =
  'Drashti could not read it: the import stopped at it each time. It is left where it is; a new copy of it may work.';

/** What the import of a folder's files came to. `stopped`: its process ended in the middle of them. */
export type FolderImport = { ok: true; runId: string } | { ok: false; message: string; stopped?: true };

export class ImportStops {
  /** By name in the folder: how often in a row, each file as it was then. */
  private readonly stops = new Map<string, Found & { times: number }>();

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
  }

  /**
   * Take these files. `take` imports some together, and answers whether the import's process stopped with them in it;
   * once `goesOn` says no (on air, the folder no longer followed), the rest wait for the next look.
   */
  async take(
    names: readonly string[],
    files: ReadonlyMap<string, Found>,
    take: (names: readonly string[]) => Promise<boolean>,
    goesOn: () => boolean,
  ): Promise<void> {
    if (!(await take(names))) {
      for (const name of names) this.stops.delete(name);
      return;
    }
    const alone = names.length === 1;
    for (const name of names) {
      const times = Math.min((this.stops.get(name)?.times ?? 0) + 1, alone ? STOPS_MAX : STOPS_MAX - 1);
      this.stops.set(name, { ...(files.get(name) ?? { size: 0, mtimeMs: 0 }), times });
      if (times === STOPS_MAX) this.notice({ refused: [{ name: basename(name), reason: STOPS_IT }] });
    }
    if (alone) return;
    const half = Math.ceil(names.length / 2);
    for (const part of [names.slice(0, half), names.slice(half)])
      if (goesOn()) await this.take(part, files, take, goesOn);
  }
}
