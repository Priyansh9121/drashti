import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../../../shared/words/contrast';
import {
  ANSWERS31,
  dissolvePieces31,
  dissolvePlan31,
  sameButForNumbers31,
  shakeFrames31,
  tickPlan31,
  wordsIn31,
  wordsOut31,
} from './answers';
import { pillAt31 } from '../notices/notice';
import { endedWell31, workColours31, workingWords31 } from './work-light';

describe('words that change', () => {
  it('lift out as the new rise in, by the same 8 px and 2 px of blur, and end as they stand', () => {
    expect(wordsIn31()).toEqual([
      { opacity: 0, translate: '0 8px', filter: 'blur(2px)' },
      { opacity: 1, translate: '0 0', filter: 'blur(0px)' },
    ]);
    expect(wordsOut31().at(-1)).toEqual({ opacity: 0, translate: '0 -8px', filter: 'blur(2px)' });
  });
  it('a count that runs is not a change of words', () => {
    expect(sameButForNumbers31('Make 3 slides', 'Make 12 slides')).toBe(true);
    expect(sameButForNumbers31('0:59', '1:00')).toBe(true);
    expect(sameButForNumbers31('Copy', 'Copied')).toBe(false);
    expect(sameButForNumbers31('Start', 'Stop')).toBe(false);
  });
});

describe('words that say work is running', () => {
  it.each([
    'Importing…',
    'Checking…',
    'Checking this computer’s access…',
    'Making a 720p copy… 45%',
    'Saving “Placeholder clip.mp4”… 8%',
    'Looking for video inputs…',
  ])('“%s” has the light', (words) => {
    expect(workingWords31(words)).toBe(true);
  });
  it.each(['Import…', 'New…', 'Go live…', 'Saved', 'Loading', 'Listening for listed senders', 'Search…', ''])(
    '“%s” has none',
    (words) => {
      expect(workingWords31(words)).toBe(false);
    },
  );
  const LOOKS = [
    { words: [241, 241, 244], grounds: [[14, 14, 16]], seen: 1.5 },
    { words: [160, 160, 168], grounds: [[14, 14, 16]], seen: 1.5 },
    { words: [28, 28, 32], grounds: [[255, 255, 255]], seen: 1.5 },
    {
      // A gold key, its face a gradient: dark words on its darkest gold have little to spare, so the light is slight.
      seen: 1.1,
      words: [31, 22, 4],
      grounds: [
        [255, 226, 150],
        [214, 160, 60],
        [240, 205, 120],
      ],
    },
  ] as const;
  it.each(LOOKS)(
    'keeps 7:1, or what the words had, at every moment of the light',
    ({ words, grounds, seen }) => {
      const colours = workColours31(words, grounds);
      if (!colours) throw new Error('no colours');
      const hex = (c: readonly number[]) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      const parts = (c: string) => [1, 3, 5].map((at) => parseInt(c.slice(at, at + 2), 16));
      const [base, band] = [parts(colours.base), parts(colours.band)];
      for (const ground of grounds) {
        const least = Math.min(7, contrastRatio(hex(words), hex(ground)));
        for (let share = 0; share <= 1; share += 0.1) {
          const now = base.map((v, i) => Math.round(v * (1 - share) + (band[i] ?? 0) * share));
          expect(contrastRatio(hex(now), hex(ground))).toBeGreaterThanOrEqual(least - 0.01);
        }
      }
      // And the light is seen: it is not the words' own colour again.
      expect(contrastRatio(colours.base, colours.band)).toBeGreaterThan(seen);
    },
  );
  it('does not guess over a picture', () => {
    expect(workColours31([255, 255, 255], [])).toBeNull();
  });
});

describe('a notice of work that ended well has a tick', () => {
  it.each([
    'Playlist file imported.',
    'Saved the picture as “Placeholder.png”.',
    '3 presentations added to the library.',
    'Exported to Documents.',
  ])('“%s”', (words) => {
    expect(endedWell31(words)).toBe(true);
  });
  it.each([
    'The playlist file could not be imported. Try it again.',
    'The items couldn’t be added. Drop them again to retry.',
    'Drashti could not export it. Try Export… again.',
    '2 of 3 saved, but one failed.',
    'Double-click Pro to switch to Pro.',
  ])('but not “%s”', (words) => {
    expect(endedWell31(words)).toBe(false);
  });
});

describe('the small movements', () => {
  it('a shake is 9 px at its widest, sideways, slower each way, and ends where it began', () => {
    const ways = shakeFrames31().map((frame) => parseFloat(String(frame['translate'])));
    expect(Math.max(...ways.map(Math.abs))).toBe(9);
    expect([ways[0], ways.at(-1)]).toEqual([0, 0]);
    for (let i = 2; i < ways.length; i++)
      expect(Math.abs(ways[i] ?? 0)).toBeLessThan(Math.abs(ways[i - 1] ?? 0));
  });
  it('a tick is drawn after its ring has begun to close, both in the one time', () => {
    const [ring, tick] = [tickPlan31(true, 0), tickPlan31(true, 1)];
    expect(tick.delay).toBeGreaterThan(ring.delay);
    expect(tick.delay + tick.duration).toBe(ANSWERS31.tick);
    expect(ring.delay + ring.duration).toBeLessThan(ANSWERS31.tick);
  });
  it('a search box’s words come apart with every letter and every Gujarati word whole, in no more than 28 pieces', () => {
    expect(dissolvePieces31('જય સ્વામિ').join('')).toBe('જય સ્વામિ');
    expect(dissolvePieces31('સ્વા')).toEqual(['સ્વા']);
    expect(dissolvePieces31('જય સ્વામિનારાયણ ab ')).toEqual(['જય', ' સ્વામિનારાયણ', ' ', 'a', 'b', ' ']);
    const long = 'placeholder '.repeat(12);
    expect(dissolvePieces31(long).length).toBeLessThanOrEqual(28);
    expect(dissolvePieces31(long).join('')).toBe(long);
  });
  it('the pieces drift further the further right they stand, and all are gone in 300 ms', () => {
    const plans = Array.from({ length: 20 }, (_, i) => dissolvePlan31(i, 20));
    expect(plans.map((p) => p.by)).toEqual(plans.map((p) => p.by).sort((a, b) => a - b));
    for (const plan of plans)
      expect(plan.delay + plan.duration).toBeLessThanOrEqual(ANSWERS31.dissolve + 0.001);
  });
  it('a notice’s pill is round its icon, inside the notice', () => {
    const pill = pillAt31({ width: 348, height: 46 }, { left: 10, top: 8, width: 13, height: 13 });
    expect(pill).toEqual({ top: 0, right: 319, bottom: 17, left: 0, round: 14.5 });
    // Its coloured edge is part of the pill; an icon further in has its pill about it.
    expect(pillAt31({ width: 700, height: 52 }, { left: 17, top: 17, width: 18, height: 18 }).left).toBe(9);
    // One line, no higher than its pill.
    const low = pillAt31({ width: 200, height: 24 }, { left: 8, top: 5, width: 14, height: 14 });
    expect(low.round).toBe(12);
    expect([low.top, low.bottom]).toEqual([0, 0]);
  });
});
