import { expect, type Page, test } from '@playwright/test';

/*
 * Whether a part of the window stays where it is, looked at in every frame it draws: a look before and a look after see
 * nothing of what went out and came back between them. A part is a CSS selector, and one that finds nothing, or that is
 * not drawn, fails the test by its name: a renamed button must never pass as one that stood still.
 */

interface Still {
  at: Record<string, string>;
  /** Each part that was anywhere else, and every place it was seen in. */
  moved: Record<string, string[]>;
  frames: number;
  /** How many frames, up to now, every part has been where it was in the one before. */
  equal: number;
  stop: () => void;
}
type StillWindow = typeof globalThis & { stillInEveryFrame?: Still };

async function startWatch(page: Page, parts: readonly string[]): Promise<void> {
  await page.evaluate((parts) => {
    const w = globalThis as StillWindow;
    w.stillInEveryFrame?.stop();
    const read = (part: string): string | null => {
      const box = document.querySelector(part)?.getBoundingClientRect();
      if (!box || (box.width === 0 && box.height === 0)) return null;
      return `${String(box.x)},${String(box.y)} ${String(box.width)}×${String(box.height)}`;
    };
    const at: Record<string, string> = {};
    for (const part of parts) {
      const box = read(part);
      if (box === null) throw new Error(`Not in the window: ${part}`);
      at[part] = box;
    }
    let last = { ...at };
    let frame = 0;
    const still: Still = {
      at,
      moved: {},
      frames: 0,
      equal: 0,
      stop: () => {
        cancelAnimationFrame(frame);
        delete w.stillInEveryFrame;
      },
    };
    const look = () => {
      still.frames++;
      still.equal++;
      const now: Record<string, string> = {};
      for (const part of parts) {
        const box = read(part) ?? 'gone';
        now[part] = box;
        if (box !== last[part]) still.equal = 0;
        if (box !== at[part] && !still.moved[part]?.includes(box)) (still.moved[part] ??= []).push(box);
      }
      last = now;
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    w.stillInEveryFrame = still;
  }, parts);
}

/** Drawn frames go by, each looked at by the watch that is running. */
const framesPass = (page: Page, frames: number, what: 'frames' | 'equal'): Promise<void> =>
  page.evaluate(
    async ({ frames, what }) => {
      const watch = (globalThis as StillWindow).stillInEveryFrame;
      if (!watch) throw new Error('nothing is watched');
      const from = what === 'frames' ? watch.frames : 0;
      while (watch[what] - from < frames) await new Promise((drawn) => requestAnimationFrame(drawn));
    },
    { frames, what },
  );

/** Waits until every part has stood in one place for this many frames in a row, however long they take to get there. */
export async function standsStill(
  page: Page,
  parts: readonly string[],
  why: string,
  frames = 12,
): Promise<void> {
  await test.step(`at rest: ${why}`, async () => {
    await startWatch(page, parts);
    await framesPass(page, frames, 'equal');
    await page.evaluate(() => {
      (globalThis as StillWindow).stillInEveryFrame?.stop();
    });
  });
}

/**
 * No part moves while `act` is done, nor in the frames after it, in any frame at all. It begins with every part at rest;
 * `act` ends once what it did is there to be seen.
 */
export async function neverMoves(
  page: Page,
  parts: readonly string[],
  why: string,
  act: () => Promise<void>,
  frames = 20,
): Promise<void> {
  await standsStill(page, parts, `before ${why}`);
  await test.step(`never moves: ${why}`, async () => {
    await startWatch(page, parts);
    await act();
    await framesPass(page, frames, 'frames');
    const seen = await page.evaluate(() => {
      const watch = (globalThis as StillWindow).stillInEveryFrame;
      if (!watch) throw new Error('nothing is watched');
      watch.stop();
      return { frames: watch.frames, moved: watch.moved, at: watch.at };
    });
    expect(seen.frames, `${why}: frames were looked at`).toBeGreaterThanOrEqual(frames);
    expect(seen.moved, `${why}: moved from ${JSON.stringify(seen.at)}`).toEqual({});
  });
}

/**
 * The next movement of this part, or of anything in it, stands still from its first frame, held by the page itself: it is
 * over in 240 ms or so, and on a busy computer the press alone takes longer than that to come back to the test. Asked for
 * before the press; whoever looks at the movement then sets its moment.
 */
export const holdNext = (page: Page, part: string): Promise<void> =>
  page.evaluate((part) => {
    const look = () => {
      const moving = [...document.querySelectorAll(part)].flatMap((node) =>
        node.getAnimations({ subtree: true }),
      );
      if (moving.length === 0) requestAnimationFrame(look);
      else for (const animation of moving) animation.pause();
    };
    requestAnimationFrame(look);
  }, part);
