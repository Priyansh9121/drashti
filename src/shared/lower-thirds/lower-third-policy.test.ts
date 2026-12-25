import { describe, expect, it } from 'vitest';
import { REVIEWED_LOWER_THIRDS } from './lower-third';
import { animationById } from './designs/lower-third-animations';

describe('the final owner tier rule for the48 reviewed animations', () => {
  it('offers42 animated Pro choices and6 GPU Max choices, with no animated Standard choice', () => {
    expect(REVIEWED_LOWER_THIRDS.filter((item) => item.tier === 'standard')).toHaveLength(0);
    expect(REVIEWED_LOWER_THIRDS.filter((item) => item.tier === 'pro')).toHaveLength(42);
    expect(REVIEWED_LOWER_THIRDS.filter((item) => item.tier === 'max')).toHaveLength(6);
  });

  it('retains frozen source-tier provenance while the live animation exposes its effective tier', () => {
    expect(animationById('hairline-centre').reviewed).toMatchObject({ tier: 'pro', sourceTier: 'standard' });
    expect(animationById('word-cascade-up').reviewed).toMatchObject({ tier: 'pro', sourceTier: 'standard' });
    expect(animationById('ribbon-gl').reviewed).toMatchObject({ tier: 'max', sourceTier: 'max' });
  });
});
