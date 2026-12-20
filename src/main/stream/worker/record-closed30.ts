import type { WriteStream } from 'node:fs';
/** Buffered writes must close successfully before Main can offer to open a recording. */
export function onRecordClosed30(
  out: WriteStream,
  elapsedMs: number,
  done: (file: string, elapsedMs: number) => void,
): void {
  out.once('close', () => {
    if (!out.errored && out.bytesWritten > 0 && typeof out.path === 'string') done(out.path, elapsedMs);
  });
}
