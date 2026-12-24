import { describe, expect, it } from 'vitest';
import { lyricsText, parseLyrics } from './lyrics';

describe('lyrics as plain text', () => {
  it('reads groups, slides split by blank lines, and repeats', () => {
    const parsed = parseLyrics(
      'Before any header\n\n[Verse 1]\nOne\nTwo\n\nThree\n\n[Chorus]\nRefrain\n[verse 1]\n\n[Nothing]\n',
    );
    expect(parsed.groups).toEqual([
      { name: '', slides: [['Before any header']] },
      { name: 'Verse 1', slides: [['One', 'Two'], ['Three']] },
      { name: 'Chorus', slides: [['Refrain']] },
    ]);
    expect(parsed.order).toEqual([0, 1, 2, 1]);
    expect(parsed.repeats).toBe(true);
    expect(parsed.emptyGroups).toEqual(['Nothing']);
  });

  it('writes what it reads, so words round-trip unchanged', () => {
    const groups = [
      { name: '', slides: [['Opening line']] },
      { name: 'Verse', slides: [['નમૂના પંક્તિ', 'Namūnā pankti'], ['Second']] },
      { name: '', slides: [['A nameless group later on']] },
    ];
    const text = lyricsText(groups);
    expect(text).toBe(
      'Opening line\n\n[Verse]\nનમૂના પંક્તિ\nNamūnā pankti\n\nSecond\n\n[ ]\nA nameless group later on\n',
    );
    expect(parseLyrics(text).groups).toEqual(groups);
  });

  it('stops at the slide limit and says how many were left out', () => {
    const parsed = parseLyrics('a\n\nb\n\nc', 2);
    expect(parsed.groups[0]?.slides).toEqual([['a'], ['b']]);
    expect(parsed.droppedSlides).toBe(1);
  });

  it('words too many for one slide go on in the next, as they are kept, and only where asked', () => {
    const lengths = (text: string, most?: number) => {
      const { groups, goOn, droppedSlides } = parseLyrics(text, most, true);
      const slides = groups.flatMap((g) => g.slides.map((lines) => lines.join('\n').normalize('NFC').length));
      return { slides, goOn, droppedSlides };
    };
    const [half, dda] = ['x'.repeat(10_000), '\u095c'];
    expect(lengths(`${half}\n${half}`)).toEqual({ slides: [10_000, 10_000], goOn: [1], droppedSlides: 0 });
    expect(lengths(`a\n\n${half}\n${half.slice(1)}`).slides).toEqual([1, 20_000]);
    // One letter in the file, two as it is kept.
    expect(lengths(dda.repeat(15_000)).slides).toEqual([20_000, 10_000]);
    // To the end of a sentence near the end of the slide, in any of the three languages...
    for (const stop of ['.', '।', '?”']) {
      const { groups } = parseLyrics(
        `${'word '.repeat(3700)}word${stop} ${'word '.repeat(2000)}`,
        2000,
        true,
      );
      expect(groups[0]?.slides[0]?.[0]?.slice(-6)).toBe(` word${stop}`.slice(-6));
    }
    // ...else to the end of a word, where there is one; never inside a letter, however many marks it has.
    expect(lengths('word '.repeat(5000)).slides).toEqual([19_999, 4999]);
    expect(lengths(`a${'\u0301'.repeat(30_000)}`).slides).toEqual([20_000, 10_000]);
    // More looks than one text box holds: a line of each language in turn.
    expect(lengths('एक\none\n'.repeat(1500)).slides).toHaveLength(2);
    expect(lengths('x'.repeat(90_000), 3)).toEqual({
      slides: [20_000, 20_000, 20_000],
      goOn: [1],
      droppedSlides: 2,
    });
    expect(parseLyrics(`${half}\n${half}`).groups[0]?.slides).toHaveLength(1);
  });
});
