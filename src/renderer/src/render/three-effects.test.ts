import { describe, expect, it } from 'vitest';
import { loadThreeBackends, threeBackendsNow } from './three-effects';

describe('three.js for the GPU effects, loaded the first time one is needed (sc-pstart, alpha.29)', () => {
  it('is not there until asked, then loads once with all three backends', async () => {
    expect(threeBackendsNow()).toBeNull();
    const first = loadThreeBackends();
    expect(loadThreeBackends()).toBe(first);
    const backends = await first;
    expect(threeBackendsNow()).toBe(backends);
    expect(typeof backends.createOutputEffectBackend).toBe('function');
    expect(typeof backends.createTransitionReworkBackend).toBe('function');
    expect(typeof backends.createMaxOrnamentBackend).toBe('function');
    expect(loadThreeBackends()).toBe(first);
  });
});
