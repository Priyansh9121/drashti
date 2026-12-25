import { afterEach, describe, expect, it, vi } from 'vitest';
import { ownOperatorMotion, operatorMotionOwned } from './operator-owner';
import { animateMotion, glideFrom, settleRow, slideRows } from '../../ui/movement/motion';
import { newMotionNow } from '../../ui/panels/fold';
import type { FoldMotionLease } from '../../ui/panels/fold-motion-owner';

afterEach(() => vi.unstubAllGlobals());

describe('one operator owner hands legacy choreography over without changing native state', () => {
  it('refuses a second owner and releases only its own registration', () => {
    const release = ownOperatorMotion({ leave: () => undefined });
    try {
      expect(operatorMotionOwned()).toBe(true);
      expect(() => ownOperatorMotion({ leave: () => undefined })).toThrow('already has an owner');
    } finally {
      release();
    }
    expect(operatorMotionOwned()).toBe(false);
  });

  it('does not create a second fold/list/target animation after the paint owner took over', () => {
    const release = ownOperatorMotion({ leave: () => undefined });
    const done = vi.fn();
    const native = {
      animate: vi.fn(),
      getBoundingClientRect: vi.fn(),
      querySelectorAll: vi.fn(),
    };
    const target = native as unknown as HTMLElement;
    try {
      expect(newMotionNow()).toBeNull();
      expect(animateMotion(target, [], { duration: 90 }, { done })).toBeNull();
      glideFrom(target, {} as DOMRect);
      settleRow(target);
      slideRows(target, 'data-item-row', new Map());
      expect(done).toHaveBeenCalledOnce();
      expect(native.animate).not.toHaveBeenCalled();
      expect(native.getBoundingClientRect).not.toHaveBeenCalled();
      expect(native.querySelectorAll).not.toHaveBeenCalled();
    } finally {
      release();
    }
  });

  it('does not let a stale fold callback commit through the new owner', () => {
    const release = ownOperatorMotion({ leave: () => undefined });
    const done = vi.fn();
    const lease = { current: () => false } as FoldMotionLease;
    try {
      animateMotion({} as HTMLElement, [], { duration: 90 }, { lease, done });
      expect(done).not.toHaveBeenCalled();
    } finally {
      release();
    }
  });
});
