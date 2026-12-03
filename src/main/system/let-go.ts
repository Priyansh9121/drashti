/*
 * A native child let go (robust27 R27-1, the children outside the stream pipeline; encwatch2's letGo there): asked to
 * end (SIGTERM), and killed (SIGKILL) KILL_AFTER_TERM_MS later if it has not gone. SIGTERM only asks: a child wedged
 * where it never reads it (an FFmpeg stuck in a read or the GPU, a recogniser deep in its model, a program stuck in a
 * write) went on running, and what waited for its exit waited for ever. On Windows kill() ends it at once whatever the
 * signal (TerminateProcess), so there the second step finds it gone.
 *
 * Each child let go is kept until it has gone, its timers ending with it. Quitting kills every one still kept at once
 * (killAllLetGo): the main process's stops, the network worker's stop, and any process's exit, so none outlives
 * Drashti. A process has its own list: each kills its own.
 */

/** How long a child asked to end has before it is killed: encwatch2's KILL_AFTER_TERM_MS, for the pipeline's. */
export const KILL_AFTER_TERM_MS = 3000;

/** What letGo needs of a child: a ChildProcess has it (and the tests' stand-ins). */
export interface LetGoChild {
  readonly exitCode?: number | null;
  readonly signalCode?: NodeJS.Signals | null;
  kill(signal?: NodeJS.Signals): boolean;
  once(event: 'exit', listener: () => void): unknown;
}

/** The children let go that have not gone yet, with their timers. */
const kept = new Map<LetGoChild, ReturnType<typeof setTimeout>[]>();
let killedAtExit = false;

const gone = (child: LetGoChild): boolean =>
  (child.exitCode ?? null) !== null || (child.signalCode ?? null) !== null;

function forget(child: LetGoChild): void {
  for (const timer of kept.get(child) ?? []) clearTimeout(timer);
  kept.delete(child);
}

/**
 * Let a native child go: asked to end (kill(), SIGTERM) `termAfterMs` from now (at once by default; later for one
 * whose input has just ended and may still finish by itself), and killed (SIGKILL) KILL_AFTER_TERM_MS after that if
 * it has not gone. One already gone, or already let go, is left as it is.
 */
export function letGo(child: LetGoChild, termAfterMs = 0): void {
  if (kept.has(child) || gone(child)) return;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (ms: number, then: () => void) => {
    const timer = setTimeout(then, ms);
    // Never what keeps a process going: one exiting kills what it still keeps (below).
    timer.unref();
    timers.push(timer);
  };
  kept.set(child, timers);
  child.once('exit', () => {
    forget(child);
  });
  if (!killedAtExit) {
    killedAtExit = true;
    process.once('exit', killAllLetGo);
  }
  const ask = () => {
    if (!kept.has(child)) return;
    child.kill();
    // Its exit told already (a stand-in's comes at once): nothing more.
    if (!kept.has(child)) return;
    later(KILL_AFTER_TERM_MS, () => {
      if (!kept.has(child)) return;
      // Killed: nothing more to do for it, it goes now.
      forget(child);
      child.kill('SIGKILL');
    });
  };
  if (termAfterMs > 0) later(termAfterMs, ask);
  else ask();
}

/** Quitting: kill (SIGKILL) every child let go that has not gone yet, at once. How many there were. */
export function killAllLetGo(): number {
  const children = [...kept.keys()];
  for (const child of children) {
    forget(child);
    child.kill('SIGKILL');
  }
  return children.length;
}

/** How many children let go have not gone yet (the tests). */
export function letGoCount(): number {
  return kept.size;
}
