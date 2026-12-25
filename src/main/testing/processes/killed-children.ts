/** What killAndWait needs of a child process (a ChildProcess has it). */
export interface Killable {
  readonly exitCode: number | null;
  readonly signalCode: NodeJS.Signals | null;
  readonly pid?: number | undefined;
  kill(signal: NodeJS.Signals): boolean;
  once(event: 'exit', listener: () => void): unknown;
}

/**
 * Kills each child (SIGKILL) and waits until every one has exited, never longer than `capMs` in all, however many
 * there are (10 s). A test removes its folder only after this: Windows lets a file go only once the process that had
 * it open has exited, and a killed FFmpeg can take seconds to (Session 58, CI's Windows: the folder still held 2 s
 * after the kill, EPERM). A child that has exited already, or never started (no pid), counts at once. True when all
 * have exited; false at the cap, when the caller's removal goes ahead and retries as it would have anyway.
 */
export async function killAndWait(children: readonly Killable[], capMs = 10_000): Promise<boolean> {
  const gone = children.map(
    (child) =>
      new Promise<void>((resolve) => {
        if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
          resolve();
          return;
        }
        child.once('exit', () => {
          resolve();
        });
        child.kill('SIGKILL');
      }),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cap = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
    }, capMs);
  });
  try {
    return await Promise.race([Promise.all(gone).then(() => true), cap]);
  } finally {
    clearTimeout(timer);
  }
}
