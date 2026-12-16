import { describe, expect, it } from 'vitest';
import { reviewedFrozen } from './lower-third-29-environment';

const seen = { visible: true, motion: 'gentle', reduced: false };

describe('when a lower third holds its settled frame', () => {
  it('never moves where it cannot be seen', () => {
    expect(reviewedFrozen(true, false, false, { ...seen, visible: false })).toBe(true);
    expect(reviewedFrozen(true, true, true, { ...seen, visible: false })).toBe(true);
  });

  it('holds in an operator preview under Motion off or Reduce motion', () => {
    expect(reviewedFrozen(true, true, false, { ...seen, motion: 'off' })).toBe(true);
    expect(reviewedFrozen(true, true, false, { ...seen, reduced: true })).toBe(true);
    expect(reviewedFrozen(true, true, false, seen)).toBe(false);
  });

  it('plays a preview the operator asked to play under Reduce motion, but not under Motion off (the lead, 10 Dec 2026)', () => {
    expect(reviewedFrozen(true, true, true, { ...seen, reduced: true })).toBe(false);
    expect(reviewedFrozen(true, true, true, { ...seen, motion: 'off' })).toBe(true);
  });

  it('never reads the operator comfort on audience output', () => {
    expect(reviewedFrozen(true, false, false, { ...seen, reduced: true, motion: 'off' })).toBe(false);
    expect(reviewedFrozen(false, true, false, { ...seen, visible: false, reduced: true })).toBe(false);
  });
});
