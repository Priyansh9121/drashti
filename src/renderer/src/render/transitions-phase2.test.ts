import { describe, expect, it } from 'vitest';
import { TRANSITION_KINDS } from '../../../shared/model';
import { phase2UnitFrame, transitionPhase2Frame } from './transitions-phase2';
import { PHASE2_TRANSITIONS } from '../../../shared/phase2-transition-registry';

// Exact current review IDs. This independent list pins the approved batch and its order.
export const REVIEWED_PHASE2_IDS = [
  'dip-white',
  'dip-colour',
  'light-first',
  'soft-cut',
  'overlap-fade',
  'slide-up',
  'slide-down',
  'cover-below',
  'uncover-left',
  'slide-settle',
  'stack',
  'swing-in',
  'clock-wipe',
  'diagonal-wipe',
  'barn-doors-v',
  'circle-corner',
  'blinds',
  'dots-open',
  'diamond',
  'wipe-up',
  'corner-wipe',
  'glint-pass',
  'soft-flare',
  'lamp-bloom',
  'zoom-through',
  'step-back',
  'fold',
  'card-flip',
  'lines-settle',
  'words-drift',
  'letters-rise',
  'typewriter',
  'verse-by-verse',
  'gl-ripple',
  'gl-noise',
  'gl-curtain',
  'gl-page',
  'gl-particles',
  'gl-swirl',
  'gl-pixel',
] as const;
const size = { width: 1920, height: 1080 };

const frame = (kind: string, progress: number) => {
  const value = transitionPhase2Frame(kind, progress, size);
  expect(value, `${kind} has a real seeked frame`).toBeDefined();
  if (!value) throw new Error('The preceding assertion must reject an absent frame.');
  return value;
};

describe('the approved forty output transitions', () => {
  it.each(['ripple', 'noise', 'curtain', 'page', 'particles', 'swirl', 'pixel'])(
    'finishes each word shader by the legibility deadline while pictures keep dissolving: %s',
    (shader) => {
      expect(frame('gl-' + shader, 0).gpuProgress).toBe(0);
      const metadata = PHASE2_TRANSITIONS.find((item) => item.kind === 'gl-' + shader);
      if (!metadata) throw new Error('The shader must have its production duration');
      expect(frame('gl-' + shader, 0.3).gpuProgress).toBeCloseTo(
        Math.max(0.5, metadata.durationMs / 2000),
        12,
      );
      const deadline = frame('gl-' + shader, 0.6);
      expect(deadline.gpuProgress).toBe(1);
      expect(deadline.pictures.in).toBeLessThan(1);
      expect(deadline.pictures.out).toBeGreaterThan(0);
      expect(frame('gl-' + shader, 1).gpuProgress).toBe(1);
      expect(frame('fold', 0.3).gpuProgress).toBeUndefined();
    },
  );

  it.each(REVIEWED_PHASE2_IDS)('registers %s after all existing kinds', (kind) => {
    expect(TRANSITION_KINDS, kind).toContain(kind);
  });

  it('adds exactly the reviewed batch after the original 27, without replacing any kind', () => {
    expect(TRANSITION_KINDS.slice(27, 67)).toEqual(REVIEWED_PHASE2_IDS);
    expect(TRANSITION_KINDS.slice(67)).toEqual([
      'gold-dust',
      'photo-tunnel',
      'letter-portal',
      'line-drawing',
      'whirlwind',
      'curved-reveal',
      'liquid',
      'fluted-glass',
      'ink-in-water',
      'lens',
      'silk-curtain',
      'dawn',
    ]);
    expect(new Set(TRANSITION_KINDS).size).toBe(79);
  });

  it.each(REVIEWED_PHASE2_IDS)('seeks %s without moving or clipping the picture channel', (kind) => {
    for (const p of [0, 0.08, 0.21, 0.45, 0.6, 0.85, 1]) {
      const value = frame(kind, p);
      expect(value).toEqual(frame(kind, p));
      expect(value.pictures.in).toBeGreaterThanOrEqual(0);
      expect(value.pictures.in).toBeLessThanOrEqual(1);
      expect(value.pictures.in + value.pictures.out).toBeCloseTo(1, 12);
      expect(Object.keys(value.pictures).sort()).toEqual(['in', 'out']);
      for (const part of [value.words.in, value.words.out, value.ornaments.in, value.ornaments.out]) {
        expect(Number.isFinite(part.opacity)).toBe(true);
        expect(part.opacity).toBeGreaterThanOrEqual(0);
        expect(part.opacity).toBeLessThanOrEqual(1);
        expect(part.transform + part.clip + (part.mask ?? '')).not.toMatch(/NaN|Infinity|blur|filter/u);
      }
      expect(value.flash).toBe(0);
    }
    const done = frame(kind, 1);
    expect(done.pictures).toEqual({ in: 1, out: 0 });
    expect(done.words.in).toMatchObject({ opacity: 1, transform: '', clip: '' });
    expect(done.words.out.opacity).toBe(0);
    expect(done.ornaments.in).toMatchObject({ opacity: 1, transform: '', clip: '' });
    expect(done.light?.opacity ?? 0).toBe(0);
  });

  it.each(REVIEWED_PHASE2_IDS)('has the incoming words settled by 60 percent for %s', (kind) => {
    const readable = frame(kind, 0.6);
    expect(readable.words.in).toMatchObject({ opacity: 1, transform: '', clip: '' });
    expect(readable.words.in.mask ?? '').toBe('');
    expect(readable.words.out.opacity).toBe(0);
    for (const count of [1, 4, 200])
      for (const index of [0, count - 1])
        expect(phase2UnitFrame(kind, 'in', 0.6, index, count, size)).toMatchObject({
          opacity: 1,
          transform: '',
          clip: '',
        });
  });

  it('clamps seek inputs, returns fresh values and refuses kinds outside the approved batch', () => {
    for (const kind of REVIEWED_PHASE2_IDS) {
      expect(frame(kind, -10)).toEqual(frame(kind, 0));
      expect(frame(kind, Number.NaN)).toEqual(frame(kind, 0));
      expect(frame(kind, Number.POSITIVE_INFINITY)).toEqual(frame(kind, 1));
      expect(frame(kind, 2)).toEqual(frame(kind, 1));
      const a = frame(kind, 0.21);
      const b = frame(kind, 0.21);
      a.words.in.opacity = 0.1234;
      expect(b).toEqual(frame(kind, 0.21));
    }
    expect(transitionPhase2Frame('unknown-effect', 0.5, size)).toBeUndefined();
    expect(transitionPhase2Frame('whip-pan', 0.5, size)).toBeUndefined();
  });

  it('retains the other reveal geometries and seven shaders while replacing the approved variants structurally', () => {
    expect(frame('clock-wipe', 0.21).words.in.clip).toMatch(/^polygon\(/u);
    const shutters = frame('barn-doors-v', 0.21);
    expect(shutters.words.in.clip).toBe('');
    expect(shutters.rework?.scene).toBe('depth-shutters');
    expect(
      shutters.rework?.commands.map((node) => [
        node.primitive,
        node.attributes['depth'],
        node.attributes['hinge'],
      ]),
    ).toEqual([
      ['extruded-quad', 18, 'left'],
      ['extruded-quad', 24, 'right'],
    ]);
    expect(frame('circle-corner', 0.21).words.in.clip).toMatch(/^polygon\(evenodd,/u);
    expect(frame('blinds', 0.21).words.in.mask).toMatch(/^repeating-linear-gradient\(/u);
    expect(frame('dots-open', 0.21).words.in.mask).toMatch(/^radial-gradient\(/u);
    const zipper = frame('uncover-left', 0.21);
    expect(zipper.outgoingAbove).toBeUndefined();
    expect(zipper.rework?.commands.filter((node) => node.id.startsWith('zipper-tooth-'))).toHaveLength(8);
    expect(zipper.rework?.commands.filter((node) => node.id.startsWith('zipper-spine-'))).toHaveLength(8);
    for (const shader of ['ripple', 'noise', 'curtain', 'page', 'particles', 'swirl', 'pixel'])
      expect(frame('gl-' + shader, 0.21).gpu).toBe(shader);
  });

  it('stages lines, words and graphemes without changing their layout or reversing the unit order', () => {
    for (const [kind, unit] of [
      ['light-first', 'line'],
      ['lines-settle', 'line'],
      ['words-drift', 'word'],
      ['letters-rise', 'grapheme'],
      ['typewriter', 'grapheme'],
      ['verse-by-verse', 'line'],
    ] as const) {
      expect(frame(kind, 0.21).unit).toBe(unit);
      const first = phase2UnitFrame(kind, 'in', 0.21, 0, 12, size);
      const last = phase2UnitFrame(kind, 'in', 0.21, 11, 12, size);
      expect(first.opacity).toBeGreaterThanOrEqual(last.opacity);
      expect(phase2UnitFrame(kind, 'out', 1, 11, 12, size).opacity).toBe(0);
    }
  });
});
