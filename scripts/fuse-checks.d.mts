export interface Verdict {
  ok: boolean;
  why: string;
}
export const FUSES: [number, number, string][];
export function fusesAsWanted(electron: string): Promise<Verdict>;
export function runAsNodeRefused(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  limitMs: number,
): Promise<Verdict>;
/**
 * Start the app once with one hex digit of its archive's first file hash changed (`start` says whether it started),
 * then put the archive back: ok when it did not start.
 */
export function archiveRefused(
  asar: string,
  start: () => Promise<{ started: boolean; log: string }>,
): Promise<Verdict>;
