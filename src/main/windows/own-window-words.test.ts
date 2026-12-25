import { expect, it } from 'vitest';
import type { WatchdogEventKind } from '../app/selftest/watchdog';
import { OwnWindowWords } from './own-window-words';

/** What the operator is told of one window's page, each event `s` seconds from the start. */
function told(window: string, events: readonly (readonly [s: number, kind: WatchdogEventKind])[]): string[] {
  const words = new OwnWindowWords();
  const page = {};
  return events.flatMap(([s, kind]) => {
    const text = words.of({ window, kind, at: s * 1000 }, page);
    return text === null ? [] : [`${String(s)} s: ${text}`];
  });
}
const MESSAGES =
  'The Messages window stopped by itself. Drashti opens it again; if it stays empty, open it again yourself. Anything typed in it and not saved is gone.';
const ZOOM =
  'The window for Zoom keeps stopping by itself. Drashti tries it again in a few minutes, or open it again to go on.';
/** Six deaths in a row, given up on, and tried again after 2 minutes, then after 10: it dies again each time. */
const keepsDying = [0, 122, 730].flatMap((s) => [
  ...(s === 0 ? [] : [[s, 'retried'] as const]),
  ...[1, 2, 4, 9, 14, 20].map((after) => [s + after, 'crashed'] as const),
  [s + 20, 'gave-up'] as const,
]);

it('a window that words are typed in: said once as it dies, not again until it has run well for a minute', () => {
  expect(told('Messages window', keepsDying)).toEqual([`1 s: ${MESSAGES}`]);
  expect(told('Messages window', [...keepsDying, [1350, 'retried'], [1411, 'crashed']])).toEqual([
    `1 s: ${MESSAGES}`,
    `1411 s: ${MESSAGES}`,
  ]);
});

it('a window that nothing is typed in: said once, as it is given up on', () => {
  expect(told('window for Zoom', keepsDying)).toEqual([`20 s: ${ZOOM}`]);
  expect(told('window for Zoom', [[1, 'crashed']])).toEqual([]);
});

it('one window’s trouble never hides another’s; nothing is said of a screen, or of what goes well', () => {
  const words = new OwnWindowWords();
  const at = 1000;
  expect(words.of({ window: 'Messages window', kind: 'crashed', at }, {})).toBe(MESSAGES);
  expect(words.of({ window: 'Messages window', kind: 'crashed', at }, {}), 'opened anew').toBe(MESSAGES);
  expect(told('output "Placeholder hall"', keepsDying)).toEqual([]);
  expect(told('Messages window', [[1, 'reloaded']])).toEqual([]);
});
