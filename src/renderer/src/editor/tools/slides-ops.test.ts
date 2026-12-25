import { describe, expect, it } from 'vitest';
import type { ShapeElement, TextElement } from '../../../../shared/slides/model';
import type { EditDoc, EditSlide, SlideLook } from '../../../../shared/decks/slide-edit';
import { slidesOf } from '../../../../shared/decks/slide-edit';
import {
  addGroup,
  addSlideAfter,
  applyLookToAll,
  copySlide,
  canJoinSlides,
  copySlides,
  cueSettings,
  joinSlides,
  lookOn,
  moveSlidesBy,
  moveSlidesTo,
  newSlide,
  removeSlide,
  takeOutSlides,
  setBackgroundCue,
  setSoundCue,
} from '../ops';
import {
  chooseSlide,
  chooseSlides,
  clearChosenSlides,
  setChosenSlides,
  slidesToActOn,
} from '../chosen-slides';
import { commit, redo, undo, useEditor } from '../editor-store';

const text = (id: string, words: string, extra: Partial<TextElement> = {}): TextElement => ({
  id,
  kind: 'text',
  frame: { x: 0, y: 0, width: 100, height: 100 },
  text: words,
  lang: null,
  style: {
    fontFamily: null,
    fontSize: 60,
    fontWeight: 400,
    color: '#ffffff',
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.2,
    shadow: false,
  },
  ...extra,
});
const slide = (id: string, elements: EditSlide['elements'] = []): EditSlide => ({
  ...newSlide(null),
  id,
  elements,
});
const doc = (): EditDoc => ({
  presentationId: 'p',
  name: 'Placeholder',
  width: 1920,
  height: 1080,
  transition: null,
  loop: false,
  groups: [
    { id: 'v', name: 'Verse', color: '#3e63dd', slides: [slide('a'), slide('b')] },
    { id: 'c', name: 'Chorus', color: '#e5484d', slides: [slide('c1')] },
  ],
});
const order = (d: EditDoc) => d.groups.map((g) => `${g.name}: ${g.slides.map((s) => s.id).join(' ')}`);

describe('slides and groups', () => {
  it('adds a slide after another, copies one with new ids, and removes one', () => {
    let d = addSlideAfter(doc(), 'a', slide('new'));
    expect(order(d)).toEqual(['Verse: a new b', 'Chorus: c1']);
    const original = slide('x', [text('t', 'Placeholder')]);
    const copy = copySlide(original);
    expect(copy.id).not.toBe('x');
    expect(copy.elements[0]?.id).not.toBe('t');
    expect(copy.elements[0]).toMatchObject({ text: 'Placeholder' });
    d = removeSlide(d, 'new');
    expect(order(d)).toEqual(['Verse: a b', 'Chorus: c1']);
  });

  it('joins slides on the first: words that would lie over words go under them, the rest keeps its place', () => {
    const shape: ShapeElement = {
      id: 'shape',
      kind: 'shape',
      frame: { x: 0, y: 0, width: 1920, height: 1080 },
      shape: 'rectangle',
      cornerRadius: 0,
      fill: '#000000',
      outline: null,
      opacity: 1,
    };
    const sung = [{ text: 'Placeholder ' }, { text: 'gold', color: '#ffcc00' }];
    const start = doc();
    start.groups[0]?.slides.splice(
      0,
      2,
      { ...slide('a', [text('a1', 'Placeholder first')]), notes: 'Placeholder note' },
      slide('b', [
        shape,
        text('b1', 'Placeholder gold', { runs: sung }),
        text('b2', 'Placeholder left over', { frame: { x: 0, y: 900, width: 100, height: 100 } }),
      ]),
    );
    expect(canJoinSlides(start, ['a', 'b'])).toBe(true);
    const joined = joinSlides(start, ['a', 'b']);
    expect(order(joined)).toEqual(['Verse: a', 'Chorus: c1']);
    const [made] = slidesOf(joined);
    expect(made?.notes).toBe('Placeholder note');
    expect(made?.elements.map((el) => el.id)).toEqual(['shape', 'a1', 'b2']);
    expect(made?.elements[1]).toMatchObject({
      text: 'Placeholder first\nPlaceholder gold',
      // Two slides' words in the room of one: smaller where they must be, never past the box.
      style: { fontSize: 60, shrinkToFit: true },
    });
    const [, words] = made?.elements ?? [];
    expect(words?.kind === 'text' && words.runs?.at(-1)).toMatchObject({ text: 'gold', color: '#ffcc00' });
    expect(slidesOf(start)).toHaveLength(3);
  });

  it('joins no page of a PDF or a document, and not one slide alone', () => {
    const start = doc();
    const page = start.groups[0]?.slides[1];
    if (page) page.documentPage = { sha256: '0'.repeat(64), ext: 'pdf', page: 0 };
    expect(canJoinSlides(start, ['a', 'b'])).toBe(false);
    expect(canJoinSlides(start, ['a'])).toBe(false);
    expect(canJoinSlides(start, ['a', 'c1'])).toBe(true);
  });

  it('moves a slide up and down, on into the group before or after', () => {
    let d = moveSlidesBy(doc(), ['b'], 1);
    expect(order(d)).toEqual(['Verse: a', 'Chorus: b c1']);
    d = moveSlidesBy(d, ['b'], -1);
    expect(order(d)).toEqual(['Verse: a b', 'Chorus: c1']);
    d = moveSlidesBy(d, ['a'], -1);
    expect(order(d)).toEqual(['Verse: a b', 'Chorus: c1']);
  });

  it('makes a group with a slide, in its name’s colour or one not used yet (Session 26g)', () => {
    const { doc: d, slideId } = addGroup(doc(), 'Bridge', null);
    expect(d.groups.at(-1)).toMatchObject({ name: 'Bridge', color: '#8ec5ff' });
    expect(slidesOf(d).at(-1)?.id).toBe(slideId);
    // A group with no usual name: the first default not used (gold, as the fixture’s groups have others).
    expect(addGroup(doc(), 'Placeholder group', null).doc.groups.at(-1)).toMatchObject({ color: '#ffc53d' });
  });

  it('sets and clears a slide’s background and sound cues, keeping the others', () => {
    const s: EditSlide = {
      ...slide('s'),
      cues: [{ id: 'k', kind: 'clear', label: 'Clear', mediaId: null, props: '{"action":"2"}' }],
    };
    const withBg = setBackgroundCue(s, { id: 'pic', kind: 'image', fit: 'fill', loop: true });
    expect(withBg.cues.map((c) => c.kind)).toEqual(['background', 'clear']);
    const [bg] = withBg.cues;
    if (!bg) throw new Error('no cue');
    expect(cueSettings(bg)).toEqual({ media: 'image', fit: 'fill', loop: false });
    const withSound = setSoundCue(withBg, { id: 'tune', volume: 0.5, loop: true });
    expect(withSound.cues.map((c) => c.kind)).toEqual(['background', 'clear', 'audio']);
    const sound = withSound.cues[2];
    if (!sound) throw new Error('no cue');
    expect(cueSettings(sound)).toEqual({ volume: 0.5, loop: true });
    expect(setSoundCue(setBackgroundCue(withSound, null), null).cues).toEqual(s.cues);
  });

  // Session 54 (Session 53's question 3): the editor shows a slide's last sound cue, the one that plays; a change
  // made there kept the first's id, label and settings, so the slide went on naming the first.
  it('changes a slide with two sound cues (an import can give it two) as the last, the one shown and played', () => {
    const s: EditSlide = {
      ...slide('s'),
      cues: [
        {
          id: 'a1',
          kind: 'audio',
          label: 'Placeholder first',
          mediaId: 'one',
          props: '{"volume":0.2,"fade":1}',
        },
        {
          id: 'a2',
          kind: 'audio',
          label: 'Placeholder last',
          mediaId: 'two',
          props: '{"volume":0.9,"fade":2}',
        },
      ],
    };
    const changed = setSoundCue(s, { id: 'two', volume: 0.4, loop: false });
    expect(changed.cues).toHaveLength(1);
    const [only] = changed.cues;
    if (!only) throw new Error('no cue');
    expect(only).toMatchObject({ id: 'a2', kind: 'audio', label: 'Placeholder last', mediaId: 'two' });
    expect(cueSettings(only)).toEqual({ volume: 0.4, loop: false, fade: 2 });
  });
});

describe('one slide’s look for every slide', () => {
  const backdrop: ShapeElement = {
    id: 'box',
    kind: 'shape',
    frame: { x: 0, y: 800, width: 1920, height: 280 },
    fill: '#000000',
    cornerRadius: 0,
    opacity: 0.5,
    sourceShapeId: '17',
    sourceGroupIds: ['3'],
  };
  const model = text('m', 'નમૂના\nNamuna', {
    frame: { x: 50, y: 820, width: 1820, height: 240 },
    rotation: 2,
    style: { ...text('x', '').style, fontSize: 70, color: '#ffcc00', shadow: true },
    runs: [
      { text: 'નમૂના\n', lang: 'gu', size: 90, weight: 700 },
      { text: 'Namuna', lang: 'translit', size: 50, italic: true },
    ],
  });
  const d: EditDoc = {
    ...doc(),
    groups: [
      {
        id: 'v',
        name: 'Verse',
        color: null,
        slides: [
          { ...slide('a', [backdrop, model]), background: '#102030' },
          slide('b', [
            text('w', 'બીજી\nBiji', {
              runs: [
                { text: 'બીજી\n', lang: 'gu', size: 40, color: '#ff0000' },
                { text: 'Biji', lang: 'translit' },
              ],
            }),
            {
              id: 'pic',
              kind: 'image',
              frame: { x: 1, y: 2, width: 3, height: 4 },
              mediaId: 'm',
              fit: 'fit',
            },
            { ...backdrop, id: 'old-shape', fill: '#ffffff' },
          ]),
          slide('c', [
            text('plain', 'ત્રીજી', { lang: 'gu' }),
            text('legacy', 'xyz', { runs: [{ text: 'xyz', font: 'Gopika', legacy: true }] }),
          ]),
        ],
      },
    ],
  };

  it('gives every other slide its colour, shapes, boxes’ places and each language’s look, never its words', () => {
    const next = applyLookToAll(d, 'a');
    const [a, b, c] = slidesOf(next);
    expect(a).toEqual(slidesOf(d)[0]);
    expect(b?.background).toBe('#102030');
    // The model's shape behind its words comes first; the slide's own shape is gone; the picture stays.
    expect(b?.elements.map((e) => e.kind)).toEqual(['shape', 'text', 'image']);
    expect(b?.elements[0]).toMatchObject({ fill: '#000000', opacity: 0.5 });
    expect(b?.elements[0]?.id).not.toBe('box');
    for (const copied of [b, c].flatMap((slide) => slide?.elements.filter((e) => e.kind === 'shape') ?? [])) {
      expect(copied).not.toHaveProperty('sourceShapeId');
      expect(copied).not.toHaveProperty('sourceGroupIds');
    }
    const words = b?.elements[1] as TextElement;
    expect(words.text).toBe('બીજી\nBiji');
    expect(words).toMatchObject({
      frame: model.frame,
      rotation: 2,
      style: { fontSize: 70, color: '#ffcc00', shadow: true },
    });
    expect(words.runs).toEqual([
      { text: 'બીજી\n', lang: 'gu', size: 90, weight: 700 },
      { text: 'Biji', lang: 'translit', size: 50, italic: true },
    ]);
    // A plain box takes its language's look; legacy words keep their font.
    const plain = c?.elements.find((e) => e.id === 'plain') as TextElement;
    expect(plain.runs).toEqual([{ text: 'ત્રીજી', lang: 'gu', size: 90, weight: 700 }]);
    const legacy = c?.elements.find((e) => e.id === 'legacy') as TextElement;
    expect(legacy.runs).toEqual([{ text: 'xyz', font: 'Gopika', legacy: true }]);
    // Only the first box has a model: the second box on a slide keeps its place.
    expect(legacy.frame).toEqual({ x: 0, y: 0, width: 100, height: 100 });
  });
});

describe('several slides at once (alpha.31)', () => {
  // Verse: a b, Chorus: c1; a third group to go on into.
  const long = (): EditDoc => {
    const d = doc();
    return {
      ...d,
      groups: [
        { id: 'v', name: 'Verse', color: null, slides: ['a', 'b', 'c', 'd'].map((id) => slide(id)) },
        { id: 'c', name: 'Chorus', color: null, slides: [slide('e'), slide('f')] },
      ],
    };
  };

  it('moves them together, in their order, wherever they are dropped', () => {
    expect(order(moveSlidesTo(long(), ['d', 'a'], 'v', 2))).toEqual(['Verse: b a d c', 'Chorus: e f']);
    expect(order(moveSlidesTo(long(), ['a', 'c'], 'c', 1))).toEqual(['Verse: b d', 'Chorus: e a c f']);
    const same = long();
    // Dropped where they are: no change, so no step for Undo.
    expect(moveSlidesTo(same, ['b', 'c'], 'v', 2)).toBe(same);
    expect(moveSlidesTo(same, ['gone'], 'v', 2)).toBe(same);
  });

  it('moves them one place up or down, on into the group before or after, never past the ends', () => {
    expect(order(moveSlidesBy(long(), ['b', 'c'], -1))).toEqual(['Verse: b c a d', 'Chorus: e f']);
    expect(order(moveSlidesBy(long(), ['b', 'c'], 1))).toEqual(['Verse: a d b c', 'Chorus: e f']);
    expect(order(moveSlidesBy(long(), ['c', 'd'], 1))).toEqual(['Verse: a b', 'Chorus: c d e f']);
    expect(order(moveSlidesBy(long(), ['e'], -1))).toEqual(['Verse: a b c d e', 'Chorus: f']);
    // Two apart are gathered beside the first one that moves.
    expect(order(moveSlidesBy(long(), ['b', 'd'], -1))).toEqual(['Verse: b d a c', 'Chorus: e f']);
    const ends = long();
    expect(moveSlidesBy(ends, ['a', 'b'], -1)).toBe(ends);
    expect(moveSlidesBy(ends, ['f'], 1)).toBe(ends);
  });

  it('copies them together after the last one, and takes them out', () => {
    const copied = copySlides(long(), ['c', 'a']);
    expect(copied.ids).toHaveLength(2);
    expect(slidesOf(copied.doc).map((s) => (copied.ids.includes(s.id) ? 'new' : s.id))).toEqual([
      'a',
      'b',
      'c',
      'new',
      'new',
      'd',
      'e',
      'f',
    ]);
    const left = takeOutSlides(long(), ['e', 'a']);
    expect(left && order(left.doc)).toEqual(['Verse: b c d', 'Chorus: f']);
    // Shown then: the slide after the first of them; at the end, the one before; never all of them gone.
    expect(left?.show).toBe('b');
    expect(takeOutSlides(long(), ['e', 'f'])?.show).toBe('d');
    expect(takeOutSlides(long(), ['a', 'b', 'c', 'd', 'e', 'f'])).toBeNull();
  });
});

describe('choosing several slides (alpha.31)', () => {
  const open = (d = doc()) => {
    useEditor.setState({
      doc: d,
      opened: d,
      slideId: 'a',
      chosenSlides: [],
      choosingSlides: false,
      past: [],
      future: [],
    });
  };
  const chosen = () => useEditor.getState().chosenSlides;

  it('Cmd adds and takes away beside the slide shown, Shift chooses through, a plain press begins again', () => {
    open();
    expect(slidesToActOn(useEditor.getState())).toEqual(['a']);
    chooseSlide('c1', 'toggle');
    expect(chosen()).toEqual(['a', 'c1']);
    expect(useEditor.getState().slideId).toBe('c1');
    chooseSlide('a', 'toggle');
    expect(chosen()).toEqual(['c1']);
    chooseSlide('a', 'only');
    expect(chosen()).toEqual([]);
    chooseSlide('c1', 'through');
    expect(chosen()).toEqual(['a', 'b', 'c1']);
    clearChosenSlides();
    expect(slidesToActOn(useEditor.getState())).toEqual(['c1']);
  });

  it('while ticking, nothing is chosen until a slide is ticked, so nothing happens to the one shown', () => {
    open();
    chooseSlides(true);
    expect(slidesToActOn(useEditor.getState())).toEqual([]);
    chooseSlide('b', 'toggle');
    expect(slidesToActOn(useEditor.getState())).toEqual(['b']);
    // The arrows go on to a slide that does not lie beside it, and what is ticked stays ticked.
    chooseSlide('c1', 'show');
    expect(useEditor.getState().slideId).toBe('c1');
    expect(chosen()).toEqual(['b']);
  });

  it('keeps them in the presentation’s order, and drops one that is gone, by Undo and Redo too', () => {
    open();
    setChosenSlides(['c1', 'nowhere', 'a']);
    expect(chosen()).toEqual(['a', 'c1']);
    commit(moveSlidesTo(doc(), ['c1'], 'v', 0));
    expect(chosen()).toEqual(['c1', 'a']);
    undo();
    expect(chosen()).toEqual(['a', 'c1']);
    commit(removeSlide(useEditor.getState().doc ?? doc(), 'a'));
    expect(chosen()).toEqual(['c1']);
    undo();
    redo();
    expect(chosen()).toEqual(['c1']);
  });
});

describe('a new slide', () => {
  const look: SlideLook = {
    frame: { x: 0, y: 0, width: 100, height: 100 },
    style: text('look', '').style,
    langs: { gu: { size: 70, color: '#f5e6a8' }, en: { size: 40 } },
    background: '#101820',
  };

  it('stands on the ground of the slide it comes after, else on the presentation’s own', () => {
    expect(newSlide(look, { ...slide('a'), background: '#ffffff' }).background).toBe('#ffffff');
    expect(newSlide(look, slide('a')).background).toBe('#101820');
    expect(newSlide(look).background).toBe('#101820');
  });

  it('has words that can be read on that ground, and the look’s own wherever they can', () => {
    const light = lookOn(look, '#ffffff');
    expect(light.style.color).toBe('#000000');
    expect(light.langs).toEqual({ gu: { size: 70, color: '#000000', shadow: false }, en: { size: 40 } });
    expect(lookOn(look, '#101820')).toEqual(look);
    expect(lookOn(look, null)).toBe(look);
  });
});
