import { describe, expect, it } from 'vitest';
import {
  ENGINE_STATE_VERSION,
  type EngineState,
  initialEngineState,
  LAYER_NAMES,
  type LayerName,
} from '../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../shared/lower-thirds';
import type { TransitionKind } from '../../shared/model';
import type { EngineAction } from './actions';
import { reduce, sameData } from './reducer';
import { deepFreeze, textSlide } from './testing';

const show = (index: number, text = `Slide ${index + 1}`, at = 1000 + index): EngineAction => ({
  type: 'slide/show',
  presentationId: 'p1',
  slideIndex: index,
  slideCount: 3,
  slide: textSlide(`s${index}`, text),
  arrangementId: null,
  playlist: null,
  notes: '',
  at,
});

/** A state with every layer populated. */
function fullState(): EngineState {
  let s = initialEngineState();
  const actions: EngineAction[] = [
    show(1),
    {
      type: 'audio/set',
      audio: { id: 'a1', title: 'Dhun', mediaId: null, volume: 1, loop: false, startedAt: 1 },
    },
    { type: 'background/set', background: { kind: 'color', color: '#112233' } },
    { type: 'message/show', message: { id: 'm1', text: 'Car please move' } },
    {
      type: 'lowerThird/show',
      layer: {
        id: 'lt1',
        lines: ['Placeholder name', 'Placeholder title'],
        look: DEFAULT_LOWER_THIRD_LOOK,
        where: 'both',
        animation: 'fade-steady',
        shownAt: 6,
      },
    },
    { type: 'blackout/set', on: true },
  ];
  for (const a of actions) s = reduce(s, a);
  return deepFreeze(s);
}

describe('reduce', () => {
  it('starts empty', () => {
    const s = initialEngineState();
    expect(s.version).toBe(ENGINE_STATE_VERSION);
    expect(s.live).toEqual({
      presentationId: null,
      slideIndex: null,
      slideCount: 0,
      arrangementId: null,
      playlist: null,
    });
    for (const layer of LAYER_NAMES)
      expect(s.layers[layer] === null || Array.isArray(s.layers[layer])).toBe(true);
    expect(s.blackout).toBe(false);
  });

  describe('slide/show', () => {
    it('a calm change of the whole slide pressed again while one still runs is a Fade; at rest it plays', () => {
      const by = (index: number, at: number, kind: TransitionKind, durationMs = 1000) => ({
        ...show(index, undefined, at),
        transition: { kind, durationMs },
      });
      let s = reduce(initialEngineState(), by(0, 0, 'liquid'));
      expect(s.layers.slide?.transition?.kind).toBe('liquid');
      s = reduce(s, by(1, 250, 'liquid'));
      expect(s.layers.slide?.transition).toEqual({ kind: 'dissolve', durationMs: 500 });
      // Still running, that Fade too: then at rest.
      s = reduce(s, by(2, 600, 'lens'));
      expect(s.layers.slide?.transition?.kind).toBe('dissolve');
      s = reduce(s, by(0, 1100, 'lens'));
      expect(s.layers.slide?.transition).toEqual({ kind: 'lens', durationMs: 1000 });
      // Saved with five seconds it is drawn for a second and a half: at rest from then on.
      const long = reduce(initialEngineState(), by(0, 0, 'dawn', 5000) as EngineAction);
      expect(reduce(long, by(1, 1499, 'dawn') as EngineAction).layers.slide?.transition?.kind).toBe(
        'dissolve',
      );
      expect(reduce(long, by(1, 1500, 'dawn') as EngineAction).layers.slide?.transition?.kind).toBe('dawn');
      // The others the graphics chip draws, the same.
      s = reduce(s, by(1, 1500, 'gl-swirl'));
      expect(s.layers.slide?.transition?.kind).toBe('dissolve');
      // Every other change plays as it was chosen, however quickly it is pressed.
      s = reduce(s, by(2, 1700, 'gold-dust'));
      expect(s.layers.slide?.transition?.kind).toBe('gold-dust');
    });

    it('sets the cursor and the slide layer', () => {
      const s = reduce(deepFreeze(initialEngineState()), show(0));
      expect(s.live).toEqual({
        presentationId: 'p1',
        slideIndex: 0,
        slideCount: 3,
        arrangementId: null,
        playlist: null,
      });
      expect(s.layers.slide?.slideIndex).toBe(0);
      expect(s.layers.slide?.slide.id).toBe('s0');
    });

    it('returns the same state for the same slide', () => {
      const s = deepFreeze(reduce(initialEngineState(), show(0)));
      expect(reduce(s, show(0))).toBe(s);
    });

    it('updates only the slide layer when the content of the live slide changed', () => {
      const s = deepFreeze(reduce(initialEngineState(), show(0)));
      const next = reduce(s, show(0, 'Edited', 5000));
      expect(next.live).toBe(s.live);
      expect(next.layers.slide?.slide.elements[0]).toMatchObject({ text: 'Edited' });
      // Still the same slide on screen: its videos carry on.
      expect(next.layers.slide?.shownAt).toBe(1000);
    });

    it('records when each slide went live, again after the slide layer was cleared', () => {
      let s = reduce(initialEngineState(), show(0, undefined, 1000));
      expect(s.layers.slide?.shownAt).toBe(1000);
      s = reduce(s, show(1, undefined, 2000));
      expect(s.layers.slide?.shownAt).toBe(2000);
      s = reduce(s, show(1, undefined, 3000));
      expect(s.layers.slide?.shownAt).toBe(2000);
      s = reduce(reduce(s, { type: 'layer/clear', layer: 'slide' }), show(1, undefined, 4000));
      expect(s.layers.slide?.shownAt).toBe(4000);
    });

    it('puts Next pressed again in a running Through the universes on as a Fade, and gives it 1.2 seconds at the least', () => {
      const press = (
        s: EngineState,
        index: number,
        at: number,
        durationMs = 2800,
        kind = 'universes' as const,
      ) => reduce(s, { ...show(index, undefined, at), transition: { kind, durationMs } } as EngineAction);
      const comes = (s: EngineState) => s.layers.slide?.transition;
      const itself = { kind: 'universes', durationMs: 2800 };
      const fade = { kind: 'dissolve', durationMs: 500 };
      let s = press(initialEngineState(), 0, 1000);
      expect(comes(s)).toEqual(itself);
      // Four times in a second: only the first is thrown through space.
      for (const [index, at] of [
        [1, 1250],
        [2, 1500],
        [0, 1750],
      ] as const) {
        s = press(s, index, at);
        expect(comes(s), String(at)).toEqual(fade);
      }
      // The Fade is over: the next one plays; and so does one put up as the last ends.
      s = press(s, 1, 2250);
      expect(comes(s)).toEqual(itself);
      expect(comes(press(s, 2, 2250 + 2799))).toEqual(fade);
      expect(comes(press(s, 2, 2250 + 2800))).toEqual(itself);
      // A show saved with less has its least time; a slide edited while it is up keeps what it came on with.
      const short = press(initialEngineState(), 0, 1000, 300);
      expect(comes(short)).toEqual({ kind: 'universes', durationMs: 1200 });
      expect(comes(press(short, 1, 2100, 300))).toEqual(fade);
      const edited = reduce(short, { ...show(0, 'Edited', 1100), transition: itself } as EngineAction);
      expect(comes(edited)).toEqual({ kind: 'universes', durationMs: 1200 });
      // A deck's click whose own change still runs counts as one that does; one long over does not.
      const own = { transition: itself, mode: 'instead' };
      const motion = { effects: [], stepsMs: [0, 0], approximate: false };
      const deck = { steps: [], media: [], motion, stepTransitions: { 1: own } };
      const clicked = {
        ...s,
        layers: {
          ...s.layers,
          slide: {
            ...s.layers.slide,
            slide: { ...textSlide('deck', 'Placeholder'), deck },
            shownAt: 1000,
            step: 1,
            stepAt: 9000,
          },
        },
      } as EngineState;
      expect(comes(press(clicked, 2, 9250))).toEqual(fade);
      expect(comes(press(clicked, 2, 11_800))).toEqual(itself);
      // Every other change is as it was chosen, however quickly it is pressed.
      const other = { kind: 'whirlwind', durationMs: 300 };
      const quick = reduce(s, { ...show(2, undefined, 2300), transition: other } as EngineAction);
      expect(comes(quick)).toEqual(other);
    });

    it('leaves the other layers untouched', () => {
      const s = fullState();
      const next = reduce(s, show(2));
      expect(next.layers.messages).toBe(s.layers.messages);
      expect(next.layers.audio).toBe(s.layers.audio);
      expect(next.blackout).toBe(true);
    });
  });

  describe('the slide taken off on its own (Session 27)', () => {
    it('is kept with its time when the slide layer is cleared, and goes when Clear all or another slide comes', () => {
      const s = fullState();
      const off = reduce(s, { type: 'layer/clear', layer: 'slide', at: 9000 });
      expect(off.layers.slide).toBeNull();
      expect(off.slideOff).toEqual({ layer: s.layers.slide, at: 9000 });
      // Clear all: everything at once, nothing fading.
      expect(reduce(s, { type: 'layers/clearAll' }).slideOff).toBeNull();
      expect(reduce(off, { type: 'layers/clearAll' }).slideOff).toBeNull();
      // Another slide up: nothing leaving any more.
      expect(reduce(off, show(1, undefined, 9500)).slideOff).toBeNull();
      // Another layer cleared, or the slide cleared with no time given: no slide taken off.
      expect(reduce(s, { type: 'layer/clear', layer: 'messages', at: 9000 }).slideOff).toBeNull();
      expect(reduce(s, { type: 'layer/clear', layer: 'slide' }).slideOff).toBeNull();
    });
  });

  describe('layer/clear', () => {
    it.each(LAYER_NAMES)('clears the %s layer and nothing else', (layer: LayerName) => {
      const s = fullState();
      const next = reduce(s, { type: 'layer/clear', layer });
      const cleared = next.layers[layer];
      expect(Array.isArray(cleared) ? cleared.length : cleared).toBe(Array.isArray(cleared) ? 0 : null);
      for (const other of LAYER_NAMES) if (other !== layer) expect(next.layers[other]).toBe(s.layers[other]);
      expect(next.live).toBe(s.live);
      expect(next.blackout).toBe(true);
    });

    it.each(LAYER_NAMES)('does nothing when the %s layer is already empty', (layer: LayerName) => {
      const s = deepFreeze(initialEngineState());
      expect(reduce(s, { type: 'layer/clear', layer })).toBe(s);
    });

    it('keeps the cursor when the slide is cleared', () => {
      const next = reduce(fullState(), { type: 'layer/clear', layer: 'slide' });
      expect(next.live).toEqual({
        presentationId: 'p1',
        slideIndex: 1,
        slideCount: 3,
        arrangementId: null,
        playlist: null,
      });
    });
  });

  describe('layers/clearAll', () => {
    it('empties every layer but keeps the cursor and black-out', () => {
      const s = fullState();
      const next = reduce(s, { type: 'layers/clearAll' });
      expect(s.layers.lowerThird?.id).toBe('lt1');
      expect(next.layers).toEqual({
        audio: null,
        background: null,
        slide: null,
        messages: [],
        ticker: null,
        pip: null,
        lowerThird: null,
      });
      expect(next.live).toBe(s.live);
      expect(next.blackout).toBe(true);
    });

    it('does nothing when everything is already empty', () => {
      const s = deepFreeze(initialEngineState());
      expect(reduce(s, { type: 'layers/clearAll' })).toBe(s);
    });

    it('only replaces the layers that had something', () => {
      const s = deepFreeze(reduce(initialEngineState(), show(0)));
      const next = reduce(s, { type: 'layers/clearAll' });
      expect(next.layers.messages).toBe(s.layers.messages);
      expect(next.layers.slide).toBeNull();
    });
  });

  describe('blackout/set', () => {
    it('turns black-out on and off', () => {
      const on = reduce(deepFreeze(initialEngineState()), { type: 'blackout/set', on: true });
      expect(on.blackout).toBe(true);
      expect(reduce(deepFreeze(on), { type: 'blackout/set', on: false }).blackout).toBe(false);
    });

    it('does nothing when already in that state', () => {
      const s = deepFreeze(initialEngineState());
      expect(reduce(s, { type: 'blackout/set', on: false })).toBe(s);
    });
  });

  describe('single-value layers', () => {
    const background = { kind: 'color', color: '#abcdef' } as const;
    const audio = { id: 'a', title: 'Arti', mediaId: 'm', volume: 0.5, loop: true, startedAt: 7 };
    const cases: [string, EngineAction, (s: EngineState) => unknown, unknown][] = [
      ['background', { type: 'background/set', background }, (s) => s.layers.background, background],
      ['audio', { type: 'audio/set', audio }, (s) => s.layers.audio, audio],
    ];
    it.each(cases)(
      'sets the %s layer, and setting it again changes nothing',
      (_name, action, pick, expected) => {
        const s = reduce(deepFreeze(initialEngineState()), action);
        expect(pick(s)).toEqual(expected);
        expect(reduce(deepFreeze(s), action)).toBe(s);
      },
    );
  });

  describe('messages', () => {
    it('shows, replaces and hides messages by id', () => {
      let s = reduce(deepFreeze(initialEngineState()), {
        type: 'message/show',
        message: { id: 'm', text: 'One' },
      });
      s = reduce(deepFreeze(s), { type: 'message/show', message: { id: 'm', text: 'Two' } });
      expect(s.layers.messages).toEqual([{ id: 'm', text: 'Two' }]);
      const same = deepFreeze(s);
      expect(reduce(same, { type: 'message/show', message: { id: 'm', text: 'Two' } })).toBe(same);
      expect(reduce(same, { type: 'message/hide', messageId: 'x' })).toBe(same);
      expect(reduce(same, { type: 'message/hide', messageId: 'm' }).layers.messages).toEqual([]);
    });
  });

  describe('a message’s time on the screens (Session 27)', () => {
    it('is when it went up, and an update keeps it, so the entrance never plays again', () => {
      let s = reduce(deepFreeze(initialEngineState()), {
        type: 'message/show',
        message: { id: 'm', text: 'Placeholder one' },
        at: 5000,
      });
      expect(s.layers.messages).toEqual([{ id: 'm', text: 'Placeholder one', shownAt: 5000 }]);
      s = reduce(deepFreeze(s), {
        type: 'message/show',
        message: { id: 'm', text: 'Placeholder two' },
        at: 9000,
      });
      expect(s.layers.messages).toEqual([{ id: 'm', text: 'Placeholder two', shownAt: 5000 }]);
      // Another comes in from its own time; hidden and shown again, it comes in again.
      s = reduce(deepFreeze(s), {
        type: 'message/show',
        message: { id: 'n', text: 'Placeholder three' },
        at: 9500,
      });
      expect(s.layers.messages.map((m) => m.shownAt)).toEqual([5000, 9500]);
      s = reduce(reduce(s, { type: 'message/hide', messageId: 'm' }), {
        type: 'message/show',
        message: { id: 'm', text: 'Placeholder two' },
        at: 12_000,
      });
      expect(s.layers.messages.find((m) => m.id === 'm')?.shownAt).toBe(12_000);
      // Put back from a saved state, it keeps the time it had; with none, it has none (still, no entrance).
      const kept = reduce(initialEngineState(), {
        type: 'message/show',
        message: { id: 'k', text: 'K', shownAt: 100 },
      });
      expect(kept.layers.messages[0]?.shownAt).toBe(100);
      expect(
        reduce(initialEngineState(), { type: 'message/show', message: { id: 'k', text: 'K' } }).layers
          .messages[0],
      ).toEqual({ id: 'k', text: 'K' });
    });
  });

  describe('the Wallpaper (Session 55, in the Logo’s place)', () => {
    it('goes up and off, covering the layers without changing them; the same again changes nothing', () => {
      const s = deepFreeze(fullState());
      const up = reduce(s, { type: 'wallpaper/set', on: true });
      expect(up.wallpaper).toBe(true);
      expect(up.layers).toBe(s.layers);
      expect(reduce(deepFreeze(up), { type: 'wallpaper/set', on: true })).toBe(up);
      expect(reduce(deepFreeze(up), { type: 'wallpaper/set', on: false }).wallpaper).toBe(false);
      // Clear all leaves it as it is.
      expect(reduce(deepFreeze(up), { type: 'layers/clearAll' }).wallpaper).toBe(true);
    });
  });

  describe('the ticker, taken out after alpha.25', () => {
    it('is no layer any more: Clear all and the layers know none, and the state keeps it null for older nodes', () => {
      expect(LAYER_NAMES as readonly string[]).not.toContain('ticker');
      expect(initialEngineState().layers.ticker).toBeNull();
      expect(reduce(fullState(), { type: 'layers/clearAll' }).layers.ticker).toBeNull();
    });
  });
});

describe('sameData', () => {
  it('compares what an object says itself, whatever the order of its keys, both ways round', () => {
    expect(sameData({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(sameData({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    for (const [one, other] of [
      [{}, { constructor: 1 }],
      [[], {}],
      [[1], [1, 2]],
      [{ a: 1 }, { b: 1 }],
      [{ a: null }, {}],
      [0, null],
    ]) {
      expect(sameData(one, other)).toBe(false);
      expect(sameData(other, one)).toBe(false);
    }
  });
});
