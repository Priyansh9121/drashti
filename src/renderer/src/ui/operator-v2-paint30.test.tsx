import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { workBarInsets30, workPercent30 } from './work-morph30';
import { LiquidHeart30 } from './LiquidHeart30';
import { RollNumber30, numberRollFrames30 } from './RollNumber30';

it('uses the authored eight-pixel bar proportion without resizing the target, and never invents unknown percent', () => {
  expect(workBarInsets30(40)).toEqual({ top: 30, bottom: 2, bar: 8 });
  expect(workBarInsets30(32)).toEqual({ top: 24, bottom: 1.6, bar: 6.4 });
  expect(workPercent30('busy', undefined)).toBeNull();
  expect(workPercent30('busy', 0)).toBe('0%');
  expect(workPercent30('busy', 0.427)).toBe('43%');
  expect(workPercent30('done', undefined)).toBe('100%');
  expect(workPercent30('idle', 0)).toBeNull();
});
it('renders the same authored heart with unique clipped water and persistent checked state even without motion', () => {
  for (const checked of [false, true]) {
    const html = renderToStaticMarkup(createElement(LiquidHeart30, { checked, size: 18 }));
    expect(html).toContain('data-liquid-heart30=""');
    expect(html).toContain(`data-filled="${String(checked)}"`);
    expect(html).toContain('data-heart-wave30=""');
    expect(html).toContain('clipPath');
    expect(html).not.toContain('star');
    expect(html).not.toContain('animation:');
  }
});
it('rolls only a real changed number, reverses its direction, and leaves SSR/Off with one accessible value', () => {
  // alpha.31, the owner's twenty (2): each figure pops, from 60 % off its place and .7 of its size. The whole number slid
  // 70 % before, which this test pinned.
  expect(numberRollFrames30(3, 4, true)?.[0]?.['transform']).toBe('translateY(100%) scale(.5)');
  expect(numberRollFrames30(4, 3, true)?.[0]?.['transform']).toBe('translateY(-100%) scale(.5)');
  expect(numberRollFrames30(3, 3, true)).toBeNull();
  expect(numberRollFrames30(3, 4, false)).toBeNull();
  const html = renderToStaticMarkup(createElement(RollNumber30, { value: 42 }));
  expect(html).toContain('data-roll-number30=""');
  expect(html).toContain('42');
  expect(html).not.toContain('data-roll-old30');
});
