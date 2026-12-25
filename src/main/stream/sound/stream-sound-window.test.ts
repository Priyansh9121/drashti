import { readFileSync } from 'node:fs';
import { constants } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Switches from '../../app/switches';
import { createProgramWindow, STREAM_PARTITION } from '../program-window';
import {
  createStreamSoundWindow,
  STREAM_SOUND_PARTITION,
  STREAM_SOUND_PRIORITY_HOLD_MS,
  streamSoundPermissionAllowed,
} from './stream-sound-window';

const { made, load, run, consoles, events } = vi.hoisted(() => ({
  made: [] as {
    show: boolean;
    webPreferences: { partition: string; backgroundThrottling: boolean; offscreen?: unknown };
  }[],
  load: vi.fn(),
  /** What `packaged()` answers: not packaged, as in development and the tests, unless a row says so. */
  run: { packaged: false, pid: 4242 },
  /** Each console listener a window was given, as Electron would call it. */
  consoles: [] as ((details: { message: string }) => void)[],
  /** Every other listener the newest window and its page were given, by event name, as Electron would call them. */
  events: new Map<string, (() => void)[]>(),
}));
vi.mock('electron', () => ({
  BrowserWindow: vi.fn(function Window(options: (typeof made)[number]) {
    made.push(options);
    events.clear();
    const listen = (name: string, listener: () => void) => {
      events.set(name, [...(events.get(name) ?? []), listener]);
    };
    return {
      getContentSize: () => [1920, 1080],
      setContentSize: vi.fn(),
      on: vi.fn(listen),
      once: vi.fn(listen),
      isDestroyed: () => false,
      webContents: {
        on: vi.fn((name: string, listener: (details: { message: string }) => void) => {
          if (name === 'console-message') consoles.push(listener);
          else listen(name, listener as () => void);
        }),
        getOSProcessId: () => run.pid,
        isDestroyed: () => false,
        stopPainting: vi.fn(),
        setFrameRate: vi.fn(),
      },
    };
  }),
}));
vi.mock('../../windows/renderer', () => ({ loadPage: load }));
vi.mock('../../windows/web-preferences', () => ({ secureWebPreferences: () => ({}) }));
vi.mock('../../app/switches', async (actual) => ({
  ...(await actual<typeof Switches>()),
  packaged: () => run.packaged,
}));
afterEach(() => {
  run.packaged = false;
  run.pid = 4242;
});

describe('the stream sound window', () => {
  it('keeps the existing stream device session so saved microphone ids are unchanged', () => {
    made.length = 0;
    createStreamSoundWindow();
    expect(made[0]?.webPreferences.partition, 'saved inputs stay in the original device-id namespace').toBe(
      STREAM_PARTITION,
    );
  });

  it('creates a separate BrowserWindow for sound, stays unthrottled and loads no pictures', () => {
    made.length = 0;
    const picture = createProgramWindow({ width: 1920, height: 1080 });
    const window = createStreamSoundWindow();
    expect(window).not.toBe(picture);
    expect(window.webContents).not.toBe(picture.webContents);
    expect(made).toHaveLength(2);
    expect(made[0]?.webPreferences.offscreen).toBeTruthy();
    expect(made[1]).toMatchObject({
      show: false,
      webPreferences: { partition: STREAM_SOUND_PARTITION, backgroundThrottling: false },
    });
    expect(made[1]?.webPreferences.offscreen).toBeUndefined();
    expect(load).toHaveBeenCalledWith(window, 'stream-sound');
  });
  it('grants only its own microphone, on Mac and Windows page addresses, and the dev server’s page in development; never camera, output or display capture', () => {
    for (const url of [
      'file:///Applications/Drashti.app/out/renderer/stream-sound.html',
      'file:///C:/Drashti/out/renderer/stream-sound.html',
      'http://localhost:5173/stream-sound.html',
    ]) {
      expect(streamSoundPermissionAllowed('media', true, url, ['audio'])).toBe(true);
      expect(streamSoundPermissionAllowed('media', false, url, ['audio'])).toBe(false);
      expect(streamSoundPermissionAllowed('media', true, url, ['video'])).toBe(false);
      expect(streamSoundPermissionAllowed('media', true, url, ['audio', 'video'])).toBe(false);
      // It asks only for its microphone: a request or a check that names no device is refused (P02).
      expect(streamSoundPermissionAllowed('media', true, url, [])).toBe(false);
      expect(streamSoundPermissionAllowed('media', true, url, null)).toBe(false);
      for (const other of ['speaker-selection', 'display-capture', 'clipboard-read'])
        expect(streamSoundPermissionAllowed(other, true, url, ['audio'])).toBe(false);
    }
    expect(streamSoundPermissionAllowed('media', true, 'file:///x/stream.html', ['audio'])).toBe(false);
    expect(
      streamSoundPermissionAllowed('media', true, 'https://example.invalid/stream-sound.html', ['audio']),
    ).toBe(false);
  });

  // Train security pass, NIT1: a packaged Drashti's sound page is always its file: page. The dev server's http: page
  // is refused by this check itself, not only because `own` knows no dev server when packaged.
  it('packaged: its file: page only; an http: page is refused whatever `own` says, as asked and as checked', () => {
    run.packaged = true;
    for (const url of [
      'file:///Applications/Drashti.app/Contents/Resources/app.asar/out/renderer/stream-sound.html',
      'file:///C:/Program%20Files/Drashti/resources/app.asar/out/renderer/stream-sound.html',
    ])
      expect(streamSoundPermissionAllowed('media', true, url, ['audio'])).toBe(true);
    for (const url of [
      'http://localhost:5173/stream-sound.html',
      'http://127.0.0.1:5173/stream-sound.html',
      'http://localhost/out/renderer/stream-sound.html',
    ]) {
      expect(streamSoundPermissionAllowed('media', true, url, ['audio'])).toBe(false);
      expect(streamSoundPermissionAllowed('media', true, url, ['audio'], true)).toBe(false);
      expect(streamSoundPermissionAllowed('media', true, url, ['audio'], false)).toBe(true);
    }
  });

  it('the stream session’s handlers ask it with the packaged answer of this Drashti (no answer of their own)', () => {
    const rules = readFileSync(join(__dirname, '../program-window.ts'), 'utf8');
    expect(rules.match(/streamSoundPermissionAllowed\(/gu)).toHaveLength(2);
    expect(rules.match(/streamSoundPermissionAllowed\(permission, true, url, media\)/gu)).toHaveLength(2);
  });
});

/*
 * sec27c SHOULD-5a: Drashti's log took any line the sound page said to its console that began "[program] ",
 * up to 300 characters, so a page line holding a stream's address and key would be kept there. Only the page's
 * own line (stream-sound/main.ts) goes to the log now.
 */
describe('what the stream sound page says to its console (sec27c SHOULD-5a)', () => {
  const STOPPED = 'the stream’s sound capture stopped';
  /** The sound window's console listener, as Electron calls it, and the log it writes to. */
  const pageConsole = () => {
    const log = vi.fn<(line: string) => void>();
    consoles.length = 0;
    createStreamSoundWindow(log);
    expect(consoles, 'it listens to its page’s console').toHaveLength(1);
    return {
      log,
      say: (message: string) => {
        consoles[0]?.({ message });
      },
    };
  };

  it('keeps out of the log anything else the page says, such as a stream’s address with its key', () => {
    const { log, say } = pageConsole();
    const address = ['rtmp://example.invalid', 'live', ['placeholder', 'stream', 'name'].join('-')].join('/');
    say(`[program] ${address}`);
    say(`[program] ${STOPPED}: ${address}`);
    say(`[program] could not reach ${address}`);
    say(address);
    expect(log).not.toHaveBeenCalled();
  });

  it('logs the page’s one line once, without its [program] mark', () => {
    const { log, say } = pageConsole();
    say(`[program] ${STOPPED}`);
    expect(log.mock.calls).toEqual([[STOPPED]]);
    // The page says it in these words, so the log still gets it.
    const page = join(__dirname, '..', '..', '..', 'renderer', 'src', 'stream-sound', 'main.ts');
    expect(readFileSync(page, 'utf8')).toContain(`console.info('[program] ${STOPPED}')`);
  });
});

/*
 * P1 (alpha.27 rc3, full native run 48108904638): on CI's Windows, with the app held to two processors, six 1080p
 * software decoders and the software encoder, the stream's sound page went unrun for 0.3-1.8 s at a time. Every one of
 * Drashti's renderers was at Normal there (the case reads each one's class every round): its sound was still made
 * (its audio thread runs at the audio's own priority), but its page and its capture's worker waited behind the
 * decoders, so its capture dropped sound, its players' jumps took up to 843 ms to land, and its crossfade gains went
 * unwritten for 1.8 s. It runs at Drashti's own priority now: above normal (File > Run Ahead of Other Programs), the
 * level the main process runs at for the same reason (Session 15), or normal where an admin chose normal.
 */
describe('the stream sound page runs at Drashti’s own priority (P1)', () => {
  const p = constants.priority;
  afterEach(() => {
    vi.useRealTimers();
  });
  /** A stream sound window whose page's process is at `start` (os.getPriority's value), on `platform`. */
  const soundWindow = (
    platform: NodeJS.Platform,
    priority: 'above-normal' | 'normal',
    start = p.PRIORITY_NORMAL,
  ) => {
    const at = new Map<number, number>([[run.pid, start]]);
    const set = vi.fn((pid: number, value: number) => {
      at.set(pid, value);
    });
    const log = vi.fn<(line: string) => void>();
    const mode = { priority };
    createStreamSoundWindow(log, {
      priority: () => mode.priority,
      platform,
      set,
      get: (pid) => at.get(pid) ?? p.PRIORITY_NORMAL,
    });
    const ready = () => {
      for (const listener of events.get('dom-ready') ?? []) listener();
    };
    return { at, set, log, ready, mode };
  };

  it('on Windows, its page’s process goes above normal once the page is ready, and the log says so', () => {
    vi.useFakeTimers();
    const w = soundWindow('win32', 'above-normal');
    expect(w.set, 'nothing before its page is in a process').not.toHaveBeenCalled();
    w.ready();
    expect(w.set.mock.calls).toEqual([[4242, p.PRIORITY_ABOVE_NORMAL]]);
    expect(w.log.mock.calls).toEqual([['its page’s priority normal -> above normal']]);
  });

  it('holds it there: set back by anything else, it is raised again within the hold, and only then', () => {
    vi.useFakeTimers();
    const w = soundWindow('win32', 'above-normal');
    w.ready();
    w.set.mockClear();
    vi.advanceTimersByTime(STREAM_SOUND_PRIORITY_HOLD_MS * 3);
    expect(w.set, 'nothing while it stays above normal').not.toHaveBeenCalled();
    w.at.set(4242, p.PRIORITY_NORMAL);
    vi.advanceTimersByTime(STREAM_SOUND_PRIORITY_HOLD_MS);
    expect(w.set.mock.calls).toEqual([[4242, p.PRIORITY_ABOVE_NORMAL]]);
  });

  it('a new process for its page (after a renderer crash) is raised as well', () => {
    vi.useFakeTimers();
    const w = soundWindow('win32', 'above-normal');
    w.ready();
    run.pid = 5150;
    w.ready();
    expect(w.set.mock.calls.at(-1)).toEqual([5150, p.PRIORITY_ABOVE_NORMAL]);
  });

  it('where an admin set Drashti back to normal, it stays normal, and follows the choice within the hold', () => {
    vi.useFakeTimers();
    const w = soundWindow('win32', 'normal');
    w.ready();
    vi.advanceTimersByTime(STREAM_SOUND_PRIORITY_HOLD_MS * 2);
    expect(w.set).not.toHaveBeenCalled();
    w.mode.priority = 'above-normal';
    vi.advanceTimersByTime(STREAM_SOUND_PRIORITY_HOLD_MS);
    expect(w.set.mock.calls).toEqual([[4242, p.PRIORITY_ABOVE_NORMAL]]);
  });

  it('not on a Mac (only the administrator may raise a process there), as the main process', () => {
    vi.useFakeTimers();
    const w = soundWindow('darwin', 'above-normal');
    w.ready();
    vi.advanceTimersByTime(STREAM_SOUND_PRIORITY_HOLD_MS * 2);
    expect(w.set).not.toHaveBeenCalled();
  });

  it('a process it may not change stays as it was, said once in the log, and the window works on', () => {
    vi.useFakeTimers();
    const log = vi.fn<(line: string) => void>();
    const set = vi.fn(() => {
      throw new Error('EACCES');
    });
    createStreamSoundWindow(log, {
      priority: () => 'above-normal',
      platform: 'win32',
      set,
      get: () => p.PRIORITY_NORMAL,
    });
    for (const listener of events.get('dom-ready') ?? []) listener();
    vi.advanceTimersByTime(STREAM_SOUND_PRIORITY_HOLD_MS * 3);
    expect(log.mock.calls).toEqual([['its page’s priority could not be raised (it stays normal)']]);
  });

  it('stops holding once the window has closed', () => {
    vi.useFakeTimers();
    const w = soundWindow('win32', 'above-normal');
    w.ready();
    for (const listener of events.get('closed') ?? []) listener();
    w.set.mockClear();
    w.at.set(4242, p.PRIORITY_NORMAL);
    vi.advanceTimersByTime(STREAM_SOUND_PRIORITY_HOLD_MS * 3);
    expect(w.set).not.toHaveBeenCalled();
  });

  it('Drashti’s own stream sound window is made with Drashti’s own priority', () => {
    const main = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    expect(main).toMatch(
      /createStreamSoundWindow\(\s*\(line\) => \{[\s\S]*?\},\s*\{ priority: \(\) => mainPriority \},?\s*\)/u,
    );
  });
});
