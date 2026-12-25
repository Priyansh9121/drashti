import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startPractice, stopPractice } from '../../practice/practice-store';
import { closeToolWindowsAsPracticeBegins } from './tool-windows';

/*
 * The Messages and Timers windows (popped out of the tool dock) work the hall's real screens and never hear of the
 * practice show: as it begins, the operator window has them closed (review 10). Asked once as it begins, not again
 * while it runs; only that is asked of the main process, the practice itself stays in the operator window.
 */

let closes = 0;
const g = globalThis as { window?: unknown };
let before: unknown;

beforeEach(() => {
  closes = 0;
  before = g.window;
  g.window = {
    drashti: {
      tools: {
        close: () => {
          closes += 1;
          return Promise.resolve(null);
        },
      },
      lowerThirds: { closeStudio: () => Promise.resolve(null) },
    },
  };
  stopPractice();
});

afterEach(() => {
  stopPractice();
  g.window = before;
});

describe('the Messages and Timers windows and the practice show', () => {
  it('are closed as the practice show begins, once', () => {
    const stop = closeToolWindowsAsPracticeBegins();
    startPractice();
    startPractice();
    stop();
    expect(closes).toBe(1);
  });

  it('are left alone as it ends, and with no practice show', () => {
    const stop = closeToolWindowsAsPracticeBegins();
    startPractice();
    stopPractice();
    stop();
    expect(closes).toBe(1);
  });
});
