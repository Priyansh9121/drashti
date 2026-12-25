import { describe, expect, it } from 'vitest';
import type { TransitionKind } from '../../../../shared/slides/model';
import { TRANSITION_KINDS } from '../../../../shared/slides/model';
import type { Size } from '../../../../shared/screens/scaling';
import { CATALOGUE_TRANSITIONS } from '../../../../shared/slides/transition-registry';
import { resolveTransitionKind } from './catalogue-motion';
import type { PartFrame, TransitionPartsFrame } from './transition-parts';
import { transitionBFrame } from './transitions-b';

const SIZE = { width: 1920, height: 1080 };
const OWNED = [
  ['pull-out', 760],
  ['crane-up', 960],
  ['parallax-truck', 820],
  ['whip-pan', 620],
  ['orbit', 880],
  ['dolly-zoom', 1050],
  ['speed-line-wipe', 630],
  ['crash-zoom', 420],
  ['impact-cut', 300],
] as const satisfies readonly (readonly [TransitionKind, number])[];

function sample(kind: TransitionKind, progress: number, size: Size = SIZE): TransitionPartsFrame {
  const frame = transitionBFrame(kind, progress, size);
  expect(frame, `${kind} has a deterministic T10–T18 frame`).toBeDefined();
  if (!frame) throw new Error(`Missing ${kind} frame`);
  return frame;
}

const visible: PartFrame = { opacity: 1, transform: '', clip: '' };
const hidden: PartFrame = { opacity: 0, transform: '', clip: '' };

describe.each(OWNED)('%s catalogue frames', (kind, durationMs) => {
  it('uses the agreed catalogue duration and leaves the designed slide settled at the end', () => {
    expect(CATALOGUE_TRANSITIONS.find((entry) => entry.kind === kind)?.durationMs).toBe(durationMs);
    const end = sample(kind, 1);
    expect(end.pictures).toEqual({ in: 1, out: 0 });
    expect(end.words).toEqual({ in: visible, out: hidden });
    expect(end.ornaments).toEqual({ in: visible, out: hidden });
    expect(end.lines.every((line) => line.opacity === 0)).toBe(true);
    expect(end.flash).toBe(0);
    expect(end.sweep).toBeUndefined();
    expect(end.outgoingCopies).toBeUndefined();
  });

  it('clamps seeks and returns the same frame after seeking backwards or past the end', () => {
    expect(sample(kind, -1)).toEqual(sample(kind, 0));
    expect(sample(kind, Number.NaN)).toEqual(sample(kind, 0));
    expect(sample(kind, 2)).toEqual(sample(kind, 1));
    const expected = sample(kind, 0.37);
    for (const progress of [1, 0, 0.89, 0.14, 0.37]) sample(kind, progress);
    expect(sample(kind, 0.37)).toEqual(expected);
    const changed = sample(kind, 0.37);
    changed.words.in.opacity = -100;
    changed.ornaments.out.transform = 'changed';
    const line = changed.lines[0];
    if (line) line.x = -100_000;
    expect(sample(kind, 0.37)).toEqual(expected);
  });

  it('only dissolves pictures, with complementary opacity even during a wipe or impact cut', () => {
    expect(sample(kind, 0).pictures).toEqual({ in: 0, out: 1 });
    let previous = 0;
    for (let step = 0; step <= 40; step++) {
      const frame = sample(kind, step / 40);
      expect(Object.keys(frame.pictures).sort()).toEqual(['in', 'out']);
      expect(frame.pictures.in + frame.pictures.out).toBeCloseTo(1, 12);
      expect(frame.pictures.in).toBeGreaterThanOrEqual(previous);
      expect(frame.pictures.in).toBeLessThanOrEqual(1);
      previous = frame.pictures.in;
      for (const part of [frame.words.in, frame.words.out, frame.ornaments.in, frame.ornaments.out]) {
        expect(part.opacity).toBeGreaterThanOrEqual(0);
        expect(part.opacity).toBeLessThanOrEqual(1);
        expect(part.transform).not.toMatch(/NaN|Infinity|blur|filter|mask|perspective|rotate/u);
        expect(part.clip === '' || /^inset\([\d.%\s]+\)$/u.test(part.clip)).toBe(true);
      }
      expect(frame.flash).toBeGreaterThanOrEqual(0);
      expect(frame.flash).toBeLessThanOrEqual(0.16);
    }
  });

  it('plays where it is chosen, and takes the local reduced preference, independent of operator comfort', () => {
    for (const interfaceMotion of ['lively', 'calm', 'off']) {
      const bold = { movement: 'bold' as const, interfaceMotion };
      const calm = { movement: 'calm' as const, interfaceMotion };
      const reduced = { ...bold, prefersReducedMotion: true };
      expect(resolveTransitionKind(kind, bold)).toBe(kind);
      // alpha.31: chosen, it plays on a Calm screen too.
      expect(resolveTransitionKind(kind, calm)).toBe(kind);
      expect(resolveTransitionKind(kind, reduced)).toBe('dissolve');
    }
  });
});

describe('T10–T18 camera vocabulary moves words and ornaments at separate depths', () => {
  it('T10 pulls new words from 112% and their ornament from 105%, shrinking the outgoing parts', () => {
    expect(sample('pull-out', 140 / 760).words.in).toEqual({
      opacity: 0,
      transform: 'scale(1.12)',
      clip: '',
    });
    expect(sample('pull-out', 100 / 760).ornaments.in.transform).toBe('scale(1.05)');
    expect(sample('pull-out', 380 / 760).words.out).toEqual({
      opacity: 0,
      transform: 'scale(0.9)',
      clip: '',
    });
    expect(sample('pull-out', 460 / 760).ornaments.out.transform).toBe('scale(0.96)');
  });

  it('T11 cranes words through 20% of canvas height and ornaments through 5%', () => {
    expect(sample('crane-up', 200 / 960).words.in.transform).toBe('translateY(216px)');
    expect(sample('crane-up', 140 / 960).ornaments.in.transform).toBe('translateY(54px)');
    expect(sample('crane-up', 520 / 960).words.out.transform).toBe('translateY(-172.8px)');
    expect(sample('crane-up', 560 / 960).ornaments.out.transform).toBe('translateY(-54px)');
    expect(sample('crane-up', 200 / 960, { width: 3840, height: 2160 }).words.in.transform).toBe(
      'translateY(432px)',
    );
  });

  it('T12 trucks words through 14% of width and ornaments through 5%', () => {
    expect(sample('parallax-truck', 120 / 820).words.in.transform).toBe('translateX(268.8px)');
    expect(sample('parallax-truck', 80 / 820).ornaments.in.transform).toBe('translateX(96px)');
    expect(sample('parallax-truck', 520 / 820).words.out.transform).toBe('translateX(-268.8px)');
    expect(sample('parallax-truck', 560 / 820).ornaments.out.transform).toBe('translateX(-96px)');
  });

  it('T13 leaves in 240ms and lands new words with the specified exponential settle', () => {
    expect(sample('whip-pan', 180 / 620).words.in).toEqual({
      opacity: 0,
      transform: 'translateX(768px)',
      clip: '',
    });
    expect(sample('whip-pan', 240 / 620).words.out).toEqual({
      opacity: 0,
      transform: 'translateX(-768px)',
      clip: '',
    });
    const halfway = sample('whip-pan', 390 / 620).words.in;
    expect(halfway.transform).toBe('translateX(24px)');
    expect(halfway.opacity).toBe(0.96875);
    expect(sample('whip-pan', 200 / 620).ornaments.in.transform).toBe('translateX(230.4px)');
  });

  it('T14 squashes the words horizontally and counter-moves the ornament', () => {
    expect(sample('orbit', 160 / 880).words.in.transform).toBe('translateX(307.2px) scaleX(0.78)');
    expect(sample('orbit', 120 / 880).ornaments.in.transform).toBe('translateX(-115.2px)');
    expect(sample('orbit', 480 / 880).words.out.transform).toBe('translateX(-307.2px) scaleX(0.78)');
    expect(sample('orbit', 520 / 880).ornaments.out.transform).toBe('translateX(115.2px)');
  });

  it('T15 zooms the new ornament from 130% while its words arrive from 86%', () => {
    expect(sample('dolly-zoom', 100 / 1050).ornaments.in.transform).toBe('scale(1.3)');
    expect(sample('dolly-zoom', 150 / 1050).words.in.transform).toBe('scale(0.86)');
    expect(sample('dolly-zoom', 500 / 1050).words.out.transform).toBe('scale(0.9)');
    expect(sample('dolly-zoom', 600 / 1050).ornaments.out.transform).toBe('scale(1.25)');
  });

  it('T16 reveals only words and ornaments with a rectangular clip, never the pictures', () => {
    const first = sample('speed-line-wipe', 0);
    expect(first.words.in).toEqual({
      opacity: 1,
      transform: 'translateX(-57.6px)',
      clip: 'inset(0% 100% 0% 0%)',
    });
    expect(first.ornaments.in.clip).toBe('inset(0% 100% 0% 0%)');
    const middle = sample('speed-line-wipe', 0.5);
    expect(middle.words.out).toMatchObject({ opacity: 1, transform: '' });
    expect(middle.words.out.clip).toMatch(/^inset\(0% 0% 0% [\d.]+%\)$/u);
    expect(middle.ornaments.out.clip).toBe(middle.words.out.clip);
    const incomingRight = Number(/^inset\(0% ([\d.]+)%/u.exec(middle.words.in.clip)?.[1]);
    const outgoingLeft = Number(/ ([\d.]+)%\)$/u.exec(middle.words.out.clip)?.[1]);
    expect(incomingRight).toBeGreaterThan(0);
    expect(outgoingLeft).toBeGreaterThan(0);
    expect(incomingRight + outgoingLeft).toBeCloseTo(100, 8);
    expect(middle.words.in.opacity).toBe(1);
    expect(middle.pictures.in).toBeGreaterThan(0);
    expect(middle.pictures.in).toBeLessThan(1);
    expect(sample('speed-line-wipe', 560 / 630).words.in.clip).toBe('');
    expect(sample('speed-line-wipe', 620 / 630).words.in.transform).toBe('');
  });

  it('T17 slams words from 180%, throws one soft light, and falls back to Line cascade on a kirtan', () => {
    expect(sample('crash-zoom', 60 / 420).words.in).toEqual({
      opacity: 0,
      transform: 'scale(1.8)',
      clip: '',
    });
    expect(sample('crash-zoom', 60 / 420).ornaments.in.transform).toBe('scale(1.25)');
    expect(sample('crash-zoom', 190 / 420).flash).toBeCloseTo(0.16, 12);
    expect(resolveTransitionKind('crash-zoom', { movement: 'bold', kirtan: true })).toBe('line-cascade');
  });

  it('T18 cuts words on frame zero with a 105% settle and a small shake while pictures still dissolve', () => {
    const first = sample('impact-cut', 0);
    expect(first.words.in).toEqual({ opacity: 1, transform: 'scale(1.05)', clip: '' });
    expect(first.words.out).toEqual(hidden);
    expect(first.ornaments.in.transform).toBe('scale(1.02)');
    expect(first.ornaments.out).toEqual(hidden);
    expect(first.pictures).toEqual({ in: 0, out: 1 });
    expect(sample('impact-cut', 1 / 300).flash).toBeCloseTo(0.16, 12);
    // The shake: both ways, never more than a hundredth of the height, and still by the time it can be read.
    const across = Array.from({ length: 301 }, (_, ms) =>
      Number(/translate\((-?[\d.e-]+)px/u.exec(sample('impact-cut', ms / 300).words.in.transform)?.[1] ?? 0),
    );
    expect(Math.max(...across)).toBeGreaterThan(5);
    expect(Math.min(...across)).toBeLessThan(-2);
    expect(Math.max(...across.map(Math.abs))).toBeLessThan(10.8);
    expect(Math.max(...across.slice(240).map(Math.abs))).toBeLessThan(0.6);
  });
});

describe('flat transition effects', () => {
  it.each([
    ['whip-pan', 9, 620, 345.6],
    ['speed-line-wipe', 12, 630, 403.2],
  ] as const)('%s uses a stable sheaf of %i axis-aligned rectangles', (kind, count, ms, firstWidth) => {
    const first = sample(kind, 0).lines;
    expect(first).toHaveLength(count);
    expect(new Set(first.map((line) => line.id)).size).toBe(count);
    expect(first[0]?.width).toBeCloseTo(firstWidth, 8);
    expect(first[0]?.y).toBeCloseTo(129.6, 8);
    expect(first[0]?.height).toBe(3);
    const geometry = (lines: TransitionPartsFrame['lines']) =>
      lines.map(({ id, y, width, height }) => ({ id, y, width, height }));
    const early = sample(kind, 130 / ms).lines;
    const late = sample(kind, 230 / ms).lines;
    expect(geometry(early)).toEqual(geometry(first));
    expect(geometry(late)).toEqual(geometry(first));
    expect(early.some((line) => line.opacity > 0)).toBe(true);
    expect(late.some((line) => line.opacity > 0)).toBe(true);
    for (const line of [...first, ...early, ...late]) {
      expect([line.x, line.y, line.width, line.height, line.opacity].every(Number.isFinite)).toBe(true);
      expect(line.width).toBeGreaterThan(0);
      expect(line.height === 1.5 || line.height === 3).toBe(true);
    }
    const from = early[0]?.x ?? 0;
    const to = late[0]?.x ?? 0;
    expect(kind === 'whip-pan' ? to < from : to > from).toBe(true);
    expect(sample(kind, 1).lines.every((line) => line.opacity === 0)).toBe(true);
  });

  it.each([
    ['crash-zoom', 420, 0.16],
    ['impact-cut', 300, 0.16],
  ] as const)('%s throws its light once, for at most 160ms at catalogue pace', (kind, duration, peak) => {
    let segments = 0;
    let lit = 0;
    let previous = false;
    let maximum = 0;
    for (let ms = 0; ms <= duration; ms++) {
      const flash = sample(kind, ms / duration).flash;
      expect(flash).toBeGreaterThanOrEqual(0);
      expect(flash).toBeLessThanOrEqual(peak);
      const active = flash > 0;
      if (active && !previous) segments++;
      if (active) lit++;
      maximum = Math.max(maximum, flash);
      previous = active;
    }
    expect(segments).toBe(1);
    expect(lit).toBeLessThanOrEqual(160);
    expect(maximum).toBeCloseTo(peak, 12);
  });

  it('leaves all legacy and T1–T9 kinds to their own dispatcher', () => {
    const kinds = new Set<TransitionKind>(OWNED.map(([kind]) => kind));
    for (const kind of TRANSITION_KINDS)
      if (!kinds.has(kind)) expect(transitionBFrame(kind, 0.5, SIZE)).toBeUndefined();
  });
});
