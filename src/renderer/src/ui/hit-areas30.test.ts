import { expect, it } from 'vitest';
import { hitPadding30 } from './hit-areas30.test-helper';
import { tooltipWarm30 } from './tooltip-warm30';
it('gives a20px target32px without changing its visible box', () => {
  const box = { left: 20, top: 20, right: 40, bottom: 40 };
  expect(hitPadding30(box, [box])).toEqual({ left: 6, right: 6, top: 6, bottom: 6 });
});
it('shares a narrow gap exactly; neither horizontal nor vertical neighbours overlap', () => {
  const a = { left: 20, top: 20, right: 44, bottom: 44 },
    b = { left: 48, top: 20, right: 72, bottom: 44 },
    c = { left: 20, top: 48, right: 44, bottom: 72 };
  const boxes = [a, b, c];
  expect(hitPadding30(a, boxes)).toEqual({ left: 4, right: 2, top: 4, bottom: 2 });
  expect(hitPadding30(b, boxes).left).toBe(2);
  expect(hitPadding30(c, boxes).top).toBe(2);
});
it('keeps the first tooltip cold and the next warm for exactly300ms', () => {
  expect(tooltipWarm30(null, 1000)).toBe(false);
  expect(tooltipWarm30(1000, 1300)).toBe(true);
  expect(tooltipWarm30(1000, 1301)).toBe(false);
  expect(tooltipWarm30(1000, 999)).toBe(false);
});

it('does not let diagonal extensions overlap at a corner', () => {
  const a = { left: 20, top: 20, right: 44, bottom: 44 },
    b = { left: 46, top: 46, right: 70, bottom: 70 };
  const x = hitPadding30(a, [a, b]),
    y = hitPadding30(b, [a, b]);
  expect(a.right + x.right).toBeLessThanOrEqual(b.left - y.left);
});
