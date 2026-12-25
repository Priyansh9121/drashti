import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ICON_AWAY30, ICON_THERE30 } from '../buttons/ConsoleButtonPaint';
import { workPercent30 } from '../movement/work-morph';
import { LiquidHeart30 } from '../drawing/LiquidHeart';
import { RollNumber30, numberRollFrames30 } from '../numbers/RollNumber';

it('never invents an unknown percent', () => {
  expect(workPercent30('busy', undefined)).toBeNull();
  expect(workPercent30('busy', 0)).toBe('0%');
  expect(workPercent30('busy', 0.427)).toBe('43%');
  expect(workPercent30('done', undefined)).toBe('100%');
  expect(workPercent30('idle', 0)).toBeNull();
});
it('an icon that takes another’s place comes from small and soft to itself, and the one before goes the same way back', () => {
  expect(ICON_AWAY30).toEqual({ opacity: '0', transform: 'scale(0.25)', filter: 'blur(4px)' });
  expect(ICON_THERE30).toEqual({ opacity: '1', transform: 'scale(1)', filter: 'blur(0px)' });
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
