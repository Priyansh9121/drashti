import { describe, expect, it, vi } from 'vitest';
import { DECODE_HARDWARE_SCRIPT, decodeHardware } from './decode-hardware';
import { askInOwnPage } from './hevc-page';

/*
 * N34 (alpha.27): the HEVC question's own hidden page asks which codecs this computer decodes in hardware, once its
 * HEVC questions are said, by executeJavaScript of the one fixed question (decode-hardware.ts), and the run keeps the
 * answer. A page that cannot say leaves it not known (today's rule). Electron is stood in for, as in
 * windows/electron-pages.test.ts: no app runs.
 */

const { calls, page } = vi.hoisted(() => ({
  calls: [] as string[],
  page: { says: null as unknown, fails: false },
}));
vi.mock('electron', () => ({
  WebContentsView: vi.fn(function View() {
    return {
      webContents: {
        once: vi.fn(),
        isDestroyed: () => false,
        close: vi.fn(),
        loadURL: (url: string) => {
          calls.push(url);
          return Promise.resolve();
        },
        executeJavaScript: (script: string) => {
          calls.push(script);
          if (script.startsWith('Promise.all('))
            return page.fails ? Promise.reject(new Error('gone')) : Promise.resolve(page.says);
          return Promise.resolve(true);
        },
      },
    };
  }),
}));
vi.mock('./plays-hevc', () => ({
  askHevcQuestions: () => {
    calls.push('codec questions');
    return { answer: Promise.resolve(true), kinds: Promise.resolve(null) };
  },
}));

const ask = async () => {
  calls.length = 0;
  const probe = askInOwnPage('placeholder codec question');
  await probe.answer;
  await vi.waitFor(() => {
    expect(calls).toHaveLength(4);
  });
  // Its answer is told before the page goes.
  await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('the HEVC page asks the decode question', () => {
  it('after its CSP and its HEVC questions, as the one fixed code; a page that fails leaves it not known', async () => {
    page.fails = true;
    await ask();
    expect(calls[0]).toBe('about:blank');
    expect(calls[1]).toContain('Content-Security-Policy');
    expect(calls[2]).toBe('codec questions');
    expect(calls[3]).toBe(DECODE_HARDWARE_SCRIPT);
    expect(decodeHardware.now).toBeNull();
  });
  it('keeps what Chromium said for the run', async () => {
    page.fails = false;
    page.says = [true, true, null, false, false, false, false];
    await ask();
    expect(calls[3]).toBe(DECODE_HARDWARE_SCRIPT);
    await vi.waitFor(() => {
      expect(decodeHardware.now).toEqual({
        'h264-8': true,
        'hevc-8': true,
        'vp9-8': false,
        'vp9-10': false,
        'av1-8': false,
        'av1-10': false,
      });
    });
  });
});
