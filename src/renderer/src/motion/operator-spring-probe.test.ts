import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapEasingToNativeEasing, supportsFlags } from 'motion-dom';
import { operatorSpringProgress, prepareOperatorSpring } from './operator-spring';

describe('the operator initialises Motion through its public Electron linear capability', () => {
  const previous = supportsFlags['linearEasing'];
  afterEach(() => {
    if (previous === undefined) delete supportsFlags['linearEasing'];
    else supportsFlags['linearEasing'] = previous;
    vi.unstubAllGlobals();
  });

  it('retains the approved function easing without creating a detached capability animation', () => {
    delete supportsFlags['linearEasing'];
    const calls: unknown[] = [];
    vi.stubGlobal('document', {
      createElement: (tag: string) => ({
        animate: (frames: unknown, options: { duration?: number; easing?: string }) => {
          calls.push({
            target: { tag, isConnected: false, data: {} },
            frames,
            options: { duration: options.duration ?? null, easing: options.easing ?? null },
            stack: new Error('Motion capability animate call').stack,
          });
          return {};
        },
      }),
    });
    prepareOperatorSpring();
    const easing = mapEasingToNativeEasing(operatorSpringProgress, 500);
    console.log('OPERATOR_LINEAR_PROBE_UNIT_CALLS', JSON.stringify(calls));
    expect(calls, 'the actual Motion mapper must not create its detached probe').toEqual([]);
    expect(supportsFlags['linearEasing']).toBe(true);
    expect(easing).toMatch(/^linear\(/u);
  });
});
