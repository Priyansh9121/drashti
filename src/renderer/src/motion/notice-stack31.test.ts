import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  comeInOrder31,
  fanFrames31,
  moreWords31,
  noticeStack31,
  STACK31,
  stands31,
  stepFrames31,
} from './notice-stack31';

const css = readFileSync(join(__dirname, 'notice-stack31.css'), 'utf8');

/** The deciding parts of the notices' stack. The app itself is driven in tests/e2e/a31-stack.spec.ts. */
describe('which notice stands in front', () => {
  it('is the newest: what came together is drawn newest first, and goes in oldest first', () => {
    expect(comeInOrder31(['c', 'b', 'a'], () => false)).toEqual(['a', 'b', 'c']);
  });

  it('is one that waits for the operator, of several that came together', () => {
    expect(comeInOrder31(['told 2', 'try again', 'told 1'], (one) => one === 'try again')).toEqual([
      'told 1',
      'told 2',
      'try again',
    ]);
    expect(comeInOrder31(['again 2', 'told', 'again 1'], (one) => one !== 'told')).toEqual([
      'told',
      'again 1',
      'again 2',
    ]);
  });

  it('shows the edges of two behind it, and leaves none out of the page', () => {
    expect([0, 1, 2, 3, 9].map(stands31)).toEqual(['front', 'behind', 'behind', 'under', 'under']);
    // Hidden from the eye alone: no `display: none` or `visibility` on a notice, which would take its words and its
    // buttons from a screen reader and the keyboard.
    const folded = css.slice(css.indexOf("[data-stack31='folded'] {"), css.indexOf('/* "2 more"'));
    expect(folded).toContain("[data-stand31='under']");
    expect(folded).not.toMatch(/display:\s*none|visibility/u);
  });

  it('says in plain words how many wait', () => {
    expect(moreWords31(1)).toBe('1 more');
    expect(moreWords31(2)).toBe('2 more');
    expect(moreWords31(1204)).toBe('1,204 more');
  });
});

describe('how the cards travel', () => {
  const at = (frame: Keyframe | undefined) => {
    const [, y, size] =
      /translateY\((-?[\d.]+)px\) scale\(([\d.]+)\)/u.exec(String(frame?.['transform'])) ?? [];
    return { y: Number(y), size: Number(size) };
  };

  it('ends each where it belongs, with nothing of the movement left', () => {
    for (const [from, to] of [
      [0, 1],
      [1, 2],
      [1, 0],
      [3, 2],
    ] as const)
      expect(stepFrames31(from, to, 384).at(-1)?.['transform']).toBe('none');
    expect(fanFrames31(1, { top: 100, width: 384, height: 40 }, 144, '6px').at(-1)).toMatchObject({
      transform: 'none',
      clipPath: 'inset(0 0 0 0 round 6px)',
    });
  });

  it('steps one edge up and a little narrower as a newer one comes, and back down as that one goes', () => {
    const back = at(stepFrames31(0, 1, 400)[0]);
    expect(back.y).toBe(STACK31.show);
    expect(back.size).toBeCloseTo(400 / 380, 3);
    const forth = at(stepFrames31(1, 0, 400)[0]);
    expect(forth.y).toBe(-STACK31.show);
    expect(forth.size).toBeCloseTo(380 / 400, 3);
  });

  it('brings one that was not drawn into sight as the third', () => {
    expect(stepFrames31(5, 2, 400)[0]).toMatchObject({ opacity: 0 });
    expect(at(stepFrames31(5, 2, 400)[0]).y).toBe(-STACK31.show);
    expect(stepFrames31(1, 0, 400)[0]).not.toHaveProperty('opacity');
  });

  it('fans out of the edge that was seen: its place over the front card, its width and its height', () => {
    const front = 300;
    const card = { top: 200, width: 384, height: 40 };
    for (const depth of [1, 2]) {
      const frame = fanFrames31(depth, card, front, '6px')[0];
      const { y, size } = at(frame);
      expect(card.top + y).toBe(front - STACK31.show * depth);
      expect(size).toBeCloseTo((384 - 2 * STACK31.inset * depth) / 384, 3);
      const under = Number(/inset\(0 0 ([\d.]+)px 0/u.exec(String(frame?.['clipPath']))?.[1]);
      expect((card.height - under) * size).toBeCloseTo(STACK31.strip, 0);
    }
    // One that showed no edge comes out from behind the last that did.
    expect(at(fanFrames31(5, card, front, '6px')[0]).y).toBe(front - STACK31.show * 2 - card.top);
    expect(fanFrames31(5, card, front, '6px')[0]).toMatchObject({ opacity: 0 });
  });

  it('uses the sizes the page lays them out with', () => {
    expect(css).toContain(`height: ${String(STACK31.strip)}px;`);
    expect(css).toContain(`-${String(STACK31.strip - STACK31.show)}px 0;`);
    expect(css).toContain(`calc(${String(STACK31.inset)}px * var(--behind31))`);
    expect(css).toContain(`${String(2 * STACK31.inset)}px * var(--behind31)`);
    expect(css).toContain(`${String(STACK31.show)}px * min(var(--front31) - 1, ${String(STACK31.deep)})`);
  });
});

describe('the stack of an area that is not in a page yet', () => {
  it('has nobody waiting, and a press on nothing does nothing', () => {
    const stack = noticeStack31();
    expect(stack.waiting()).toBe(0);
    expect(stack.install(null)).toBeUndefined();
    expect(() => {
      stack.openAll();
    }).not.toThrow();
  });
});
