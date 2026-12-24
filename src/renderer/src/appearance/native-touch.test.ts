import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { animateTouch } from './LookMotion';

describe('native touch timelines', () => {
  it('uses browser Web Animations without an animation-library import', () => {
    const touches = readFileSync(join(__dirname, 'LookMotion.tsx'), 'utf8');
    expect(touches).not.toMatch(/animejs|gsap|three\b/u);
    expect(touches).toContain('.animate(');
    expect(touches).toContain('.cancel()');
  });
  it('holds a completed fade at its last opacity and fills staggered waits without per-frame script', () => {
    const cancel = vi.fn();
    const running = { cancel } as unknown as Animation;
    const animate = vi.fn(() => running);
    const target = { animate } as unknown as HTMLElement;
    const result = animateTouch(target, { opacity: [0, 1], duration: 1200, easing: 'linear' });
    expect(result).toBe(running);
    expect(animate).toHaveBeenCalledExactlyOnceWith(
      { opacity: [0, 1] },
      { fill: 'both', duration: 1200, easing: 'linear' },
    );
    result.cancel();
    expect(cancel).toHaveBeenCalledOnce();
  });
  it('passes whole compositor properties and native loop timing unchanged', () => {
    const animate = vi.fn();
    animateTouch({ animate } as unknown as HTMLElement, {
      transform: ['translateX(0%)', 'translateX(-33.333%)'],
      duration: 40000,
      easing: 'linear',
      iterations: Infinity,
      delay: 800,
    });
    expect(animate).toHaveBeenCalledExactlyOnceWith(
      { transform: ['translateX(0%)', 'translateX(-33.333%)'] },
      { fill: 'both', duration: 40000, easing: 'linear', iterations: Infinity, delay: 800 },
    );
  });
});
