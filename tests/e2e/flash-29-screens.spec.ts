import { expect, test } from '@playwright/test';
import {
  chosen,
  failuresOf,
  flashLowerThirds,
  flashTransitions,
  keep,
  type Results,
  type ScreenSetup,
} from './flash-29';
import { lowerThirdsOfEachKind, transitionsOfEachKind } from './flash-29-picks';

/*
 * The flash check (flash-29.ts: at most 3 swings of light a second, over the frame and each quarter, and of
 * saturated red) on the other screens alpha.29 draws on, each recorded with the stream: the hall's screen at 720p and
 * at 4K (its window as ever, scaled to fit); the operator window at 1024 and 1280 wide, its LIVE picture alone; a
 * phone's live picture (a paired remote); a key and fill pair. On each, a transition of each kind (from dark to
 * bright, with words, Calm and Bold) and a lower third of each kind and tier (Bold, with a logo). Every transition
 * and lower third is checked on the hall and the stream by the flash-29 suites themselves.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const SETUPS: readonly { name: string; setup: ScreenSetup }[] = [
  {
    name: 'the hall at 720p, the operator window 1024 wide',
    setup: { canvas: { width: 1280, height: 720 }, operator: { width: 1024, height: 645 } },
  },
  {
    name: 'the hall at 4K, the operator window 1280 wide, a phone',
    setup: { canvas: { width: 3840, height: 2160 }, operator: { width: 1280, height: 720 }, phone: true },
  },
  { name: 'a key and fill pair', setup: { keyFill: true } },
];

for (const { name, setup } of SETUPS)
  test(`flash safety, alpha.29, ${name}: a transition of each kind (Calm and Bold) and a lower third of each kind and tier (Bold), at most 3 swings a second on each screen`, async () => {
    const kinds = chosen(transitionsOfEachKind(), (k) => k);
    const items = chosen(lowerThirdsOfEachKind(), (i) => i.id);
    test.setTimeout(240_000 + kinds.length * 10_000 + items.length * 15_000);
    const transitions: Results = {};
    const lowerThirds: Results = {};
    try {
      // Each Take once every screen has drawn the slide before in its own frames (O69, as flash-29-gpu-end's O7): a
      // renderer stalled at the start (GA29k's Windows Black, a key and fill pair) sent none on the fill, the key and
      // the stream, so the first transition had nothing to judge. A screen that never draws still fails, by name.
      await flashTransitions(kinds, transitions, { pairs: ['dark to bright'], setup, drawnBefore: true });
      await flashLowerThirds(items, lowerThirds, { setup });
    } finally {
      keep(name, kinds.length + items.length, { ...transitions, ...lowerThirds });
    }
    expect(Object.keys(transitions), 'transitions recorded').toHaveLength(kinds.length * 2);
    expect(Object.keys(lowerThirds), 'lower thirds recorded').toHaveLength(items.length);
    expect(failuresOf({ ...transitions, ...lowerThirds })).toEqual([]);
  });
