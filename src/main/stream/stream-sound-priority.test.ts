import type * as Os from 'node:os';
import { constants } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStreamSoundWindow } from './stream-sound-window';

/**
 * streamprio (O25 = A, the owner's "All recommended", 3 Dec 2026 17:10): on CI's two-core Windows the stream's sound
 * page did not run for 751 ms and the stream lost that sound (the S5 hunt, run 47039700056). On Windows its process
 * runs above normal; a Mac lets only its administrator raise a process, so the Mac stays as today.
 */

const { windows, set } = vi.hoisted(() => ({
  /** Each window made: its page's listeners by event, and the process its page runs in now (0: none yet). */
  windows: [] as { listeners: Map<string, (() => void)[]>; pid: number }[],
  /** node:os setPriority, as the window calls it. */
  set: vi.fn<(pid: number, priority: number) => void>(),
}));
vi.mock('electron', () => ({
  BrowserWindow: vi.fn(function Window() {
    const made = { listeners: new Map<string, (() => void)[]>(), pid: 4242 };
    windows.push(made);
    const add = (event: string, listener: () => void) => {
      made.listeners.set(event, [...(made.listeners.get(event) ?? []), listener]);
    };
    return {
      webContents: {
        on: add,
        once: (event: string, listener: () => void) => {
          const once = () => {
            made.listeners.set(
              event,
              (made.listeners.get(event) ?? []).filter((kept) => kept !== once),
            );
            listener();
          };
          add(event, once);
        },
        getOSProcessId: () => made.pid,
      },
    };
  }),
}));
vi.mock('../windows/renderer', () => ({ loadPage: vi.fn() }));
vi.mock('../windows/web-preferences', () => ({ secureWebPreferences: () => ({}) }));
vi.mock('node:os', async (importOriginal) => ({ ...(await importOriginal<typeof Os>()), setPriority: set }));

afterEach(() => {
  windows.length = 0;
  set.mockReset();
});

/** `run` as on `platform` (the window asks process.platform). */
function on<T>(platform: NodeJS.Platform, run: () => T): T {
  const was = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  try {
    return run();
  } finally {
    if (was) Object.defineProperty(process, 'platform', was);
  }
}

/** The page's `event`, as Electron sends it to every listener. */
function emit(event: string, made = windows[0]): void {
  for (const listener of [...(made?.listeners.get(event) ?? [])]) listener();
}

const ABOVE = constants.priority.PRIORITY_ABOVE_NORMAL;

describe('the stream sound page’s process priority (streamprio, O25 = A)', () => {
  it('on Windows runs above normal once its page is ready, and not before', () => {
    const lines: string[] = [];
    on('win32', () => {
      createStreamSoundWindow((line) => lines.push(line));
      expect(set, 'nothing is set before the page has its process').not.toHaveBeenCalled();
      emit('dom-ready');
    });
    expect(set.mock.calls, 'its own process, above normal').toEqual([[4242, ABOVE]]);
    expect(lines, 'the log says so').toEqual(['its process runs above normal']);
  });

  it('every load sets it again: a reloaded page can run in a new process', () => {
    on('win32', () => {
      createStreamSoundWindow();
      emit('dom-ready');
      const made = windows[0];
      if (made) made.pid = 4343;
      emit('dom-ready');
    });
    expect(set.mock.calls).toEqual([
      [4242, ABOVE],
      [4343, ABOVE],
    ]);
  });

  it('a page with no process yet (0) is never set: setPriority(0) would raise Drashti’s main process instead', () => {
    on('win32', () => {
      createStreamSoundWindow();
      const made = windows[0];
      if (made) made.pid = 0;
      emit('dom-ready');
    });
    expect(set).not.toHaveBeenCalled();
  });

  it('a Mac and Linux are unchanged (only their administrator can raise a process)', () => {
    for (const platform of ['darwin', 'linux'] as const)
      on(platform, () => {
        windows.length = 0;
        createStreamSoundWindow();
        emit('dom-ready');
      });
    expect(set).not.toHaveBeenCalled();
  });

  it('a refusal leaves it as Windows started it: the page loads on, and the log names it', () => {
    const lines: string[] = [];
    set.mockImplementationOnce(() => {
      throw new Error('refused');
    });
    on('win32', () => {
      createStreamSoundWindow((line) => lines.push(line));
      expect(() => {
        emit('dom-ready');
      }, 'a refusal does not stop the page').not.toThrow();
    });
    expect(set, 'it was asked').toHaveBeenCalledTimes(1);
    expect(lines).toEqual(['its process could not run above normal: it runs as Windows started it']);
  });
});
