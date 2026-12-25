import { afterEach, describe, expect, it } from 'vitest';
import { timerFadesAt } from '../../../shared/messages-and-timers/audience-timer';
import { PageTime } from '../../../shared/engine/moments';
import { type EngineState, initialEngineState } from '../../../shared/engine/state';
import { resumeOffered } from '../../../shared/playlists/play-history';
import { DEFAULT_TIMER_LOOK } from '../../../shared/messages-and-timers/timer-look';
import { setWallAhead } from '../../../shared/messages-and-timers/wall-clock';

/*
 * A background that goes up after the computer's clock was set (alpha.31): on a page its `startedAt` is Main's own
 * moment, by which it is known, and the show's time there is another. What asks how long it has been up must not take
 * the one for the other.
 */

const NOW = Date.UTC(2026, 11, 24, 10, 0);
const HOUR = 3_600_000;

/** The page's copy of the show, and its time now, `after` ms after a file went up, the clock set by `set` before. */
function page(set: number, state: (main: number) => EngineState): EngineState {
  setWallAhead(set);
  return new PageTime().of(state(NOW + set), set);
}
const background = (startedAt: number): EngineState['layers']['background'] => ({
  kind: 'media',
  media: 'video',
  mediaId: 'katha',
  fit: 'fill',
  loop: false,
  startedAt,
});

describe('a file that goes up after the clock was set', () => {
  afterEach(() => {
    setWallAhead(0);
  });

  it.each([0, HOUR, -HOUR, 1500])(
    'by %d ms: Resume is offered for its first 30 seconds, and then no more',
    (set) => {
      const initial = initialEngineState();
      const bg = page(set, (now) => ({
        ...initial,
        layers: { ...initial.layers, background: background(now) },
      })).layers.background;
      if (bg?.kind !== 'media') throw new Error('No background');
      const offered = (after: number, atMs = 600_000) => resumeOffered(bg, 3_600_000, NOW + after, { atMs });
      expect(offered(20), 'as it goes up').toBe(true);
      expect(offered(29_000), 'after 29 s').toBe(true);
      expect(offered(31_000), 'after 31 s').toBe(false);
      expect(offered(10_000, 11_000), 'nearly played there').toBe(false);
    },
  );

  it.each([0, HOUR, -HOUR, 1500])(
    'by %d ms: a timer’s end at zero gives way to a background that goes up in it, and not to one up before',
    (set) => {
      const zero = NOW;
      const fades = (up: number) => {
        const initial = initialEngineState();
        const state = page(set, (now) => ({
          ...initial,
          layers: { ...initial.layers, background: background(now + up) },
          timers: [
            {
              id: 't1',
              name: 'Placeholder',
              kind: 'countdown',
              durationMs: 60_000,
              targetTime: null,
              allowsOverrun: false,
              startedAt: now - 60_000,
              elapsedMs: 0,
              look: { ...DEFAULT_TIMER_LOOK, atZero: 'gone', digits: 'rocket' },
            },
          ],
        }));
        return timerFadesAt(state, { layer: { timerId: 't1', shownAt: zero - 9000 }, at: zero }) - zero;
      };
      expect(fades(-5000), 'one up before').toBe(2800);
      expect(fades(700), 'one that goes up 0.7 s into the end').toBe(700);
    },
  );
});
