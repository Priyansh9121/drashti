import { createElement } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../shared/timer-look';
import { AudienceTimerView } from './AudienceTimer';
import { holdClock } from './clock';
import { fontFamilyFor } from './fonts';

/*
 * The plain letters an animated timer has where its code is late or does not come (alpha.31). A page that waits for that
 * code waits for the timer's own font too, and one of the studio's is not seen while it loads (font-display: block, for
 * up to three seconds): the letters are in Drashti's own font, which every page has before it draws.
 */

vi.mock('./timer-shows/TimerShowStage', () => {
  throw new Error('Its code does not come');
});

const T0 = 1_800_000_000_000;
afterEach(() => {
  holdClock(null);
});

it('an animated timer whose code does not come has its time in the font every page has, whatever its own is', async () => {
  holdClock(T0 + 1000);
  const { prelude } = await prerenderToNodeStream(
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
          look: { ...DEFAULT_TIMER_LOOK, digits: 'lotus', font: 'Mukta', label: '' },
        },
      ],
      canvas: { width: 1920, height: 1080 },
    }),
  );
  let html = '';
  for await (const part of prelude) html += String(part);
  const plain = /<span style="([^"]*)">0:59<\/span>/u.exec(html)?.[1]?.replaceAll('&#x27;', "'");
  expect(plain).toContain(`font-family:${fontFamilyFor(null, null)}`);
});
