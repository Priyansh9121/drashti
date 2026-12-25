import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudioCloseReason, StudioClosing, StudioOpen } from '../../../shared/lower-thirds/lower-thirds';
import { STUDIO_CLOSED_PRACTICE, STUDIO_KEPT_PRACTICE } from '../../../shared/lower-thirds/lower-third-words';
import { useNotice } from '../operator/actions';
import { startPractice, usePractice } from '../practice/practice-store';
import { closeStudioAsPracticeBegins, openStudio } from './lower-thirds-store';

/*
 * The Lower Thirds studio in the practice show (rc4 review 9, finding 1): the bar's Lower Thirds (alpha.27, item 12)
 * and the Tools menu open the studio, whose Show and Hide put a lower third on the hall's real screens (main's
 * lowerThirds.show and hide send the engine's own commands). The studio is a window of its own and never hears of the
 * practice show, which lives in the operator window alone; so while practising, the operator window does not open it,
 * and one line says why.
 */

const PRACTICE_LINE = 'Practice is on: Lower Thirds work the hall’s screens. Stop practising first.';

const asked: StudioOpen[] = [];
const closes: StudioCloseReason[] = [];
let closing: StudioClosing = 'closed';
const g = globalThis as { window?: unknown };
let before: unknown;

const settle = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

beforeEach(() => {
  asked.length = 0;
  closes.length = 0;
  closing = 'closed';
  before = g.window;
  g.window = {
    drashti: {
      lowerThirds: {
        studio: (open: StudioOpen) => {
          asked.push(open);
          return Promise.resolve({ ok: true });
        },
        closeStudio: (why: StudioCloseReason) => {
          closes.push(why);
          return Promise.resolve(closing);
        },
      },
    },
  };
  usePractice.setState({ on: false });
  useNotice.setState({ text: null });
});

afterEach(() => {
  g.window = before;
  usePractice.setState({ on: false });
  useNotice.setState({ text: null });
});

describe('the Lower Thirds studio and the practice show', () => {
  it('opens the studio out of practice', async () => {
    await openStudio(null);
    expect(asked).toEqual([null]);
    expect(useNotice.getState().text).toBeNull();
  });

  it('in the practice show opens nothing that reaches the hall, and says why', async () => {
    usePractice.setState({ on: true });
    await openStudio(null);
    await openStudio({ make: true });
    expect(asked).toEqual([]);
    expect(useNotice.getState().text).toBe(PRACTICE_LINE);
  });

  it('a studio open before the practice show began is closed as it begins: its Show and Hide work the hall', async () => {
    const stop = closeStudioAsPracticeBegins();
    startPractice();
    expect(usePractice.getState().on).toBe(true);
    // Already on: asked once.
    startPractice();
    await settle();
    stop();
    expect(closes).toEqual(['practice']);
    // Review 10: one line says why it closed.
    expect(useNotice.getState().text).toBe(STUDIO_CLOSED_PRACTICE);
    expect(usePractice.getState().on).toBe(true);
  });

  it('kept open (its changes not saved, and Stop practising chosen in the studio): practice stops, and says why', async () => {
    closing = 'kept';
    const stop = closeStudioAsPracticeBegins();
    startPractice();
    await settle();
    stop();
    expect(usePractice.getState().on).toBe(false);
    expect(useNotice.getState().text).toBe(STUDIO_KEPT_PRACTICE);
  });

  it('no studio open: practice begins with no word about it', async () => {
    closing = 'none';
    const stop = closeStudioAsPracticeBegins();
    startPractice();
    await settle();
    stop();
    expect(usePractice.getState().on).toBe(true);
    expect(useNotice.getState().text).toBeNull();
  });
});
