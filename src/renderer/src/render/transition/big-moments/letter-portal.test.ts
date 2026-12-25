import { expect, it } from 'vitest';
import {
  portalShape30,
  portalPose30,
  portalContours30,
  portalCoverageZoom30,
  portalMelt30,
  portalPale30,
} from './letter-portal';
import { luminance } from '../../../../../shared/stream/flash';
import { drawsWholeSlides, isHallMove } from '../../../../../shared/slides/hall-moves';
import { PHASE2_TRANSITIONS } from '../../../../../shared/decks/phase2-transition-registry';
import { resolveTransitionKind } from '../catalogue-motion';
import effects from '../TransitionShaderEffects.tsx?raw';
const image = (solid: (x: number, y: number) => boolean) => {
  const data = new Uint8ClampedArray(12 * 12 * 4);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if (solid(x, y)) data[(y * 12 + x) * 4 + 3] = 255;
  return { data, width: 12, height: 12 };
};
it('selects the largest actual closed hole in the outgoing shaped words', () => {
  const shape = portalShape30(
    image((x, y) => x >= 2 && x <= 9 && y >= 2 && y <= 9 && (x === 2 || x === 9 || y === 2 || y === 9)),
  );
  expect(shape.mode).toBe('hole');
  expect(shape.radius).toBeGreaterThan(1);
  expect(shape.x).toBeGreaterThan(0.3);
  expect(shape.x).toBeLessThan(0.7);
  expect(shape.y).toBeGreaterThan(0.3);
  expect(shape.y).toBeLessThan(0.7);
  expect([...shape.data].filter((_, i) => i % 4 === 3).filter((a) => a > 0)).toHaveLength(36);
});
it('uses a real widest stroke where there is no enclosed hole, and the middle only without words', () => {
  const stroke = portalShape30(image((x, y) => y === 3 && x >= 1 && x <= 7));
  expect(stroke.mode).toBe('stroke');
  expect(stroke.y).toBeLessThan(0.4);
  const empty = portalShape30(image(() => false));
  expect(empty.mode).toBe('middle');
  expect(empty.x).toBe(0.5);
  expect(empty.y).toBe(0.5);
});
it('zooms toward that letter with fixed caller storage, a pure seek and exact settled scene', () => {
  const shape = portalShape30(image((x, y) => y === 3 && x >= 1 && x <= 7)),
    pose = new Float32Array(7);
  expect(portalPose30(shape, 0, 1920, 1080, pose)).toBe(pose);
  expect(pose[2]).toBeGreaterThan(0);
  expect(pose[4]).toBe(1);
  portalPose30(shape, 0.5, 1920, 1080, pose);
  const middle = [...pose];
  expect(pose[2]).toBeGreaterThan(1);
  expect(pose[4]).toBeGreaterThan(1);
  portalPose30(shape, 1, 1920, 1080, pose);
  expect((pose[2] ?? 0) * shape.radius).toBeGreaterThan(Math.hypot(1920, 1080));
  portalPose30(shape, 0, 1920, 1080, pose);
  portalPose30(shape, 0.5, 1920, 1080, pose);
  expect([...pose]).toEqual(middle);
  expect([...pose].every(Number.isFinite)).toBe(true);
});
it('adds1500ms Through a letter while preserving the comfort and failure paths', () => {
  expect(PHASE2_TRANSITIONS[42]).toMatchObject({
    kind: 'letter-portal',
    durationMs: 1500,
    name: 'Through a letter',
  });
  for (const policy of [
    { gpuAvailable: false },
    { prefersReducedMotion: true },
    { failedKinds: ['letter-portal'] as const },
  ])
    expect(resolveTransitionKind('letter-portal', { movement: 'calm', ...policy })).toBe('dissolve');
  expect(resolveTransitionKind('letter-portal', { movement: 'calm', gpuAvailable: true })).toBe(
    'letter-portal',
  );
});

it('builds closed native contours for a smooth vector mask instead of enlarging bitmap pixels', () => {
  const shape = portalShape30(
    image((x, y) => x >= 2 && x <= 9 && y >= 2 && y <= 9 && (x === 2 || x === 9 || y === 2 || y === 9)),
  );
  const loops = portalContours30(shape);
  expect(loops).toHaveLength(1);
  for (const loop of loops) {
    expect(loop.length).toBeGreaterThanOrEqual(8);
    for (let i = 0; i < loop.length; i += 2) {
      expect(loop[i]).toBeGreaterThanOrEqual(0);
      expect(loop[i]).toBeLessThanOrEqual(shape.width);
      expect(loop[i + 1]).toBeGreaterThanOrEqual(0);
      expect(loop[i + 1]).toBeLessThanOrEqual(shape.height);
    }
  }
});

it('keeps the real outgoing scene and its letter on one continuous ease-in/out zoom, without a90% cut', () => {
  const shape = portalShape30(
    image((x, y) => x >= 2 && x <= 9 && y >= 2 && y <= 9 && (x === 2 || x === 9 || y === 2 || y === 9)),
  );
  const pose = new Float32Array(7);
  let previous = 0;
  for (let i = 0; i <= 100; i++) {
    portalPose30(shape, i / 100, 1920, 1080, pose);
    expect(pose[4]).toBeGreaterThanOrEqual(previous);
    previous = pose[4] ?? 0;
    expect(pose[2]).toBeCloseTo((1920 / shape.sourceWidth) * (pose[4] ?? 0), 2);
    expect([...pose].every(Number.isFinite)).toBe(true);
  }
});

it('does not complete the opening at1200ms; reaches only its actual mask coverage at1500ms', () => {
  const shape = portalShape30(
      image((x, y) => x >= 2 && x <= 9 && y >= 2 && y <= 9 && (x === 2 || x === 9 || y === 2 || y === 9)),
    ),
    pose = new Float32Array(7);
  const needed = portalCoverageZoom30(shape);
  portalPose30(shape, 1200 / 1500, 1920, 1080, pose);
  expect(pose[4]).toBeLessThan(needed);
  portalPose30(shape, 1, 1920, 1080, pose);
  expect(pose[4]).toBeGreaterThanOrEqual(needed * 0.99999);
  expect(pose[4]).toBeLessThan(needed * 1.002);
});
it('keeps native antialias coverage around the selected inner curve instead of thresholding it into square steps', () => {
  const shaped = image(
    (x, y) => x >= 2 && x <= 9 && y >= 2 && y <= 9 && (x === 2 || x === 9 || y === 2 || y === 9),
  );
  for (let x = 3; x <= 8; x++) shaped.data[(3 * 12 + x) * 4 + 3] = 127;
  const shape = portalShape30(shaped);
  expect([...shape.data].some((v, i) => i % 4 === 3 && v > 0 && v < 255)).toBe(true);
});

it('starts from the slide exactly as it was, its words pale before they are big enough to flash past', () => {
  // White, a mid blue, a red; navy and black, where words as pale as that would leave the hall an empty screen.
  for (const [light, most] of [
    [255, 0.88],
    [120, 0.88],
    [46, 0.781],
    [0, 0.77],
  ] as const) {
    const pale = portalPale30(light);
    expect(pale).toBeCloseTo(most, 12);
    expect([1, 1.1, 1.2].map((scale) => portalMelt30(scale, pale))).toEqual([0, 0, 0]);
    let before = 0;
    for (let scale = 1; scale < 60; scale *= 1.1) {
      expect(portalMelt30(scale, pale)).toBeGreaterThanOrEqual(before);
      before = portalMelt30(scale, pale);
    }
    for (const scale of [3, 20, 1e6]) expect(portalMelt30(scale, pale)).toBeCloseTo(most, 12);
  }
  // White words on any grey up to 140: never a tenth of full light from their ground, which is what a flash is.
  for (let grey = 0; grey <= 140; grey++) {
    const pale = portalPale30(grey),
      letter = 255 * (1 - pale) + grey * pale;
    expect(luminance(letter, letter, letter) - luminance(grey, grey, grey)).toBeLessThan(0.085);
  }
  // Cream words on navy: still seen there.
  expect(212 * (1 - portalPale30(46)) + 46 * portalPale30(46)).toBeGreaterThan(80);
  // They pale into their slide's own ground, so it is taken too.
  expect(effects).toMatch(
    /whole && !isHallMove\(shader\) && shader !== 'universes'\s*\? \{[^?]*\? \{\} : \{[^}]*\}\),\s*outgoingBackground: \(\) => roots\(\[outgoingPictures\]\)/u,
  );
  expect([drawsWholeSlides('letter-portal'), isHallMove('letter-portal')]).toEqual([true, false]);
});
