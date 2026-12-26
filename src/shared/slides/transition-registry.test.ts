import { describe, expect, it } from 'vitest';
import { type Transition, TRANSITION_KINDS, TRANSITION_NAMES } from './model';
import { transitionSchema } from './model-schema';
import { REPEAT_TRANSITIONS, repeatSettingsSchema } from '../playlists/repeat';
import { isPhase2Transition } from '../decks/phase2-transition-registry';
import { asPressed, CHIP_MOVES, drawnLength, WORD_MOVES31 } from './transition-registry';

const legacyNames = {
  cut: 'Cut',
  dissolve: 'Fade',
  'fade-black': 'Fade through black',
  slide: 'Slide',
  zoom: 'Slow zoom',
  wipe: 'Wipe',
  push: 'Push',
  'zoom-dissolve': 'Zoom',
  lines: 'Line by line',
  words: 'Word by word',
} as const;

const additions = {
  'focus-pull': 'Focus pull',
  'line-cascade': 'Line cascade',
  'word-rise': 'Word rise',
  'refrain-hold': 'Refrain hold',
  iris: 'Iris',
  doors: 'Doors (Dwaar)',
  'light-sweep': 'Light sweep',
  'push-in': 'Push-in',
  'pull-out': 'Pull-out',
  'crane-up': 'Crane up',
  'parallax-truck': 'Parallax truck',
  'whip-pan': 'Whip pan',
  orbit: 'Orbit (2.5D)',
  'dolly-zoom': 'Dolly zoom (vertigo)',
  'speed-line-wipe': 'Speed-line wipe',
  'crash-zoom': 'Crash zoom',
  'impact-cut': 'Impact cut',
} as const;

const catalogueMoves = [
  'focus-pull',
  'line-cascade',
  'word-rise',
  'refrain-hold',
  'iris',
  'doors',
  'light-sweep',
  'push-in',
  'pull-out',
  'crane-up',
  'parallax-truck',
  'whip-pan',
  'orbit',
  'dolly-zoom',
  'speed-line-wipe',
  'crash-zoom',
  'impact-cut',
];

describe('the slide transition registry', () => {
  it('keeps every saved identifier and operator name, in its original order', () => {
    expect(TRANSITION_KINDS.slice(0, Object.keys(legacyNames).length)).toEqual(Object.keys(legacyNames));
    for (const [kind, name] of Object.entries(legacyNames))
      expect((TRANSITION_NAMES as Readonly<Record<string, string>>)[kind], kind).toBe(name);
  });

  it('retains the original 27 catalogue kinds once and in order before the approved phase-2 batch', () => {
    expect(TRANSITION_KINDS.slice(0, 27)).toEqual([...Object.keys(legacyNames), ...Object.keys(additions)]);
    expect(new Set(TRANSITION_KINDS.slice(0, 27)).size).toBe(27);
  });

  it.each(Object.entries(additions))(
    'round-trips %s in slides and Repeat Slides with its name',
    (kind, name) => {
      const transition = { kind, durationMs: 700 };
      expect(transitionSchema.safeParse(transition)).toMatchObject({ success: true, data: transition });
      expect(repeatSettingsSchema.safeParse({ secondsEach: 15, transition })).toMatchObject({
        success: true,
        data: { secondsEach: 15, transition },
      });
      expect((TRANSITION_NAMES as Readonly<Record<string, string>>)[kind]).toBe(name);
      expect(REPEAT_TRANSITIONS).toContain(kind);
    },
  );

  it('plays the three alpha28 kinds and the approved kept17 where they are chosen', () => {
    expect(WORD_MOVES31.filter((kind) => !isPhase2Transition(kind))).toEqual([
      'wipe',
      'push',
      'zoom-dissolve',
      ...catalogueMoves,
    ]);
    expect(CHIP_MOVES.every((kind) => isPhase2Transition(kind) && WORD_MOVES31.includes(kind))).toBe(true);
  });

  it('counts a deck’s own change for as long as the deck gives it, and a chosen one as long as the hall draws it', () => {
    const wipe = { kind: 'wipe', durationMs: 2000 } as const;
    const own = { ...wipe, deckEffect: 'wipe' } as const;
    expect([drawnLength(wipe), drawnLength(own)]).toEqual([1100, 2000]);
    const lens = { kind: 'lens', durationMs: 900 } as const;
    const comes = (transition: Transition, kirtan = false) =>
      asPressed(lens, 1500, { shownAt: 0, transition, slide: { kirtan } })?.kind;
    expect([comes(wipe), comes(own)]).toEqual(['lens', 'dissolve']);
    // A kirtan's Word by word is drawn as Line cascade, which is one of them.
    const words = { kind: 'words', durationMs: 2000 } as const;
    expect([drawnLength(words), drawnLength(words, true)]).toEqual([2000, 1100]);
    expect([comes(words), comes(words, true)]).toEqual(['dissolve', 'lens']);
  });

  it('keeps every picker kind parseable and refuses invalid kinds and lengths', () => {
    expect(REPEAT_TRANSITIONS[0]).toBe('dissolve');
    expect(new Set(REPEAT_TRANSITIONS)).toEqual(new Set(TRANSITION_KINDS));
    for (const kind of TRANSITION_KINDS)
      expect(transitionSchema.safeParse({ kind, durationMs: 500 }).success, kind).toBe(true);
    for (const kind of ['placeholder-transition', '', 4, null])
      expect(transitionSchema.safeParse({ kind, durationMs: 500 }).success).toBe(false);
    for (const durationMs of [-1, 0.5, 10_001, Number.POSITIVE_INFINITY])
      expect(transitionSchema.safeParse({ kind: 'focus-pull', durationMs }).success).toBe(false);
    expect(
      repeatSettingsSchema.safeParse({
        secondsEach: 3,
        transition: { kind: 'focus-pull', durationMs: 1600 },
      }).success,
    ).toBe(false);
  });
});
