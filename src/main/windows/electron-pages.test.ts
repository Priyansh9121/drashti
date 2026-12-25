import { describe, expect, it, vi } from 'vitest';
import { askInOwnPage } from '../convert/plan/hevc-page';

const { calls } = vi.hoisted(() => ({
  calls: [] as string[],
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
          return Promise.resolve(true);
        },
      },
    };
  }),
}));
vi.mock('../convert/plan/plays-hevc', () => ({
  askHevcQuestions: () => {
    calls.push('codec questions');
    return { answer: Promise.resolve(true), kinds: Promise.resolve(null) };
  },
}));

// The test meeting window (Show a Window…'s stand-in, a data: page of its own) went with that feature after alpha.25.
describe('the non-renderer-folder app document', () => {
  it('installs the HEVC probe CSP before asking codec questions, keeping its about:blank identity', async () => {
    calls.length = 0;
    const probe = askInOwnPage('placeholder codec question');
    expect(await probe.answer).toBe(true);
    expect(calls[0]).toBe('about:blank');
    expect(calls[1]).toContain('Content-Security-Policy');
    expect(calls[1]).toContain("default-src 'none'");
    expect(calls[2]).toBe('codec questions');
  });
});
