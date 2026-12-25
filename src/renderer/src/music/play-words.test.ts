import { describe, expect, it } from 'vitest';
import { MUSIC_ROW, PLAY_WORDS, wordsHidden } from './play-words';

/*
 * Play's and Pause's words in Audio's row beside the tool rail (skips.spec.ts:286, the lead's ruling A, 2 Dec 2026):
 * the words where the row has their room, else the icon in a 40 px square (32 until alpha.31, whose Play is the largest
 * of the player's keys), named by its label and its tooltip. Unit tests run without a page, so this holds the classes
 * and the tooltip's test; what the window draws at each width is CI's (skips.spec.ts:286, targets-24.spec.ts,
 * a11y-keyboard.spec.ts). The rooms against the font, and the buttons in MusicPanel.tsx, are
 * tests/rules/look/lists-and-live/music-play-row.test.ts.
 */

describe('Play’s and Pause’s words in Audio’s row (play-words.ts)', () => {
  for (const word of ['Pause', 'Play'] as const)
    it(`${word}: below its room, its words for screen readers only and the button a 40 px square, and only then`, () => {
      const { room, words, square } = PLAY_WORDS[word];
      // Every class only below the row's room: above it, the button is as it was.
      expect(words).toBe(`@max-[${room}]/music-row:sr-only`);
      expect(square.split(' ')).toEqual([`@max-[${room}]/music-row:w-10`, `@max-[${room}]/music-row:px-0`]);
    });

  it('the rooms are measured in the row itself, the one container named music-row; Pause’s is the wider', () => {
    expect(MUSIC_ROW).toBe('@container/music-row');
    expect(parseFloat(PLAY_WORDS.Pause.room)).toBeGreaterThan(parseFloat(PLAY_WORDS.Play.room));
  });

  it('the tooltip names the button only while its words are hidden (their 1 px box), never before they are drawn', () => {
    expect(wordsHidden({ offsetWidth: 1 })).toBe(true);
    expect(wordsHidden({ offsetWidth: 0 })).toBe(true);
    expect(wordsHidden({ offsetWidth: 40 })).toBe(false);
    expect(wordsHidden(null)).toBe(false);
  });
});
