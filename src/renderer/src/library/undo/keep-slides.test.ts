import { describe, expect, it } from 'vitest';
import type { GroupInfo, PresentationDoc, SlideInfo } from '../../../../shared/library/library';
import type { RenderSlide } from '../../../../shared/slides/model';
import { keepSame } from './keep-same';
import { keepSlides } from './keep-slides';

/*
 * A presentation read again after a slide was put in or taken out (alpha.27 F3): each slide that only moved on is
 * kept as it was read before, by its id, so its row keeps its picture; a slide that changed comes new, with its
 * unchanged parts kept; a read that changed nothing is the doc as it was. Placeholder content only.
 */

const slide = (id: string, text = `Placeholder words of ${id}`): RenderSlide => ({
  id,
  width: 1920,
  height: 1080,
  background: '#000000',
  elements: [
    {
      id: `${id}-t`,
      kind: 'text',
      frame: { x: 0, y: 0, width: 1920, height: 1080 },
      text,
      lang: 'en',
      style: {
        fontFamily: null,
        fontSize: 72,
        fontWeight: 400,
        color: '#ffffff',
        align: 'center',
        verticalAlign: 'middle',
        lineHeight: 1.2,
        shadow: false,
      },
    },
  ],
});

/** A doc as a read brings it: new objects throughout; each group's slides by id (`id=words` changes a slide's words). */
function read(groups: Record<string, string[]>): PresentationDoc {
  let index = 0;
  const infos: GroupInfo[] = Object.entries(groups).map(([id, ids]) => ({
    id,
    name: id,
    color: null,
    slides: ids.map((named): SlideInfo => {
      const [sid = '', words] = named.split('=');
      return {
        id: sid,
        index: index++,
        label: '',
        notes: '',
        slide: slide(sid, words),
        cues: [],
        transition: null,
        autoAdvanceMs: null,
        macroId: null,
      };
    }),
  }));
  return {
    id: 'doc',
    name: 'Placeholder presentation',
    width: 1920,
    height: 1080,
    groups: infos,
    arrangements: [],
    selectedArrangementId: null,
    transition: null,
    loop: false,
    kirtan: null,
    source: null,
  };
}

/** What a store keeps of `next` read again over `prev`. */
const kept = (prev: PresentationDoc, next: PresentationDoc) => keepSlides(prev, keepSame(prev, next));

const slidesOf = (doc: PresentationDoc) => new Map(doc.groups.flatMap((g) => g.slides.map((s) => [s.id, s])));

describe('keepSlides', () => {
  it('is the doc as it was when nothing changed', () => {
    const prev = read({ a: ['a1', 'a2'], b: ['b1'] });
    expect(kept(prev, read({ a: ['a1', 'a2'], b: ['b1'] }))).toBe(prev);
  });

  it('keeps every slide a slide put in moved on, as it was; the one put in is new', () => {
    const prev = read({ a: ['a1', 'a2', 'a3', 'a4'], b: ['b1', 'b2'] });
    const now = kept(prev, read({ a: ['a1', 'in', 'a2', 'a3', 'a4'], b: ['b1', 'b2'] }));
    const was = slidesOf(prev);
    const moved = now.groups.flatMap((g) => g.slides).filter((s) => s.id !== 'in');
    // Each picture the very one drawn before; only the slide's place in the order (its index) moved on by one.
    for (const s of moved) expect(s.slide, s.id).toBe(was.get(s.id)?.slide);
    expect(moved).toHaveLength(6);
    expect(now.groups[0]?.slides.map((s) => s.id)).toEqual(['a1', 'in', 'a2', 'a3', 'a4']);
    expect(now.groups[0]?.slides.map((s) => s.index)).toEqual([0, 1, 2, 3, 4]);
    // Read again as it is now, it is the same: nothing is kept that is not so.
    expect(now).toEqual(read({ a: ['a1', 'in', 'a2', 'a3', 'a4'], b: ['b1', 'b2'] }));
  });

  it('keeps every slide a slide taken out moved back, as it was', () => {
    const prev = read({ a: ['a1', 'a2', 'a3', 'a4'] });
    const now = kept(prev, read({ a: ['a1', 'a3', 'a4'] }));
    const was = slidesOf(prev);
    for (const s of now.groups.flatMap((g) => g.slides)) expect(s.slide, s.id).toBe(was.get(s.id)?.slide);
    expect(now).toEqual(read({ a: ['a1', 'a3', 'a4'] }));
  });

  it('gives a slide that moved and changed its new words, keeping its parts that did not change', () => {
    const prev = read({ a: ['a1', 'a2', 'a3'] });
    const now = kept(prev, read({ a: ['in', 'a1', 'a2=Placeholder new words', 'a3'] }));
    const was = slidesOf(prev);
    const changed = now.groups[0]?.slides[2];
    expect(changed?.id).toBe('a2');
    expect(changed?.slide).not.toBe(was.get('a2')?.slide);
    const words = changed?.slide.elements[0];
    expect(words?.kind === 'text' ? words.text : null).toBe('Placeholder new words');
    const before = was.get('a2')?.slide.elements[0];
    expect(words?.kind === 'text' ? words.style : null).toBe(
      before?.kind === 'text' ? before.style : undefined,
    );
    expect(now.groups[0]?.slides[1]?.slide).toBe(was.get('a1')?.slide);
    expect(now.groups[0]?.slides[3]?.slide).toBe(was.get('a3')?.slide);
  });

  it('keeps a slide moved into another group as it was', () => {
    const prev = read({ a: ['a1', 'a2'], b: ['b1'] });
    const now = kept(prev, read({ a: ['a1'], b: ['a2', 'b1'] }));
    const was = slidesOf(prev);
    for (const s of now.groups.flatMap((g) => g.slides)) expect(s.slide, s.id).toBe(was.get(s.id)?.slide);
  });

  it('leaves a group nothing moved in as keepSame kept it', () => {
    const prev = read({ a: ['a1', 'a2'], b: ['b1', 'b2'] });
    const byPlace = keepSame(prev, read({ a: ['in', 'a1', 'a2'], b: ['b1', 'b2'] }));
    const now = keepSlides(prev, byPlace);
    expect(now.groups[1]).toBe(byPlace.groups[1]);
  });
});
