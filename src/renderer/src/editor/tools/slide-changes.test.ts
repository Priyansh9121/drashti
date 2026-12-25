import { describe, expect, it } from 'vitest';
import type { DeckSlide } from '../../../../shared/decks/deck';
import type { Transition } from '../../../../shared/slides/model';
import { type EditDoc, type EditSlide, onlyChanged, slidesOf } from '../../../../shared/decks/slide-edit';
import { changeOf, changeOfAll, withChange, withChangeForAll, withTheirOwn } from './slide-changes';

const FADE: Transition = { kind: 'dissolve', durationMs: 800 };
const UNIVERSES: Transition = { kind: 'universes', durationMs: 2800 };

const slide = (id: string, has: Partial<EditSlide> = {}): EditSlide => ({
  id,
  label: '',
  notes: '',
  background: null,
  darken: null,
  enabled: true,
  transition: null,
  autoAdvanceMs: null,
  macroId: null,
  elements: [],
  cues: [],
  ...has,
});
const deck = (drashti?: DeckSlide['drashti']): Partial<EditSlide> => ({
  deck: { steps: [], media: [], ...(drashti ? { drashti } : {}) },
});
const docOf = (slides: EditSlide[], transition: Transition | null = null): EditDoc => ({
  presentationId: 'p',
  name: 'Placeholder',
  width: 1920,
  height: 1080,
  transition,
  loop: false,
  groups: [{ id: 'g', name: '', color: null, slides }],
});
const changes = (doc: EditDoc) => slidesOf(doc).map((s) => changeOf(s)?.kind ?? null);

describe('a slide change for all the slides', () => {
  it('is the presentation’s own, which its slides follow: none of them is sent again', () => {
    const was = docOf([slide('a'), slide('b')]);
    const now = withChangeForAll(was, UNIVERSES, false);
    expect(now.transition).toEqual(UNIVERSES);
    expect(changeOfAll(now)).toEqual(UNIVERSES);
    expect(changes(now)).toEqual([null, null]);
    expect(onlyChanged(now, was).groups[0]?.slides).toEqual([
      { id: 'a', same: true },
      { id: 'b', same: true },
    ]);
  });

  it('leaves the slides with one of their own as they are, unless it is for them too', () => {
    const was = docOf([slide('a'), slide('b', { transition: FADE }), slide('c')]);
    expect(withTheirOwn(was).map((s) => s.id)).toEqual(['b']);
    expect(changes(withChangeForAll(was, UNIVERSES, false))).toEqual([null, 'dissolve', null]);
    const all = withChangeForAll(was, UNIVERSES, true);
    expect(changes(all)).toEqual([null, null, null]);
    expect(withTheirOwn(all)).toEqual([]);
  });

  it('is set on each of a PowerPoint’s slides instead of its own, and they still follow the next one', () => {
    const was = docOf([slide('a', deck()), slide('b', deck()), slide('made here')], FADE);
    // The presentation's alone plays on no slide of a PowerPoint.
    expect(changeOfAll(was)).toBeNull();
    const now = withChangeForAll(was, UNIVERSES, false);
    expect(slidesOf(now).map((s) => s.deck?.drashti)).toEqual([
      { transition: UNIVERSES, mode: 'instead' },
      { transition: UNIVERSES, mode: 'instead' },
      undefined,
    ]);
    expect(changeOfAll(now)).toEqual(UNIVERSES);
    expect(withTheirOwn(now)).toEqual([]);
    expect(changes(withChangeForAll(now, FADE, false))).toEqual(['dissolve', 'dissolve', null]);
    expect(withChangeForAll(now, UNIVERSES, true), 'nothing to save').toBe(now);
    // The PowerPoint's own again.
    const back = withChangeForAll(now, null, false);
    expect(back.transition).toBeNull();
    expect(slidesOf(back).map((s) => s.deck)).toEqual([
      { steps: [], media: [] },
      { steps: [], media: [] },
      undefined,
    ]);
  });

  it('leaves a PowerPoint’s slide with Drashti’s own choice, and one with Drashti’s over its own, alone', () => {
    const was = docOf(
      [
        slide('a', deck()),
        slide('b', deck({ transition: FADE, mode: 'instead' })),
        slide('c', deck({ transition: UNIVERSES, mode: 'over' })),
      ],
      UNIVERSES,
    );
    expect(withTheirOwn(was).map((s) => s.id)).toEqual(['b', 'c']);
    const now = withChangeForAll(was, null, false);
    expect(slidesOf(now).map((s) => s.deck?.drashti?.mode)).toEqual([undefined, 'instead', 'over']);
  });
});

describe('a slide change for one slide', () => {
  it('is the slide’s own, or a PowerPoint’s slide’s instead of the PowerPoint’s; none takes it back', () => {
    expect(withChange(slide('a'), UNIVERSES).transition).toEqual(UNIVERSES);
    expect(withChange(slide('a', { transition: FADE }), null).transition).toBeNull();
    const made = withChange(slide('b', deck()), UNIVERSES);
    expect(made.transition).toBeNull();
    expect(made.deck?.drashti).toEqual({ transition: UNIVERSES, mode: 'instead' });
    expect(withChange(made, null).deck).toEqual({ steps: [], media: [] });
    const over = slide('c', deck({ transition: FADE, mode: 'over' }));
    expect(withChange(over, UNIVERSES).deck?.drashti?.mode).toBe('over');
  });
});
