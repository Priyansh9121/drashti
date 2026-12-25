import { type ExitFirstChild, type ExitFirstChildOptions, exitFirstChild } from './exit-first-child';

/*
 * Tests only (robust27 R27-1): a stand-in for a native child that never reads its SIGTERM, as a wedged FFmpeg, a
 * recogniser deep in a model or a program stuck in a write does not: asked to end, it goes on; only a SIGKILL ends
 * it. Nothing is started. Every signal it is sent is kept, in order (no signal given is SIGTERM, as Node's kill()).
 */

export interface TermDeafChild extends ExitFirstChild {
  /** Each signal it was sent, in order. */
  readonly signals: NodeJS.Signals[];
}

export function termDeafChild(o: ExitFirstChildOptions = {}): TermDeafChild {
  const child = exitFirstChild(o);
  const end = child.kill.bind(child);
  const signals: NodeJS.Signals[] = [];
  child.kill = (signal: NodeJS.Signals = 'SIGTERM') => {
    signals.push(signal);
    return signal === 'SIGKILL' ? end('SIGKILL') : true;
  };
  return Object.assign(child, { signals });
}
