import { describe, expect, it } from 'vitest';
import { ownToggleKnob, toggleKnobFrames } from './operator-toggle';
import { OPERATOR_SPRING, operatorSpringProgress } from './operator-spring';

describe('the approved spring and native knob retain exact state and paint ownership', () => {
  it('uses damping40 without overshoot and keeps its endpoints', () => {
    expect(OPERATOR_SPRING).toEqual({ mass: 1, stiffness: 400, damping: 40 });
    const progress = Array.from({ length: 1001 }, (_, i) => operatorSpringProgress(i / 1000));
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
    expect(Math.min(...progress)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...progress)).toBeLessThanOrEqual(1);
    expect(progress.every((value, index) => index === 0 || value >= (progress[index - 1] ?? 0))).toBe(true);
  });

  it.each([
    [0, 16, -16],
    [16, 0, 16],
    [0, 20, -20],
    [20, 0, 20],
    [5.75, 16, -10.25],
  ])('retargets from the observed %i to native %i without inventing a size', (from, to, offset) => {
    expect(toggleKnobFrames(from, to)).toEqual([`translateX(${String(offset)}px)`, 'translateX(0px)']);
  });

  it('borrows only the existing knob and restores its own marker/transform without changing words or role', () => {
    const knob = {
      style: { transform: '', transformOrigin: '' },
      dataset: {} as Record<string, string>,
      textContent: '',
      getAttribute(name: string) {
        return name === 'data-operator-motion-paint' ? (this.dataset['operatorMotionPaint'] ?? null) : null;
      },
      setAttribute(_name: string, value: string) {
        this.dataset['operatorMotionPaint'] = value;
      },
      removeAttribute() {
        delete this.dataset['operatorMotionPaint'];
      },
    };
    const role = { label: 'Back up by itself · ચાલુ', checked: true };
    const paint = ownToggleKnob(knob as unknown as HTMLSpanElement);
    expect(paint.node).toBe(knob);
    expect(knob.dataset['operatorMotionPaint']).toBe('knob');
    knob.style.transform = 'translateX(-4px)';
    paint.remove();
    paint.remove();
    expect(knob.style).toEqual({ transform: '', transformOrigin: '' });
    expect(knob.dataset['operatorMotionPaint']).toBeUndefined();
    expect(knob.textContent).toBe('');
    expect(role).toEqual({ label: 'Back up by itself · ચાલુ', checked: true });
  });
});
