import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it } from 'vitest';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds';
import { type AudienceTimerLook, DEFAULT_TIMER_LOOK } from '../../../shared/timer-look';
import { AudienceTimerView } from './AudienceTimer';
import { holdClock } from './clock';
import { LowerThirdView } from './LowerThirdDrawing';

/*
 * One long word, a web address, and many words (alpha.31): over a timer it ran off the screen and pushed the time out of
 * the middle, a message of 120 letters at zero ran over an animation's top, and a long line of a lower third that comes
 * in by line, word or letter ran out of its band. (Measured in the window: tests/e2e/a31-hard-everyone-long.strict.ts.)
 */

const CANVAS = { width: 1920, height: 1080 };
const T0 = 1_800_000_000_000;
const ADDRESS = `example.org/${'placeholder'.repeat(6)}`;

const timer = (look: Partial<AudienceTimerLook>, at: number, canvas = CANVAS): string => {
  holdClock(at);
  return renderToStaticMarkup(
    createElement(AudienceTimerView, {
      layer: { timerId: 't1', shownAt: T0 - 10_000 },
      off: null,
      timers: [
        {
          id: 't1',
          name: 'Placeholder timer',
          kind: 'countdown',
          durationMs: 60_000,
          targetTime: null,
          allowsOverrun: false,
          startedAt: T0,
          elapsedMs: 0,
          look: { ...DEFAULT_TIMER_LOOK, ...look },
        },
      ],
      canvas,
    }),
  );
};
afterEach(() => {
  holdClock(null);
});
const styleOf = (html: string, id: string): string => {
  // One of the two has it; the other is not there.
  const found: readonly (string | undefined)[] =
    new RegExp(`data-testid="${id}"[^>]*style="([^"]*)"|style="([^"]*)"[^>]*data-testid="${id}"`, 'u').exec(
      html,
    ) ?? [];
  return found.slice(1).find((s) => s !== undefined) ?? '';
};
const size = (style: string) => Number(/font-size:(\d+)px/u.exec(style)?.[1]);

it('the words over a timer go on to the next line inside a long word, in letters and over an animation', () => {
  for (const digits of ['letters', 'rocket'] as const)
    expect(styleOf(timer({ digits, label: ADDRESS }, T0 + 1000), 'audience-timer-label'), digits).toContain(
      'overflow-wrap:anywhere',
    );
});

it('a message at zero over an animation is smaller only where its words are more than fit', () => {
  const at = (words: string, label = words.slice(0, 80), digits: 'rocket' | 'mandir' = 'rocket') =>
    size(
      styleOf(
        timer({ digits, label, atZero: 'message', zeroText: words }, T0 + 90_000),
        'audience-timer-message',
      ),
    );
  expect(at('P'.repeat(92))).toBe(73);
  expect(at('P'.repeat(120))).toBe(66);
  // Alone, it has the whole picture; over the mandir, the sky.
  expect(at('P'.repeat(92), '')).toBe(140);
  expect(at('P'.repeat(120), '')).toBe(123);
  expect(at('P'.repeat(92), '', 'mandir')).toBe(108);
  // A short one keeps its size, under a label and over the mandir too.
  for (const digits of ['rocket', 'mandir'] as const)
    for (const label of ['', 'Placeholder begins in'])
      expect(at('Placeholder message', label, digits)).toBe(140);
});

it('a message at zero under a long label can be read on a screen that stands on end too', () => {
  for (const canvas of [
    { width: 1080, height: 1920 },
    { width: 810, height: 1080 },
  ])
    for (const label of ['P'.repeat(80), 'Placeholder words '.repeat(4).trim()]) {
      const html = timer(
        { digits: 'rocket', label, atZero: 'message', zeroText: 'Placeholder message' },
        T0 + 90_000,
        canvas,
      );
      expect(
        size(styleOf(html, 'audience-timer-message')),
        `${label} ${String(canvas.height)}`,
      ).toBeGreaterThan(canvas.height * 0.035);
    }
});

it('a long line of a lower third goes on under itself, however it comes in', () => {
  for (const animation of ['fade-steady', 'line-rise-band-fade-quick', 'word-fade-band-fade-quick']) {
    const html = renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: {
          id: 'a',
          lines: [ADDRESS, 'Placeholder', ''],
          look: DEFAULT_LOWER_THIRD_LOOK,
          where: 'both',
          animation,
          shownAt: T0,
        },
        off: null,
        canvas: CANVAS,
        place: 'hall',
        frozenAt: T0 + 5000,
        movement: 'bold',
        reduced: false,
      }),
    );
    expect(html, animation).toMatch(/data-lt-line=""[^>]*overflow-wrap:anywhere/u);
    expect(html, animation).not.toContain('white-space:pre;');
    // By line, a space at the end of a line takes no room: else a word that fits goes on to the next line.
    if (animation.startsWith('line')) expect(html, animation).toContain('white-space:pre-wrap');
  }
});
