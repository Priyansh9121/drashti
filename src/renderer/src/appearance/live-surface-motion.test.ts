import { describe, expect, it } from 'vitest';
import { liveSurfaceState } from './live-surface-motion';
import { movingNow, type MovingFacts } from '../../../shared/appearance/moving';

const FREE: MovingFacts = {
  look: ['drift'],
  on: true,
  interfaceOff: false,
  reduced: false,
  noGpu: false,
  busy: false,
  slow: false,
  opened: true,
  hidden: false,
};

describe('surface animation lifetime uses every live-look hold', () => {
  it('runs when free, pauses hidden timelines and resumes them when visible', () => {
    expect(liveSurfaceState(movingNow(FREE))).toBe('moving');
    expect(liveSurfaceState(movingNow({ ...FREE, hidden: true }))).toBe('paused');
    expect(liveSurfaceState(movingNow(FREE))).toBe('moving');
  });
  it.each([
    { look: [] },
    { on: false },
    { interfaceOff: true },
    { reduced: true },
    { noGpu: true },
    { busy: true, slow: true },
    { opened: false },
  ])('removes all surface decoration for %j, including when hidden', (hold) => {
    expect(liveSurfaceState(movingNow({ ...FREE, ...hold }))).toBeNull();
    expect(liveSurfaceState(movingNow({ ...FREE, ...hold, hidden: true }))).toBeNull();
  });
});
