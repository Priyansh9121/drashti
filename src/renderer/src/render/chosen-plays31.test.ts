/**
 * A change a volunteer chose plays in the hall (alpha.31). Every screen is Calm, and until then 56 kinds that move a
 * slide's words only ever came as the Fade there. Reduced motion, a weak computer, slides drawn as a lower third, the
 * kinds that flash and the ones LIVE cannot show keep the Fade; a deck's own changes and what nobody chose are as they
 * were.
 */
import { describe, expect, it } from 'vitest';
import { swings } from '../../../shared/flash';
import { CUT, TRANSITION_KINDS, type TransitionKind } from '../../../shared/model';
import { isPhase2Transition, PHASE2_TRANSITIONS } from '../../../shared/phase2-transition-registry';
import {
  CATALOGUE_TRANSITIONS,
  CHIP_FADES31,
  FLASH_FADES31,
  HELD_FADES31,
  isAddedTransition,
  WORD_MOVES31,
} from '../../../shared/transition-registry';
import {
  type CatalogueMotionPolicy,
  drawnMovement31,
  drawnSlideTransition,
  LONGEST_CHOSEN_MS31,
  playsAsChosen31,
} from './catalogue-motion';
import { catalogueFrame } from './catalogue-paint';
import { wordsMove } from './transition-frame';

type HallPolicy = Omit<CatalogueMotionPolicy, 'kirtan'> & { prefersReducedMotion: boolean };

/** The hall's screen: Calm, with a graphics chip, on a computer that keeps up. */
const HALL: HallPolicy = {
  movement: 'calm',
  prefersReducedMotion: false,
  gpuAvailable: true,
  weak: false,
  fullSlide: true,
  sharedRefrain: true,
};
const OLDER = ['wipe', 'push', 'zoom-dissolve'] as const;

/** What the hall draws for a change as long as `requestedMs`: its kind, its length, and how its words move. */
function hall(
  requested: TransitionKind,
  more: Partial<HallPolicy> = {},
  { native = false, kirtan = false, requestedMs = 800 } = {},
) {
  const policy = { ...HALL, ...more };
  const { kind, ms } = drawnSlideTransition({
    fading: true,
    requested,
    requestedMs,
    native,
    kirtan,
    policy,
  });
  const movement = drawnMovement31(requested, kind, native, { ...policy, kirtan });
  return { kind, ms, movement, words: wordsMove(kind, movement, kirtan) };
}

describe('a change the volunteer chose', () => {
  it('counts the 56 that were only ever a Fade: 44 play, three are held for their flash and nine for LIVE', () => {
    expect(WORD_MOVES31).toHaveLength(44);
    expect(FLASH_FADES31).toEqual(['crash-zoom', 'impact-cut', 'soft-flare']);
    expect([...CHIP_FADES31].sort()).toEqual([
      'barn-doors-v',
      'gl-curtain',
      'gl-noise',
      'gl-page',
      'gl-particles',
      'gl-pixel',
      'gl-ripple',
      'gl-swirl',
      'zoom-through',
    ]);
    expect(HELD_FADES31).toHaveLength(12);
    expect(new Set([...WORD_MOVES31, ...HELD_FADES31]).size).toBe(56);
  });

  it('plays as itself in the hall, at its own length', () => {
    for (const kind of WORD_MOVES31.filter((kind) => isAddedTransition(kind))) {
      const kirtan = kind === 'refrain-hold';
      expect(hall(kind, {}, { kirtan }), kind).toMatchObject({ kind, ms: 800, movement: 'bold' });
    }
    expect(OLDER.map((kind) => hall(kind))).toEqual([
      { kind: 'wipe', ms: 800, movement: 'bold', words: 'wipe' },
      { kind: 'push', ms: 800, movement: 'bold', words: 'push' },
      { kind: 'zoom-dissolve', ms: 800, movement: 'bold', words: 'zoom' },
    ]);
  });

  it('is drawn exactly as a Bold screen draws it: what was measured there holds here', () => {
    for (const kind of WORD_MOVES31)
      for (const kirtan of [false, true])
        expect(hall(kind, {}, { kirtan }), kind).toEqual(hall(kind, { movement: 'bold' }, { kirtan }));
  });

  it('is a Fade with reduced motion, on a weak computer and where slides are drawn as a lower third', () => {
    for (const more of [
      { prefersReducedMotion: true },
      { weak: true },
      { weak: true, gpuAvailable: false },
      { fullSlide: false },
    ])
      for (const kind of [...WORD_MOVES31, ...HELD_FADES31]) {
        const drawn = hall(kind, more);
        expect(drawn.movement, kind).toBe('calm');
        expect(drawn.words, kind).toBeNull();
        if (isAddedTransition(kind)) expect(drawn, kind).toMatchObject({ kind: 'dissolve', ms: 500 });
      }
  });

  it('is the same change, for as long, in LIVE, which draws no 3D or WebGL: so the nine that need them are held', () => {
    for (const kind of [...WORD_MOVES31, ...HELD_FADES31])
      for (const kirtan of [false, true])
        expect(hall(kind, { gpuAvailable: false }, { kirtan }), kind).toEqual(hall(kind, {}, { kirtan }));
    for (const kind of HELD_FADES31)
      expect(hall(kind), kind).toEqual({ kind: 'dissolve', ms: 500, movement: 'calm', words: null });
  });

  it('is the calm Fade, its words still, where its own drawing failed', () => {
    for (const { kind } of PHASE2_TRANSITIONS.filter((item) => WORD_MOVES31.includes(item.kind)))
      expect(hall(kind, { failedKinds: [kind] }), kind).toEqual({
        kind: 'dissolve',
        ms: 500,
        movement: 'calm',
        words: null,
      });
  });

  it('never brings a kirtan’s words word by word or letter by letter', () => {
    for (const kind of ['words', 'word-rise'] as const)
      expect(hall(kind, {}, { kirtan: true }).kind).toBe('line-cascade');
    for (const kind of ['words-drift', 'letters-rise'] as const)
      expect(hall(kind, {}, { kirtan: true }).kind).toBe('lines-settle');
    expect(hall('refrain-hold', { sharedRefrain: false }, { kirtan: true }).kind).toBe('focus-pull');
    // Word by word on any other slide is as it was: a Calm screen's own.
    expect(hall('words')).toEqual({ kind: 'words', ms: 800, movement: 'calm', words: 'words' });
  });

  it('is over in about a second, whatever was saved or paced; its usual pace is never cut', () => {
    expect(LONGEST_CHOSEN_MS31).toBe(1100);
    for (const kind of WORD_MOVES31)
      for (const requestedMs of [1500, 10_000])
        expect(hall(kind, {}, { requestedMs }).ms, kind).toBe(LONGEST_CHOSEN_MS31);
    for (const kind of WORD_MOVES31.filter((kind) => isAddedTransition(kind)))
      expect(hall(kind, {}, { requestedMs: 100 }).ms, kind).toBe(300);
    for (const { kind, durationMs } of CATALOGUE_TRANSITIONS.filter((t) => WORD_MOVES31.includes(t.kind)))
      expect(hall(kind, {}, { requestedMs: durationMs }).ms, kind).toBe(durationMs);
    // A kirtan's Word by word, drawn as Line cascade, too.
    expect(hall('words', {}, { kirtan: true, requestedMs: 5000 }).ms).toBe(LONGEST_CHOSEN_MS31);
  });
});

describe('what nobody chose here', () => {
  it('leaves a deck’s own changes to the deck', () => {
    for (const kind of OLDER)
      expect(hall(kind, {}, { native: true })).toEqual({ kind, ms: 800, movement: 'calm', words: null });
  });

  it('leaves the default Cut, the Fade and the kinds that always played on Calm as they were', () => {
    expect(CUT.kind).toBe('cut');
    for (const kind of TRANSITION_KINDS.filter((k) => !WORD_MOVES31.includes(k) && !HELD_FADES31.includes(k)))
      expect(playsAsChosen31(kind, HALL), kind).toBe(false);
    expect(hall('dissolve')).toEqual({ kind: 'dissolve', ms: 800, movement: 'calm', words: null });
  });

  it('leaves a Bold screen’s own rules alone', () => {
    for (const kind of TRANSITION_KINDS)
      expect(playsAsChosen31(kind, { ...HALL, movement: 'bold' })).toBe(false);
  });
});

describe('the light a change throws over the picture', () => {
  const LINEAR = (s: number) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  const FPS = 60;
  const EVERY_MS = 250;
  const size = { width: 1920, height: 1080 };

  /** How much of its own light a kind lays over the middle ninth of the screen at `p`: its shares, spread over it. */
  function lightOverMiddle(kind: TransitionKind, p: number, ms: number): number[] {
    const frame = catalogueFrame(kind, p, size, ms);
    const cells: number[] = [];
    for (let y = -165; y <= 165; y += 30)
      for (let x = -300; x <= 300; x += 40) {
        // Soft flare's gradient: 95 % in the middle to nothing at 60 % of the way to the corner, grown by its scale.
        const grown = Number(/scale\(([\d.]+)\)/u.exec(frame.light?.transform ?? '')?.[1] ?? 1);
        const reach = 0.6 * Math.hypot(size.width / 2, size.height / 2) * grown;
        const glow = (frame.light?.opacity ?? 0) * 0.95 * Math.max(0, 1 - Math.hypot(x, y) / reach);
        // Light sweep's band, 18 % of the screen wide, clear at both edges.
        const at = Number(/translateX\((-?[\d.]+)px\)/u.exec(frame.sweep?.transform ?? '')?.[1] ?? -9999);
        const across = (x + size.width / 2 - at) / (size.width * 0.18);
        const band = (frame.sweep?.opacity ?? 0) * Math.max(0, 1 - Math.abs(across - 0.5) * 2);
        cells.push(1 - (1 - frame.flash) * (1 - glow) * (1 - band));
      }
    return cells;
  }

  /** Four presses of Next in a second, between slides that look alike: only the change's own light moves. */
  function flashes(kind: TransitionKind, grey: number): number {
    const own = CATALOGUE_TRANSITIONS.find((t) => t.kind === kind)?.durationMs ?? 500;
    const ms = isPhase2Transition(kind) ? Math.max(300, own) : own;
    const series = Array.from({ length: FPS + 30 }, (_, i) => {
      const t = (i * 1000) / FPS;
      const press = Math.min(3, Math.floor(t / EVERY_MS));
      const shares = lightOverMiddle(kind, Math.min(1, (t - press * EVERY_MS) / ms), ms);
      return shares.reduce((sum, share) => sum + LINEAR(grey + (1 - grey) * share), 0) / shares.length;
    });
    return swings(series, FPS).worst;
  }

  it('is more than three flashes in a second for the three held for it, over a photo’s middle tones', () => {
    for (const kind of FLASH_FADES31) expect(flashes(kind, 0.45), kind).toBeGreaterThan(6);
  });

  it('is none at all for every change that plays, over a dark slide, a photo and a bright one', () => {
    for (const kind of WORD_MOVES31.filter((kind) => isAddedTransition(kind)))
      for (const grey of [0.1, 0.45, 0.8]) expect(flashes(kind, grey), kind).toBe(0);
  });
});
