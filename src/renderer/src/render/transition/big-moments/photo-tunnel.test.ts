import { expect, it, vi } from 'vitest';
import { createPhotoTunnelBackend30, photoTunnelPose30 } from './photo-tunnel';
import {
  PHASE2_TRANSITIONS,
  phase2TransitionPace,
} from '../../../../../shared/decks/phase2-transition-registry';
import { resolveTransitionKind } from '../catalogue-motion';
import { transitionPhase2Frame } from '../transitions-phase2';
it('adds the reviewed Photo tunnel without changing the default or a previous slot', () => {
  expect(PHASE2_TRANSITIONS[41]).toMatchObject({
    kind: 'photo-tunnel',
    family: 'Big moments',
    durationMs: 1400,
    tier: 'max',
  });
  expect(phase2TransitionPace('photo-tunnel', 'steady')).toBe(1400);
  expect(PHASE2_TRANSITIONS[40].kind).toBe('gold-dust');
});
it('flies only the outgoing picture to its side and brings the next from the far end, straight at rest', () => {
  const pose = new Float32Array(12);
  expect(photoTunnelPose30(0, pose)).toBe(pose);
  expect([...pose.slice(0, 6)]).toEqual([0.5, 0.5, 1, 1, 0, 1]);
  photoTunnelPose30(0.5, pose);
  expect(pose[0]).toBeLessThan(0.5);
  expect(pose[2]).toBeGreaterThan(1);
  expect(pose[8]).toBeGreaterThan(0.1);
  expect(pose[8]).toBeLessThan(1);
  expect(pose[4]).toBeGreaterThan(0);
  photoTunnelPose30(1, pose);
  expect([...pose.slice(6)]).toEqual([0.5, 0.5, 1, 1, 0, 1]);
  expect(pose[5]).toBe(0);
});
it('is a pure seek with fixed storage and no retained animation history', () => {
  const pose = new Float32Array(12);
  photoTunnelPose30(0.45, pose);
  const half = [...pose];
  photoTunnelPose30(1, pose);
  photoTunnelPose30(0, pose);
  photoTunnelPose30(0.45, pose);
  expect([...pose]).toEqual(half);
  for (const p of [0, 0.1, 0.5, 0.9, 1])
    expect([...photoTunnelPose30(p, pose)].every(Number.isFinite)).toBe(true);
});
it('uses existing Max/reduced/failure Fade and keeps real words readable by600ms', () => {
  for (const policy of [
    { gpuAvailable: false },
    { prefersReducedMotion: true },
    { failedKinds: ['photo-tunnel'] as const },
  ])
    expect(resolveTransitionKind('photo-tunnel', { movement: 'calm', ...policy })).toBe('dissolve');
  expect(resolveTransitionKind('photo-tunnel', { movement: 'calm', gpuAvailable: true })).toBe(
    'photo-tunnel',
  );
  const size = { width: 1920, height: 1080 };
  expect(transitionPhase2Frame('photo-tunnel', 600 / 1400, size, 1400)?.words.in).toMatchObject({
    opacity: 1,
    transform: '',
    clip: '',
  });
  expect(transitionPhase2Frame('photo-tunnel', 1, size, 1400)?.pictures).toEqual({ in: 1, out: 0 });
});

it('maps every incoming strip one-to-one at rest instead of widening glyphs across seams', () => {
  const drawImage = vi.fn();
  const context = {
    isContextLost: vi.fn(() => false),
    clearRect: vi.fn(),
    drawImage,
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    clip: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    stroke: vi.fn(),
  };
  const canvas = { getContext: () => context, width: 1920, height: 1080 } as unknown as HTMLCanvasElement;
  const incoming = {} as CanvasImageSource,
    outgoing = {} as CanvasImageSource,
    background = {} as CanvasImageSource;
  const backend = createPhotoTunnelBackend30(canvas);
  expect(
    backend.draw('photo-tunnel', {
      progress: 1,
      size: { width: 1920, height: 1080 },
      incoming,
      outgoing,
      incomingBackground: background,
      outgoingBackground: background,
    }),
  ).toBe(true);
  const strips = drawImage.mock.calls.filter((args) => args[0] === incoming && args.length === 9);
  expect(strips).toHaveLength(128);
  for (const args of strips) {
    expect(args[1]).toBeCloseTo(args[5] as number, 10);
    expect(args[2]).toBe(args[6]);
    expect(args[3]).toBeCloseTo(args[7] as number, 10);
    expect(args[4]).toBe(args[8]);
  }
  const retained = {
    progress: 1,
    size: { width: 1920, height: 1080 },
    incoming,
    outgoing,
    incomingBackground: background,
    outgoingBackground: background,
    reuseSnapshot: true,
  };
  const calls = drawImage.mock.calls.length;
  expect(backend.draw('photo-tunnel', retained)).toBe(true);
  expect(drawImage).toHaveBeenCalledTimes(calls);
  context.isContextLost.mockReturnValue(true);
  expect(backend.draw('photo-tunnel', retained)).toBe(false);
  backend.dispose();
});
