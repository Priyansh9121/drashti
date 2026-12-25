import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DECODE_HARDWARE_MS,
  DECODE_HARDWARE_SCRIPT,
  DECODE_PROFILE_NAMES,
  decodeHardware,
} from '../lighter-copies/decode-hardware';
import { askInOwnPage, type HevcPage } from './hevc-page';

/*
 * N34 (alpha.27): the HEVC question's own hidden page asks which codecs this computer decodes in hardware, once its
 * HEVC questions are said, by executeJavaScript of the one fixed question (decode-hardware.ts), and the run keeps the
 * answer. It never holds the HEVC answer; the page waits for it before it goes; and a page that cannot say (it fails,
 * is closed on quit, its process goes, or it is too late) leaves it not known (today's rule). Electron is stood in for,
 * as in windows/electron-pages.test.ts: no app runs. The run keeps its first answer, so the one test that gives an
 * answer is the last.
 */

const { calls, page, hevc, logged, shut, events } = vi.hoisted(() => ({
  calls: [] as string[],
  page: { decode: (): Promise<unknown> => Promise.resolve(null) },
  hevc: { kinds: (): Promise<unknown> => Promise.resolve(null) },
  logged: [] as string[],
  shut: { count: 0 },
  events: new Map<string, () => void>(),
}));
vi.mock('../../logs/log', () => ({
  log: {
    info: (line: string) => {
      logged.push(line);
    },
  },
}));
vi.mock('electron', () => ({
  WebContentsView: vi.fn(function View() {
    return {
      webContents: {
        once: (event: string, listener: () => void) => {
          events.set(event, listener);
        },
        isDestroyed: () => false,
        close: () => {
          shut.count += 1;
        },
        loadURL: (url: string) => {
          calls.push(url);
          return Promise.resolve();
        },
        executeJavaScript: (script: string) => {
          calls.push(script);
          if (script.startsWith('Promise.all(')) return page.decode();
          return Promise.resolve(true);
        },
      },
    };
  }),
}));
vi.mock('./plays-hevc', () => ({
  askHevcQuestions: () => {
    calls.push('codec questions');
    return { answer: Promise.resolve(true), kinds: hevc.kinds() };
  },
}));

const NOT_TOLD =
  'Which video codecs this computer decodes in hardware could not be told: lighter copies keep the whole-computer rule';

const open = () => {
  calls.length = 0;
  shut.count = 0;
  return askInOwnPage('placeholder codec question');
};
const ask = async () => {
  const probe = open();
  await probe.answer;
  await vi.waitFor(() => {
    expect(calls).toHaveLength(4);
  });
  // Its answer is told before the page goes.
  await vi.waitFor(() => {
    expect(shut.count).toBe(1);
  });
};
/** The decode question held until released: `asked` once the page has asked it. */
const held = () => {
  let release: (said: unknown) => void = () => undefined;
  let wasAsked: () => void = () => undefined;
  const asked = new Promise<void>((resolve) => {
    wasAsked = resolve;
  });
  page.decode = () => {
    wasAsked();
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  return {
    asked,
    release: (said: unknown) => {
      release(said);
    },
  };
};

afterEach(() => {
  vi.useRealTimers();
});

describe('the HEVC page asks the decode question', () => {
  it('after its CSP and its HEVC questions, as the one fixed code; a page that fails leaves it not known', async () => {
    page.decode = () => Promise.reject(new Error('Placeholder page gone'));
    await ask();
    expect(calls[0]).toBe('about:blank');
    expect(calls[1]).toContain('Content-Security-Policy');
    expect(calls[2]).toBe('codec questions');
    expect(calls[3]).toBe(DECODE_HARDWARE_SCRIPT);
    expect(decodeHardware.now).toBeNull();
    expect(logged).toEqual([NOT_TOLD]);
  });
  it('never holds the HEVC answer, and the page stays until the decode question is said', async () => {
    const decode = held();
    const probe = open();
    await decode.asked;
    // HEVC is answered, and its other kinds said, while the decode question is still out.
    expect(await probe.answer).toBe(true);
    expect(await probe.kinds).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(shut.count).toBe(0);
    decode.release('placeholder: something else');
    await vi.waitFor(() => {
      expect(shut.count).toBe(1);
    });
    expect(decodeHardware.now).toBeNull();
  });
  it('asks it only once HEVC’s other kinds are said, never beside them (mount’s NIT 2)', async () => {
    let sayKinds: (kinds: unknown) => void = () => undefined;
    hevc.kinds = () =>
      new Promise((resolve) => {
        sayKinds = resolve;
      });
    try {
      const decode = held();
      const probe = open();
      expect(await probe.answer).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      // The CSP and the HEVC questions only, while the kinds are out.
      expect(calls).toHaveLength(3);
      expect(calls[2]).toBe('codec questions');
      sayKinds(null);
      await decode.asked;
      expect(calls[3]).toBe(DECODE_HARDWARE_SCRIPT);
      decode.release('placeholder: something else');
      await vi.waitFor(() => {
        expect(shut.count).toBe(1);
      });
    } finally {
      hevc.kinds = () => Promise.resolve(null);
    }
    expect(decodeHardware.now).toBeNull();
  });
  it('is not known when the page is closed on quit, or its process goes, while the question is out', async () => {
    const ends: ((probe: HevcPage) => void)[] = [
      (probe) => {
        probe.close();
      },
      () => {
        events.get('render-process-gone')?.();
      },
      () => {
        events.get('destroyed')?.();
      },
    ];
    for (const end of ends) {
      const decode = held();
      const probe = open();
      await decode.asked;
      end(probe);
      expect(shut.count).toBe(1);
      expect(decodeHardware.now).toBeNull();
      // What a page being closed may still say is never the run's answer (mount's NIT 1); the page is not closed twice.
      decode.release(Array.from({ length: DECODE_PROFILE_NAMES.length }, () => false));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(shut.count).toBe(1);
      expect(decodeHardware.now).toBeNull();
    }
  });
  it('is not known when the page has not said within its time, and the page then goes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const decode = held();
    logged.length = 0;
    open();
    await decode.asked;
    await vi.advanceTimersByTimeAsync(DECODE_HARDWARE_MS - 1);
    expect(shut.count).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => {
      expect(shut.count).toBe(1);
    });
    expect(decodeHardware.now).toBeNull();
    expect(logged).toEqual([NOT_TOLD]);
  });
  it('keeps what Chromium said for the run', async () => {
    page.decode = () =>
      Promise.resolve([
        true,
        true,
        null,
        false,
        false,
        false,
        false,
        false,
        true,
        null,
        false,
        false,
        false,
        true,
      ]);
    await ask();
    expect(calls[3]).toBe(DECODE_HARDWARE_SCRIPT);
    expect(decodeHardware.now).toEqual({
      'h264-8': true,
      'hevc-8': true,
      'vp9-8': false,
      'vp9-10': false,
      'av1-8': false,
      'av1-10': false,
      'h264-8-8k': false,
      'hevc-8-8k': true,
      'vp9-8-8k': false,
      'vp9-10-8k': false,
      'av1-8-8k': false,
      'av1-10-8k': true,
    });
    // The line Diagnostics and CI read.
    expect(logged[logged.length - 1]).toBe(
      'Video codecs this computer decodes at 2160p60, and at 4320p60 (-8k), as Chromium said (power-efficient = hardware): h264-8 hardware, hevc-8 hardware, hevc-10 not said, vp9-8 software, vp9-10 software, av1-8 software, av1-10 software, h264-8-8k software, hevc-8-8k hardware, hevc-10-8k not said, vp9-8-8k software, vp9-10-8k software, av1-8-8k software, av1-10-8k hardware',
    );
  });
});
