import { BrowserWindow, type Session, type WebContents } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Switches from '../app/switches';
import {
  aloneInItsPage,
  applyStreamSessionSecurity,
  createProgramWindow,
  isStreamPage,
  streamPermissionAllowed,
} from './program-window';

const { made, run } = vi.hoisted(() => ({
  made: [] as {
    options: { webPreferences?: { offscreen?: unknown } };
    painting: boolean;
    listeners: Map<string, unknown>;
  }[],
  /** What `packaged()` answers: not packaged, as in development and the tests, unless a row says so. */
  run: { packaged: false },
}));

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(function Window(options: { webPreferences?: { offscreen?: unknown } }) {
    const win = { options, painting: true, listeners: new Map<string, unknown>() };
    made.push(win);
    return {
      getContentSize: () => [1920, 1080],
      setContentSize: vi.fn(),
      webContents: {
        setFrameRate: vi.fn(),
        on: (event: string, listener: unknown) => {
          win.listeners.set(event, listener);
        },
        stopPainting: () => {
          win.painting = false;
        },
        startPainting: () => {
          win.painting = true;
        },
      },
    };
  }),
}));
vi.mock('../windows/renderer', () => ({ loadPage: () => Promise.resolve() }));
vi.mock('../windows/web-preferences', () => ({ secureWebPreferences: () => ({}) }));
vi.mock('../app/switches', async (actual) => ({
  ...(await actual<typeof Switches>()),
  packaged: () => run.packaged,
}));
// S28 B: a grant to the Program page that names no device waits for its capture on a timer; rows here move time.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  run.packaged = false;
  vi.useRealTimers();
});

describe('the stream session’s permissions', () => {
  const page = 'file:///Applications/Drashti.app/Contents/Resources/app.asar/out/renderer/stream.html';

  it('gives the picture page its camera but refuses microphone and mixed media requests', () => {
    expect(isStreamPage(page)).toBe(true);
    expect(isStreamPage('http://localhost:5173/stream.html')).toBe(true);
    expect(isStreamPage('file:///x/out/renderer/index.html')).toBe(false);
    expect(streamPermissionAllowed('media', true, page, ['video'])).toBe(true);
    expect(streamPermissionAllowed('media', true, page, ['audio'])).toBe(false);
    expect(streamPermissionAllowed('media', true, page, ['video', 'audio'])).toBe(false);
    expect(streamPermissionAllowed('media', true, page, ['unknown'])).toBe(false);
    // Its own picture: Chromium asks getDisplayMedia as 'media' naming no device, and the display handler then gives
    // it only to the Program window's main frame. A check that names no device is refused (P02).
    expect(streamPermissionAllowed('media', true, page, [])).toBe(true);
    expect(streamPermissionAllowed('media', true, page, null)).toBe(false);
    expect(streamPermissionAllowed('media', false, page, ['video'])).toBe(false);
    expect(streamPermissionAllowed('media', true, 'file:///x/out/renderer/index.html', ['video'])).toBe(
      false,
    );
    for (const other of [
      'notifications',
      'geolocation',
      'display-capture',
      'speaker-selection',
      'clipboard-read',
    ])
      expect(streamPermissionAllowed(other, true, page, []), other).toBe(false);
  });
});

describe('the stream session’s permissions, packaged (train security, NIT1’s record-only item)', () => {
  // A packaged Drashti's picture page is its file: page only, as its sound page is (stream-sound-window.ts). The dev
  // server's http: page is refused by these checks themselves, not only because `own` knows no dev server when
  // packaged: defense in depth.
  const devPages = [
    'http://localhost:5173/stream.html',
    'http://127.0.0.1:5173/stream.html',
    'http://localhost/out/renderer/stream.html',
  ];

  it('its file: page only: an http: page is no stream page, so neither its camera nor its own picture', () => {
    run.packaged = true;
    for (const url of [
      'file:///Applications/Drashti.app/Contents/Resources/app.asar/out/renderer/stream.html',
      'file:///C:/Program%20Files/Drashti/resources/app.asar/out/renderer/stream.html',
    ]) {
      expect(isStreamPage(url)).toBe(true);
      expect(streamPermissionAllowed('media', true, url, ['video'])).toBe(true);
      expect(streamPermissionAllowed('media', true, url, [])).toBe(true);
    }
    for (const url of devPages) {
      expect(isStreamPage(url)).toBe(false);
      expect(isStreamPage(url, true)).toBe(false);
      expect(isStreamPage(url, false)).toBe(true);
      expect(streamPermissionAllowed('media', true, url, ['video'])).toBe(false);
      expect(streamPermissionAllowed('media', true, url, [])).toBe(false);
    }
  });

  it('in development (not packaged), the dev server’s page is still the stream page', () => {
    for (const url of devPages) {
      expect(isStreamPage(url)).toBe(true);
      expect(streamPermissionAllowed('media', true, url, ['video'])).toBe(true);
    }
  });

  it('the handlers and the capture ask with this Drashti’s packaged answer (no answer of their own)', () => {
    const source = readFileSync(join(__dirname, 'program-window.ts'), 'utf8');
    expect(
      source.match(/streamPermissionAllowed\(permission, rules\.isProgram\(contents\), url, media\)/gu),
    ).toHaveLength(2);
    expect(source.match(/isStreamPage\(frame\.url\) &&/gu)).toHaveLength(1);
  });
});

describe('the Program window', () => {
  it('is drawn off screen, and none of its frames reach the main process: its page captures itself (Session 58, C26)', () => {
    made.length = 0;
    createProgramWindow({ width: 1920, height: 1080 });
    expect(made).toHaveLength(1);
    expect(made[0]?.options.webPreferences?.offscreen).toBeTruthy();
    // Without a graphics chip each frame was a whole picture copied into the main process, and the next waited for it.
    expect(made[0]?.painting).toBe(false);
  });
});

it('routes microphone permission to the sound renderer in the original stream session, without granting its camera or display capture', () => {
  const handlers: {
    check?: (
      contents: WebContents,
      permission: string,
      origin: string,
      details: { requestingUrl: string; mediaType?: 'audio' | 'video' | 'unknown'; isMainFrame: boolean },
    ) => boolean;
    request?: (
      contents: WebContents,
      permission: string,
      answer: (allowed: boolean) => void,
      details: { requestingUrl: string; mediaTypes: string[]; isMainFrame: boolean },
    ) => void;
    display?: (request: { frame: { parent: null; url: string } }, answer: (grant: object) => void) => void;
  } = {};
  const session = {
    setPermissionRequestHandler: (next: NonNullable<typeof handlers.request>) => {
      handlers.request = next;
    },
    setPermissionCheckHandler: (next: NonNullable<typeof handlers.check>) => {
      handlers.check = next;
    },
    setDisplayMediaRequestHandler: (next: NonNullable<typeof handlers.display>) => {
      handlers.display = next;
    },
  } as unknown as Session;
  const url = 'file:///generated/stream-sound.html';
  const pictureUrl = 'file:///generated/stream.html';
  // Alone in its window, as Drashti's stream page always is (S28 2b).
  const pictureFrame = { parent: null, url: pictureUrl, framesInSubtree: [] as unknown[] };
  pictureFrame.framesInSubtree.push(pictureFrame);
  const picture = { getURL: () => pictureUrl, mainFrame: pictureFrame } as unknown as WebContents,
    sound = { getURL: () => url } as WebContents;
  const rules = {
    isProgram: (contents: WebContents | null) => contents === picture,
    isSound: (contents: WebContents | null) => contents === sound,
    isOwnPage: (href: string) => href === url || href === pictureUrl,
  };
  applyStreamSessionSecurity(session, rules);
  if (!handlers.request || !handlers.display || !handlers.check)
    throw new Error('The stream session did not install its rules');
  expect(
    handlers.check(sound, 'media', 'file://', { requestingUrl: url, mediaType: 'audio', isMainFrame: true }),
  ).toBe(true);
  expect(
    handlers.check(sound, 'media', 'file://', { requestingUrl: url, mediaType: 'video', isMainFrame: true }),
  ).toBe(false);
  expect(
    handlers.check(sound, 'media', 'file://', {
      requestingUrl: url,
      mediaType: 'unknown',
      isMainFrame: true,
    }),
  ).toBe(false);
  const answer = vi.fn();
  handlers.request(sound, 'media', answer, { requestingUrl: url, mediaTypes: ['audio'], isMainFrame: true });
  expect(answer).toHaveBeenLastCalledWith(true);
  handlers.request(sound, 'media', answer, { requestingUrl: url, mediaTypes: ['video'], isMainFrame: true });
  expect(answer).toHaveBeenLastCalledWith(false);
  handlers.request({ getURL: () => url } as WebContents, 'media', answer, {
    requestingUrl: url,
    mediaTypes: ['audio'],
    isMainFrame: true,
  });
  expect(answer).toHaveBeenLastCalledWith(false);
  // Sound's role never bypasses phase1's own-document and main-frame checks.
  handlers.request(sound, 'media', answer, {
    requestingUrl: url,
    mediaTypes: ['audio'],
    isMainFrame: false,
  });
  expect(answer).toHaveBeenLastCalledWith(false);
  handlers.request(sound, 'media', answer, {
    requestingUrl: pictureUrl,
    mediaTypes: ['audio'],
    isMainFrame: true,
  });
  expect(answer).toHaveBeenLastCalledWith(false);
  expect(
    handlers.check(sound, 'media', 'file://', {
      requestingUrl: url,
      mediaType: 'audio',
      isMainFrame: false,
    }),
  ).toBe(false);
  expect(
    handlers.check(
      { getURL: () => 'https://example.invalid/stream-sound.html' } as WebContents,
      'media',
      'file://',
      {
        requestingUrl: url,
        mediaType: 'audio',
        isMainFrame: true,
      },
    ),
  ).toBe(false);
  // The picture role keeps its camera, but cannot borrow the sound role's microphone authority.
  expect(
    handlers.check(picture, 'media', 'file://', {
      requestingUrl: pictureUrl,
      mediaType: 'audio',
      isMainFrame: true,
    }),
  ).toBe(false);
  expect(
    handlers.check(picture, 'media', 'file://', {
      requestingUrl: pictureUrl,
      mediaType: 'video',
      isMainFrame: true,
    }),
  ).toBe(true);
  for (const mediaTypes of [['audio'], ['video', 'audio']]) {
    handlers.request(picture, 'media', answer, {
      requestingUrl: pictureUrl,
      mediaTypes,
      isMainFrame: true,
    });
    expect(answer).toHaveBeenLastCalledWith(false);
  }
  handlers.request(picture, 'media', answer, {
    requestingUrl: pictureUrl,
    mediaTypes: ['video'],
    isMainFrame: true,
  });
  expect(answer).toHaveBeenLastCalledWith(true);
  // The picture page's own capture (getDisplayMedia names no device) is still let through to the display handler;
  // the sound page never needs it. A check that names no device passes on neither (P02).
  handlers.request(picture, 'media', answer, {
    requestingUrl: pictureUrl,
    mediaTypes: [],
    isMainFrame: true,
  });
  expect(answer).toHaveBeenLastCalledWith(true);
  handlers.request(sound, 'media', answer, { requestingUrl: url, mediaTypes: [], isMainFrame: true });
  expect(answer).toHaveBeenLastCalledWith(false);
  expect(handlers.check(picture, 'media', 'file://', { requestingUrl: pictureUrl, isMainFrame: true })).toBe(
    false,
  );
  expect(handlers.check(sound, 'media', 'file://', { requestingUrl: url, isMainFrame: true })).toBe(false);
  const capture = vi.fn();
  handlers.display({ frame: { parent: null, url } }, capture);
  expect(capture).toHaveBeenCalledWith({});
});

describe('the Program page’s media is refused while it has a frame of its own (S28 2b, lead 21:57)', () => {
  /** A page whose main frame holds `frames` frames, itself counted. */
  const withFrames = (url: string, frames: number) => {
    const main = { parent: null, url, framesInSubtree: [] as unknown[] };
    main.framesInSubtree.push(main);
    for (let i = 1; i < frames; i++) main.framesInSubtree.push({ parent: main, url: 'about:blank' });
    return { contents: { getURL: () => url, mainFrame: main } as unknown as WebContents, main };
  };

  it('a page whose only frame is its own is alone; one with any other frame is not', () => {
    expect(aloneInItsPage(withFrames('file:///generated/stream.html', 1).contents)).toBe(true);
    for (const frames of [2, 3, 8])
      expect(
        aloneInItsPage(withFrames('file:///generated/stream.html', frames).contents),
        `${frames} frames`,
      ).toBe(false);
  });

  it('with a frame of its own, the Program page is refused its camera, its own picture and the capture; the sound page is not affected', () => {
    const handlers: {
      request?: (
        contents: WebContents,
        permission: string,
        answer: (allowed: boolean) => void,
        details: { requestingUrl: string; mediaTypes: string[]; isMainFrame: boolean },
      ) => void;
      display?: (request: { frame: unknown }, answer: (grant: object) => void) => void;
    } = {};
    const session = {
      setPermissionRequestHandler: (next: NonNullable<typeof handlers.request>) => {
        handlers.request = next;
      },
      setPermissionCheckHandler: vi.fn(),
      setDisplayMediaRequestHandler: (next: NonNullable<typeof handlers.display>) => {
        handlers.display = next;
      },
    } as unknown as Session;
    const pictureUrl = 'file:///generated/stream.html';
    const soundUrl = 'file:///generated/stream-sound.html';
    const alone = withFrames(pictureUrl, 1);
    const framed = withFrames(pictureUrl, 2);
    const sound = withFrames(soundUrl, 2);
    const programs = new Set([alone.contents, framed.contents]);
    applyStreamSessionSecurity(session, {
      isProgram: (contents) => contents !== null && programs.has(contents),
      isSound: (contents) => contents === sound.contents,
      isOwnPage: (href) => href === pictureUrl || href === soundUrl,
    });
    if (!handlers.request || !handlers.display)
      throw new Error('The stream session did not install its rules');
    const ask = (page: { contents: WebContents }, url: string, mediaTypes: string[]) => {
      const answer = vi.fn();
      handlers.request?.(page.contents, 'media', answer, {
        requestingUrl: url,
        mediaTypes,
        isMainFrame: true,
      });
      return answer.mock.calls[0]?.[0] as unknown;
    };
    expect(ask(alone, pictureUrl, ['video']), 'alone: its camera').toBe(true);
    expect(ask(alone, pictureUrl, []), 'alone: its own picture').toBe(true);
    expect(ask(framed, pictureUrl, ['video']), 'with a frame: no camera').toBe(false);
    expect(ask(framed, pictureUrl, []), 'with a frame: no picture asked as a device or its own').toBe(false);
    expect(ask(sound, soundUrl, ['audio']), 'the sound page keeps its microphone').toBe(true);
    // The display handler finds the Program window by its main frame.
    const windows = BrowserWindow as unknown as { getAllWindows?: () => unknown[] };
    windows.getAllWindows = () => [alone, framed].map((page) => ({ webContents: page.contents }));
    try {
      const capture = (page: { main: unknown }) => {
        const answer = vi.fn();
        handlers.display?.({ frame: page.main }, answer);
        return answer.mock.calls[0]?.[0] as unknown;
      };
      expect(capture(alone), 'alone: its own capture').toEqual({ video: alone.main });
      expect(capture(framed), 'with a frame: none').toEqual({});
    } finally {
      delete windows.getAllWindows;
    }
  });
});

describe('a grant to the Program page that names no device is owed the page’s own capture (S28 B, lead 21:47)', () => {
  const pictureUrl = 'file:///generated/stream.html';
  const LINE = 'Stream capture asked as a device: the stream page started again (S28)';
  const CLOSED =
    'Stream capture asked as a device: the stream page had already closed, so nothing was started again (S28)';
  /** A Program page whose main frame holds `frames` frames, itself counted; it can start again, or be closed. */
  const programPage = (frames = 1, closed = false) => {
    const main = { parent: null, url: pictureUrl, framesInSubtree: [] as unknown[] };
    main.framesInSubtree.push(main);
    for (let i = 1; i < frames; i++) main.framesInSubtree.push({ parent: main, url: 'about:blank' });
    const reload = vi.fn();
    const contents = {
      getURL: () => pictureUrl,
      mainFrame: main,
      isDestroyed: () => closed,
      reload,
    } as unknown as WebContents;
    return { contents, main, reload };
  };
  type Page = ReturnType<typeof programPage>;
  const windows = BrowserWindow as unknown as { getAllWindows?: () => unknown[] };
  afterEach(() => {
    delete windows.getAllWindows;
  });

  function stand(pages: Page[]) {
    const handlers: {
      request?: (
        contents: WebContents,
        permission: string,
        answer: (allowed: boolean) => void,
        details: { requestingUrl: string; mediaTypes: string[]; isMainFrame: boolean },
      ) => void;
      display?: (request: { frame: unknown }, answer: (grant: object) => void) => void;
    } = {};
    const session = {
      setPermissionRequestHandler: (next: NonNullable<typeof handlers.request>) => {
        handlers.request = next;
      },
      setPermissionCheckHandler: vi.fn(),
      setDisplayMediaRequestHandler: (next: NonNullable<typeof handlers.display>) => {
        handlers.display = next;
      },
    } as unknown as Session;
    const lines: string[] = [];
    const kept: string[] = [];
    const programs = new Set(pages.map((page) => page.contents));
    applyStreamSessionSecurity(session, {
      isProgram: (contents) => contents !== null && programs.has(contents),
      isOwnPage: (href) => href === pictureUrl,
      log: (line) => {
        lines.push(line);
      },
      logCapture: (line) => {
        kept.push(line);
      },
    });
    windows.getAllWindows = () => pages.map((page) => ({ webContents: page.contents }));
    return {
      ask(page: Page, mediaTypes: string[]) {
        const answer = vi.fn();
        handlers.request?.(page.contents, 'media', answer, {
          requestingUrl: pictureUrl,
          mediaTypes,
          isMainFrame: true,
        });
        return answer.mock.calls[0]?.[0] as unknown;
      },
      capture(frame: unknown) {
        const answer = vi.fn();
        handlers.display?.({ frame }, answer);
        return answer.mock.calls[0]?.[0] as unknown;
      },
      /** How many times the line was logged, in the permission log and in the log kept always. */
      startedAgain: () => [lines, kept].map((all) => all.filter((line) => line === LINE).length),
      /** How many times the closed page's line was logged, in the same two logs. */
      alreadyClosed: () => [lines, kept].map((all) => all.filter((line) => line === CLOSED).length),
    };
  }

  it('a grant no capture of its own picture follows within 500 ms: the page starts again once, and the line is logged', () => {
    const page = programPage();
    const s = stand([page]);
    expect(s.ask(page, []), 'its own picture, asked').toBe(true);
    vi.advanceTimersByTime(499);
    expect(page.reload, 'not before the 500 ms are up').not.toHaveBeenCalled();
    expect(s.startedAgain()).toEqual([0, 0]);
    vi.advanceTimersByTime(1);
    expect(page.reload, 'the page starts again at 500 ms').toHaveBeenCalledOnce();
    expect(s.startedAgain(), 'the line, in both logs').toEqual([1, 1]);
    expect(s.alreadyClosed(), 'not the closed page’s line').toEqual([0, 0]);
    vi.advanceTimersByTime(10_000);
    expect(page.reload, 'once').toHaveBeenCalledOnce();
    expect(s.startedAgain()).toEqual([1, 1]);
  });

  it('the page’s own capture within the window: nothing more, each time; its camera is owed nothing', () => {
    const page = programPage();
    const s = stand([page]);
    expect(s.ask(page, ['video']), 'its camera').toBe(true);
    for (const time of ['first', 'second']) {
      expect(s.ask(page, []), `its own picture, asked (${time})`).toBe(true);
      vi.advanceTimersByTime(400);
      expect(s.capture(page.main), `its own capture (${time})`).toEqual({ video: page.main });
    }
    vi.advanceTimersByTime(10_000);
    expect(page.reload, 'the page goes on').not.toHaveBeenCalled();
    expect(s.startedAgain()).toEqual([0, 0]);
  });

  it('a capture pays only its own page’s grant, and only one: another page’s capture or a frame of its own pays nothing', () => {
    const first = programPage();
    const second = programPage();
    const s = stand([first, second]);
    expect(s.ask(first, [])).toBe(true);
    expect(s.capture(second.main), 'the other page’s own capture').toEqual({ video: second.main });
    expect(s.capture({ parent: first.main, url: pictureUrl }), 'a frame inside the page').toEqual({});
    vi.advanceTimersByTime(500);
    expect(first.reload, 'its grant is still owed: it starts again').toHaveBeenCalledOnce();
    expect(second.reload, 'the other page goes on').not.toHaveBeenCalled();
    expect(s.ask(second, [])).toBe(true);
    expect(s.ask(second, [])).toBe(true);
    expect(s.capture(second.main)).toEqual({ video: second.main });
    vi.advanceTimersByTime(500);
    expect(second.reload, 'two grants, one capture: it starts again').toHaveBeenCalledOnce();
    expect(first.reload).toHaveBeenCalledOnce();
    expect(s.startedAgain()).toEqual([2, 2]);
  });

  it('a refused grant is owed nothing, and a page already closed is not started again: its own line says so, never the started-again one', () => {
    const framed = programPage(2);
    const closed = programPage(1, true);
    const s = stand([framed, closed]);
    expect(s.ask(framed, []), 'with a frame of its own (2b)').toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(framed.reload).not.toHaveBeenCalled();
    expect(s.startedAgain()).toEqual([0, 0]);
    expect(s.ask(closed, [])).toBe(true);
    vi.advanceTimersByTime(500);
    expect(closed.reload, 'a closed page is not reloaded').not.toHaveBeenCalled();
    expect(s.startedAgain(), 'never said to have started again').toEqual([0, 0]);
    expect(s.alreadyClosed(), 'its own line, in both logs').toEqual([1, 1]);
  });
});
