import { ChildProcess } from 'node:child_process';
import { channel } from 'node:diagnostics_channel';
import type * as Fs from 'node:fs/promises';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { basename } from 'node:path';

type Event = [stage: number, state: number, errno: number, exit: number];
interface Trace {
  result: number;
  events: Event[];
  dropped: number;
}
const fs = createRequire(import.meta.url)('node:fs/promises') as typeof Fs;

/** Read data properties only. Never inspect an error's message, path, arguments, output, identity or cause. */
function number(error: unknown, key: 'errno' | 'code', min: number, max: number): number {
  try {
    const value: unknown = Object.getOwnPropertyDescriptor(error, key)?.value;
    return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : 0;
  } catch {
    return 0;
  }
}

/**
 * Test-only observation of the store's original calls, with their original arguments and errors unchanged.
 * Stage: mkdir1/lstat2/chmod3/readdir4/unlink5/open6/rename7/write8/sync9/close10/read11 (readFile or read);
 * whoami20/icacls21; unexpected test failure99. State: start0/success1/failure2.
 * Result255 means the test action threw. At most64 numeric events are retained, plus a dropped-event count.
 */
export async function traceWifiPrivate(run: () => Promise<number>): Promise<Trace> {
  const trace: Trace = { result: 255, events: [], dropped: 0 };
  const restore: (() => void)[] = [];
  const emit = (event: Event): void => {
    if (trace.events.length < 64) trace.events.push(event);
    else trace.dropped = Math.min(2_147_483_647, trace.dropped + 1);
  };
  const failure = (stage: number, error: unknown): Event => [
    stage,
    2,
    number(error, 'errno', -2_147_483_648, 2_147_483_647),
    number(error, 'code', 0, 65_535),
  ];
  const wrap = (target: object, name: string, stage: number, after?: (value: unknown) => void): void => {
    const previous = Object.getOwnPropertyDescriptor(target, name);
    const original: unknown = Reflect.get(target, name);
    if (typeof original !== 'function') throw new Error('Private trace unavailable.');
    Object.defineProperty(target, name, {
      configurable: true,
      enumerable: previous?.enumerable ?? false,
      writable: true,
      value: async (...args: unknown[]): Promise<unknown> => {
        emit([stage, 0, 0, 0]);
        try {
          const value: unknown = await Reflect.apply(original, target, args);
          emit([stage, 1, 0, 0]);
          after?.(value);
          return value;
        } catch (error) {
          emit(failure(stage, error));
          throw error;
        }
      },
    });
    restore.push(() => {
      if (previous) Object.defineProperty(target, name, previous);
      else Reflect.deleteProperty(target, name);
    });
  };
  const child = channel('child_process');
  const observe = (message: unknown): void => {
    const process = (message as { process?: unknown } | null)?.process;
    if (!(process instanceof ChildProcess)) return;
    // Node publishes this channel in the constructor, before spawnfile is assigned.
    const stage = (): number => {
      const name = typeof process.spawnfile === 'string' ? basename(process.spawnfile).toLowerCase() : '';
      return name === 'whoami.exe' ? 20 : name === 'icacls.exe' ? 21 : name === 'powershell.exe' ? 22 : 0;
    };
    const spawn = (): void => {
      const id = stage();
      if (id !== 0) emit([id, 0, 0, 0]);
    };
    const error = (error: Error): void => {
      const id = stage();
      if (id !== 0) emit(failure(id, error));
    };
    const close = (code: number | null): void => {
      const id = stage();
      if (id !== 0) emit([id, code === 0 ? 1 : 2, 0, number({ code }, 'code', 0, 65_535)]);
    };
    process.once('spawn', spawn);
    process.once('error', error);
    process.once('close', close);
    restore.push(() => {
      process.removeListener('spawn', spawn);
      process.removeListener('error', error);
      process.removeListener('close', close);
    });
  };
  try {
    for (const [name, stage] of [
      ['mkdir', 1],
      ['lstat', 2],
      ['chmod', 3],
      ['readdir', 4],
      ['unlink', 5],
      ['rename', 7],
    ] as const)
      wrap(fs, name, stage);
    wrap(fs, 'open', 6, (handle) => {
      if (typeof handle !== 'object' || handle === null) throw new Error('Private trace unavailable.');
      for (const [name, stage] of [
        ['writeFile', 8],
        ['sync', 9],
        ['close', 10],
        ['readFile', 11],
        ['read', 11],
      ] as const)
        wrap(handle, name, stage);
    });
    syncBuiltinESMExports();
    child.subscribe(observe);
    const result = await run();
    trace.result = Number.isInteger(result) && result >= 0 && result <= 255 ? result : 255;
  } catch (error) {
    emit(failure(99, error));
  } finally {
    child.unsubscribe(observe);
    for (const undo of restore.reverse()) undo();
    syncBuiltinESMExports();
  }
  return trace;
}
