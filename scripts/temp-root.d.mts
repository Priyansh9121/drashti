export function clearStaleTempRoots(base?: string, now?: number): number;
export function makeTempRoot(base?: string): string;
export function tempEnv(dir: string): { TMPDIR: string; TEMP: string; TMP: string };
export function removeTempRoot(dir: string): void;
export function ramTempBase(options?: {
  platform?: NodeJS.Platform;
  statfs?: (path: string) => { type: number | bigint; bavail: number | bigint; bsize: number | bigint };
  canWrite?: (path: string) => boolean;
  mounts?: (path: string) => string[] | null;
}): { base: string | null; why: string };
export function unitTempEnv(
  env?: Record<string, string | undefined>,
): { TMPDIR: string; TEMP: string; TMP: string } | Record<string, never>;
