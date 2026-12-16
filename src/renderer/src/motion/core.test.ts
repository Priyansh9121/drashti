import { describe, expect, it } from 'vitest';

async function motion() {
  const modules = import.meta.glob('./index.ts');
  expect('./index.ts' in modules, 'the shared motion API is available').toBe(true);
  return import('./index');
}

describe('motion policy and interruption', () => {
  it('commits the old action before starting the next, without waiting for playback', async () => {
    const { createMotionController } = await motion();
    const events: string[] = [];
    const controller = createMotionController();
    const start = (name: string) => () => {
      events.push(`start ${name}`);
      return { commit: () => events.push(`commit ${name}`), cancel: () => events.push(`cancel ${name}`) };
    };
    controller.replace(start('one'));
    controller.replace(start('two'));
    controller.replace(start('three'));
    expect(events).toEqual(['start one', 'commit one', 'start two', 'commit two', 'start three']);
    controller.commit();
    controller.commit();
    expect(events.at(-1)).toBe('commit three');
    expect(events.filter((event) => event === 'commit three')).toHaveLength(1);
  });

  it('cancels only the current action and never commits a disposed action', async () => {
    const { createMotionController } = await motion();
    const events: string[] = [];
    const controller = createMotionController();
    controller.replace(() => ({ commit: () => events.push('commit'), cancel: () => events.push('cancel') }));
    controller.cancel();
    controller.cancel();
    controller.commit();
    expect(events).toEqual(['cancel']);
  });

  it('uses Fade for Calm, Reduced and the computer preference, and lines for kirtan words', async () => {
    const { resolveSlideMotion, motionModeFromInterface, interfaceMotionFromMode } = await motion();
    expect(resolveSlideMotion('whip-pan', { mode: 'bold' })).toBe('whip-pan');
    expect(resolveSlideMotion('whip-pan', { mode: 'calm' })).toBe('dissolve');
    expect(resolveSlideMotion('words', { mode: 'calm', kirtan: true })).toBe('dissolve');
    expect(resolveSlideMotion('doors', { mode: 'reduced' })).toBe('dissolve');
    expect(resolveSlideMotion('doors', { mode: 'bold', prefersReducedMotion: true })).toBe('dissolve');
    expect(resolveSlideMotion('words', { mode: 'bold', kirtan: true })).toBe('lines');
    expect(resolveSlideMotion('crash-zoom', { mode: 'bold', kirtan: true })).toBe('lines');
    expect(resolveSlideMotion('refrain-hold', { mode: 'bold', requiresKirtan: true })).toBe('focus-pull');
    for (const [stored, mode] of [
      ['lively', 'bold'],
      ['calm', 'calm'],
      ['off', 'reduced'],
    ] as const) {
      expect(motionModeFromInterface(stored)).toBe(mode);
      expect(interfaceMotionFromMode(mode)).toBe(stored);
    }
  });

  it('samples a paused anime timeline into values, deterministically in either direction, with no DOM writer', async () => {
    const { createValueTimeline } = await motion();
    const frames = createValueTimeline({ opacity: 0, x: 20 }, (timeline, value) => {
      timeline.add(value, { opacity: [0, 1], x: [20, 0], duration: 500, ease: 'linear' }, 0);
    });
    expect(frames.durationMs).toBe(500);
    const middle = frames.sample(250);
    expect(middle.opacity).toBeCloseTo(0.5);
    expect(middle.x).toBeCloseTo(10);
    expect(frames.commit()).toEqual({ opacity: 1, x: 0 });
    expect(frames.sample(250)).toEqual(middle);
    expect(frames.sample(-10)).toEqual({ opacity: 0, x: 20 });
    expect(frames.sample(Number.NaN)).toEqual({ opacity: 0, x: 20 });
    frames.cancel();
  });
});
