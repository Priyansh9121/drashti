import { describe, expect, it } from 'vitest';
import type { SlideElement, TextElement, TextRun } from '../../../shared/slides/model';
import { slideLines } from '../../../shared/words/tracks';
import type { ContentRows } from '../../db/library/content';
import { openDatabase } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import { LYRICS_STYLE } from '../../import/formats/text';
import { applySlideEdit, editDocOf } from '../slides/slides';
import { detailsOf, trackSlidesOf, withDetails } from './tracks';

/* Placeholder words only: never real kirtan text. */

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('missing');
  return value;
}

const box = (id: string, runs: TextRun[], y = 200): TextElement => ({
  id,
  kind: 'text',
  frame: { x: 100, y, width: 1720, height: 500 },
  text: runs.map((r) => r.text).join(''),
  lang: 'gu',
  style: LYRICS_STYLE,
  runs,
});

function setup() {
  const db = openDatabase(':memory:');
  const repo = new PresentationRepo(db);
  const libraryId = repo.ensureLibrary('Kirtans');
  db.prepare(
    "INSERT INTO media (id, kind, name, path, playable) VALUES ('pic', 'image', 'Placeholder.png', 'ab/c.png', 1)",
  ).run();
  const picture: SlideElement = {
    id: 'p',
    kind: 'image',
    frame: { x: 0, y: 0, width: 300, height: 300 },
    mediaId: 'pic',
    fit: 'fit',
  };
  const id = repo.insert({
    libraryId,
    name: 'Placeholder Kirtan',
    groups: [
      {
        name: 'Verse',
        slides: [
          {
            elements: [
              box('a', [
                { text: 'પહેલી પંક્તિ\n', lang: 'gu', size: 90 },
                { text: 'Paheli pankti', lang: 'translit', size: 60, italic: true },
              ]),
            ],
          },
          { elements: [picture, box('b', [{ text: 'બીજી પંક્તિ', lang: 'gu', size: 90 }])] },
          { elements: [box('c', [{ text: 'Hidden line', lang: 'en' }])], enabled: false },
        ],
      },
      { name: 'Chorus', slides: [{ elements: [box('d', [{ text: 'ટેક', lang: 'gu', size: 90 }])] }] },
    ],
    kirtan: { category: 'Kirtan', kavi: 'Placeholder Kavi' },
  });
  const content = () => must(repo.content(id));
  return { db, repo, id, content };
}

describe('a kirtan by language', () => {
  it('lists every slide that plays, with its lines in each language', () => {
    const { content } = setup();
    const { slides, order } = trackSlidesOf(content());
    expect(slides.map((s) => [s.number, s.groupName, s.lines])).toEqual([
      [1, 'Verse', { gu: ['પહેલી પંક્તિ'], translit: ['Paheli pankti'] }],
      [2, 'Verse', { gu: ['બીજી પંક્તિ'] }],
      [3, 'Chorus', { gu: ['ટેક'] }],
    ]);
    // The slides' own order first, then the languages none of them has yet.
    expect(order).toEqual(['gu', 'translit', 'en', 'hi']);
  });

  it('makes a presentation a kirtan and back without touching its words', () => {
    const { repo, id, content } = setup();
    const before = content();
    repo.setContent(withDetails(before, null));
    expect(repo.get(id)?.kirtan).toBeNull();
    expect(content().elements).toEqual(before.elements);
    expect(repo.list()[0]?.kirtanTracks).toBeNull();
    repo.setContent(withDetails(content(), { ...must(detailsOf(before)), raag: 'Placeholder Raag' }));
    expect(repo.get(id)?.kirtan).toMatchObject({ kavi: 'Placeholder Kavi', raag: 'Placeholder Raag' });
    expect(content().elements).toEqual(before.elements);
    expect(repo.list()[0]?.kirtanTracks).toEqual(['gu', 'translit']);
  });
});

describe('one copy of the words', () => {
  /** What the slide editor's text boxes read, and the tracks (the singers' sheet). */
  function views(rows: ContentRows) {
    const { doc } = editDocOf(rows, 'Placeholder Kirtan');
    const boxes = doc.groups.flatMap((g) =>
      g.slides.filter((s) => s.enabled).map((s) => slideLines(s.elements).lines),
    );
    return { boxes, tracks: trackSlidesOf(rows).slides.map((s) => s.lines) };
  }

  it('the slide editor and the tracks read the same words, before and after it saves', () => {
    const { repo, content } = setup();
    let v = views(content());
    expect(v.boxes).toEqual(v.tracks);
    expect(v.tracks[0]).toEqual({ gu: ['પહેલી પંક્તિ'], translit: ['Paheli pankti'] });
    // The slide editor saves (typing in the box replaces its runs).
    const rows = content();
    const { doc } = editDocOf(rows, 'Placeholder Kirtan');
    const slide = must(doc.groups[0]?.slides[0]);
    const el = must(slide.elements.find((e): e is TextElement => e.kind === 'text'));
    slide.elements = [
      {
        ...el,
        text: 'પહેલી પંક્તિ\nTyped here',
        runs: [
          { text: 'પહેલી પંક્તિ\n', lang: 'gu', size: 90 },
          { text: 'Typed here', lang: 'translit', size: 60, italic: true },
        ],
      },
    ];
    repo.setContent(applySlideEdit(rows, doc));
    v = views(content());
    expect(v.boxes).toEqual(v.tracks);
    expect(v.tracks[0]).toEqual({ gu: ['પહેલી પંક્તિ'], translit: ['Typed here'] });
  });
});
