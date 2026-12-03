/** Types for scripts/download-file.mjs (alpha.27 L25: the fetch scripts' one download, and its stall). */
/** No bytes for this long ends a try, in milliseconds. */
export const IDLE_MS: number;
export function downloadFile(url: string, to: string, options?: { idleMs?: number }): Promise<void>;
