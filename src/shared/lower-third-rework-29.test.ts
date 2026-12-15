import { afterEach, describe, expect, it } from 'vitest';
import { reviewedFrame } from './lower-third-29-frame';
import { reviewedLowerThird } from './lower-third-29';
import { registerRework29, reworkProvider29, unregisterRework29 } from './lower-third-rework-29';

const get = (id: string) => {
  const item = reviewedLowerThird(id);
  if (!item) throw new Error(id);
  return item;
};

describe('rework registry hook', () => {
  afterEach(() => unregisterRework29('plate-wipe-test'));
  it('registers the four lt4 items and leaves other ids on the reviewed pose', () => {
    for (const id of ['swap-cross', 'plate-shutter', 'plate-slant', 'plate-drop'])
      expect(reworkProvider29(id)?.inMs).toBe(700);
    expect(reworkProvider29('hairline-type')).toBeUndefined();
    const other = get('hairline-type');
    expect(reviewedFrame(other, 'in', other.inMs, 1, 'bold').panel?.opacity).toBeGreaterThanOrEqual(0);
  });
  it('plate-drop paints the authored in-track through the view frame', () => {
    const item = get('plate-drop');
    const start = reviewedFrame(item, 'in', 0, 1, 'bold');
    expect(start.panel?.transform).toContain('rotate(3deg)');
    expect(start.panel?.transform).toContain('-16');
    const end = reviewedFrame(item, 'in', 700, 1, 'bold');
    expect(end.panel?.transform).toBe('');
  });
  it('plate-shutter paints rotateX and calm keeps the existing path', () => {
    const item = get('plate-shutter');
    expect(reviewedFrame(item, 'in', 0, 1, 'bold').panel?.transform).toContain('rotateX(-65deg)');
    expect(reviewedFrame(item, 'in', 250, 1, 'calm').panel?.transform).not.toContain('rotateX');
  });
  it('rejects duplicate registration and a provider with the same id', () => {
    const provider = { id: 'plate-wipe-test', inMs: 1, outMs: 1, pose: () => ({}) };
    registerRework29(provider);
    expect(() => registerRework29(provider)).toThrow();
  });
});
