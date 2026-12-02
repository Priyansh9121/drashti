import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Pause, Play } from '../ui/icons';
import { MUSIC_ROW, PLAY_PAUSE_NARROW, PlayPauseButton } from './PlayPauseButton';

/*
 * Play and Pause in Audio's row "Play the music" beside the tool rail (skips.spec.ts:286, the lead's ruling A, 2 Dec
 * 2026): the words where the row has the room for them, else the icon in a 32 px square, its name kept, as previous,
 * next and the skips are. Unit tests run without a page, so this reads the markup: what the window draws at each width
 * is CI's (skips.spec.ts:286, targets-24.spec.ts, a11y-keyboard.spec.ts). The widths are src/main/music-play-row.test.ts.
 */

const classesOf = (html: string, tag: string) =>
  (new RegExp(`<${tag}[^>]*class="([^"]*)"`, 'u').exec(html)?.[1] ?? '').split(/\s+/u).filter(Boolean);

describe('Play and Pause in Audio’s row (PlayPauseButton)', () => {
  for (const [word, icon] of [
    ['Pause', Pause],
    ['Play', Play],
  ] as const)
    it(`${word}: its words where the row has their room; below it its icon in a 32 px square, named ${word}`, () => {
      const html = renderToStaticMarkup(
        createElement(PlayPauseButton, { word, icon, 'data-testid': `music-${word.toLowerCase()}` }),
      );
      const narrow = PLAY_PAUSE_NARROW[word];
      // Its name in both: the label, as an icon button's, and the words themselves.
      expect(html).toContain(`aria-label="${word}"`);
      expect(html).toContain(`data-testid="music-${word.toLowerCase()}"`);
      // The words, hidden for all but screen readers only below the row's room (no other class: as before above it).
      expect(html).toContain(`<span class="${narrow.words}">${word}</span>`);
      expect(narrow.words).toBe(`@max-[${narrow.room}]/music-row:sr-only`);
      // The button as before (a secondary, 32 px high, its words padded) and, below the room, a 32 px square with
      // its icon in the middle: a 24 px target and more (targets-24.spec.ts).
      const button = classesOf(html, 'button');
      expect(button).toEqual(expect.arrayContaining(['h-8', 'px-3', 'justify-center', 'border']));
      expect(narrow.square.split(' ')).toEqual([
        `@max-[${narrow.room}]/music-row:w-8`,
        `@max-[${narrow.room}]/music-row:px-0`,
      ]);
      expect(button).toEqual(expect.arrayContaining(narrow.square.split(' ')));
      // A show control, as before: it never fades or moves (alpha.24).
      expect(html).toContain('data-show-control=""');
      // In its tooltip's hold, as an icon button is (the tip itself only while the words are hidden).
      expect(classesOf(html, 'span')).toEqual(['inline-flex']);
    });

  it('the words take their room from the row they are in, the one container named music-row', () => {
    expect(MUSIC_ROW).toBe('@container/music-row');
    // Pause's words are the wider, so their row's room is the wider.
    expect(parseFloat(PLAY_PAUSE_NARROW.Pause.room)).toBeGreaterThan(parseFloat(PLAY_PAUSE_NARROW.Play.room));
  });
});
