import { describe, expect, it } from 'vitest';
import type { TextElement } from '../../../shared/slides/model';
import { openDatabase } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import { LYRICS_STYLE } from '../../import/formats/text';
import { type NewSlideLook, presentationFromWords, tooManyWords } from './words';

/* Placeholder words only. */

const look: NewSlideLook = {
  frame: { x: 10, y: 20, width: 300, height: 200 },
  style: { ...LYRICS_STYLE, fontSize: 66 },
  langs: { translit: { size: 44, italic: true } },
  background: '#101010',
};

const made = (words: string) => presentationFromWords('library', 'Placeholder song', words, look);

describe('a new presentation from words (New…)', () => {
  it('looks like the theme: its box, its colour, each line in its language’s look, each group in its own colour', () => {
    const doc = made(
      '[Verse 2]\nPlaceholder new verse\nNamūnā navī\n\nનમૂના\n\n[Chorus]\nPlaceholder chorus\n',
    );
    expect(doc?.groups.map((g) => [g.name, g.color, g.slides.length])).toEqual([
      ['Verse 2', '#3e63dd', 2],
      ['Chorus', expect.stringMatching(/^#/u), 1],
    ]);
    const slides = doc?.groups.flatMap((g) => g.slides) ?? [];
    expect(slides.map((s) => s.background)).toEqual(['#101010', '#101010', '#101010']);
    const [first, second] = slides.map((s) => s.elements[0] as TextElement);
    expect(first?.frame).toEqual(look.frame);
    expect(first?.style.fontSize).toBe(66);
    expect(first?.runs).toEqual([
      { text: 'Placeholder new verse\n', lang: 'en' },
      { text: 'Namūnā navī', lang: 'translit', size: 44, italic: true },
    ]);
    expect([second?.text, second?.lang]).toEqual(['નમૂના', 'gu']);
  });

  it('a repeated header sets the "As written" order, as the importer does; none sets no order', () => {
    const doc = made('[Verse]\nOne\n\n[Chorus]\nTwo\n\n[Verse]\n');
    expect(doc?.arrangements).toEqual([{ name: 'As written', groups: [0, 1, 0] }]);
    expect(doc?.selectedArrangement).toBe(0);
    expect(made('[Verse]\nOne\n')).toMatchObject({ arrangements: [], selectedArrangement: null });
  });

  it('refuses no words at all', () => {
    expect(made('\n\n')).toBeNull();
  });
});

it('more words than one slide holds are named by their slide, only where they were changed', () => {
  const db = openDatabase(':memory:');
  try {
    const repo = new PresentationRepo(db);
    const doc = presentationFromWords(repo.ensureLibrary('Default'), 'Placeholder', 'One\n\nTwo\n', look);
    if (!doc) throw new Error('no words');
    const before = repo.content(repo.insert(doc));
    if (!before) throw new Error('not stored');
    const long = {
      ...before,
      // The second slide's row by its words: rows come in the order of their slides' ids, which are random.
      elements: before.elements.map((row) => ({
        ...row,
        props: row.props.replace('Two', 'x'.repeat(20_001)),
      })),
    };
    expect(tooManyWords(before, before)).toBeNull();
    expect(tooManyWords(before, long)).toEqual({
      ok: false,
      message: expect.stringMatching(/^Slide 2 has more words/u) as string,
    });
    expect(tooManyWords(long, long)).toBeNull();
  } finally {
    db.close();
  }
});
