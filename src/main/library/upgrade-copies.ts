/*
 * The library's copy from before an upgrade (owner item 17, OLDBAK (B), D = 14 days). RED: the rule is not built yet;
 * this stub removes nothing.
 */

/** How old the copy is, at least, before it goes. */
export const UPGRADE_COPY_DAYS = 14;

/** The file calls the rule makes (tests: refusals as Windows makes them). */
export interface UpgradeCopiesFs {
  readdirSync(dir: string): string[];
  statSync(file: string): { mtimeMs: number };
  rmSync(file: string, options: { force: true }): void;
}

export interface UpgradeCopiesStart {
  dir: string;
  version: number;
  upgraded: boolean;
  cleanQuit: boolean;
  now: number;
  fs?: UpgradeCopiesFs;
  log: { info(line: string): void; warn(line: string): void };
}

export function removeUpgradeCopies(start: UpgradeCopiesStart): void {
  void start;
}
