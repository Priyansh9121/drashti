import { describe, expect, it } from 'vitest';
import { reworkPaintTargets29 } from '../../../shared/lt-rework-channels-29-rw1';
import { ltReworkItem29, sampleReworkPhase29 } from '../../../shared/lt-rework-sample-29-rw1';
import { paintReworkExtras29, type ReworkExtraStyle29 } from './template-paint-29-rework-rw1';

const fake = (): ReworkExtraStyle29 & { vars: Record<string, string> } => {
  const vars: Record<string, string> = {};
  return {
    transform: '',
    clipPath: '',
    vars,
    setProperty(n, v) {
      vars[n] = v;
    },
  };
};

describe('rework extras painter', () => {
  it('turns sidebar-push in-pose rotateYdeg into a perspective rotateY on the plane, replacing not stacking', () => {
    const item = ltReworkItem29('sidebar-push');
    if (!item) throw new Error('missing');
    const t = reworkPaintTargets29(sampleReworkPhase29(item, 'in', 0)).get('p1');
    const s = fake();
    paintReworkExtras29(s, t?.extras ?? {}, 'scale(1, 1)');
    expect(s.transform).toBe('scale(1, 1) perspective(900px) rotateY(-58deg)');
    paintReworkExtras29(s, { rotateYdeg: 0 }, s.transform);
    expect(s.transform).toBe('scale(1, 1)');
  });
  it('clips tab-stack out from the bottom and exposes morph extras as custom properties', () => {
    const s = fake();
    paintReworkExtras29(s, { clipBottom: 0.5, lengthMorph: 0.25 }, '');
    expect(s.clipPath).toBe('inset(0 0 50% 0)');
    expect(s.vars['--lt29-x-lengthMorph']).toBe('0.25');
    paintReworkExtras29(s, { clipBottom: 0 }, '');
    expect(s.clipPath).toBe('');
  });
});
