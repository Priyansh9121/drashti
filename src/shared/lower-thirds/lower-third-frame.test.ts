import { describe, expect, it } from 'vitest';
import { animationById, animationFrame, animationLength, heldFrame } from './designs/lower-third-animations';

describe('reviewed poses through the existing lower-third frame API', () => {
  it('keeps an existing logo visible when the reviewed design has a bare, transparent plate', () => {
    const a = animationById('hairline-centre');
    const frame = animationFrame(a, 'in', animationLength(a, 'in', 2), 2);
    expect(frame.panel?.opacity).toBe(0);
    expect(frame.logo?.opacity, 'the native logo must not disappear with the bare panel').toBe(1);
  });

  it('keeps alpha28 Calm’s250/180 fades in place with no ornament or idle', () => {
    const a = animationById('ribbon-gl');
    expect(animationLength(a, 'in', 2, 'calm')).toBe(250);
    expect(animationLength(a, 'out', 2, 'calm')).toBe(180);
    const start = animationFrame(a, 'in', 0, 2, 'calm');
    const end = animationFrame(a, 'in', 250, 2, 'calm');
    expect(start.box.opacity).toBe(0);
    expect(end.box.opacity).toBe(1);
    expect(end.box.transform).toBe('');
    expect(end.reviewed?.parts.gl).toBeUndefined();
    expect(end.reviewed?.parts.lottie).toBeUndefined();
    for (const at of [0, 500, 2000, 8000])
      expect(heldFrame(a, at, 2, 'calm')?.reviewed?.parts).toEqual(end.reviewed?.parts);
    expect(animationFrame(a, 'out', 180, 2, 'calm').box.opacity).toBe(0);
  });

  it('uses each line’s own grapheme indices, rather than the global unit number', () => {
    const a = animationById('type-both');
    const frame = animationFrame(a, 'in', 600, 80);
    expect(frame.unit(79, { line: 0, index: 3, count: 4 }).opacity).toBe(1);
    expect(frame.unit(79, { line: 1, index: 0, count: 4 }).opacity).toBe(1);
    expect(frame.unit(79, { line: 1, index: 3, count: 4 }).opacity).toBe(0);
  });

  it('seeks the same output frame regardless of previously sampled phases', () => {
    const a = animationById('sidebar-glint');
    const sample = () => JSON.stringify(heldFrame(a, 420, 2));
    const before = sample();
    animationFrame(a, 'out', 300, 2);
    animationFrame(a, 'in', 100, 2);
    heldFrame(a, 9321, 2);
    expect(sample()).toBe(before);
  });

  it('moves native line-style backplates with the reviewed panel instead of leaving them up', () => {
    const frame = animationFrame(animationById('ribbon-left'), 'in', 250, 2);
    expect(frame.line?.(0), 'first native line backplate').toEqual(frame.panel);
    expect(frame.line?.(1), 'second native line backplate').toEqual(frame.panel);
  });
});
