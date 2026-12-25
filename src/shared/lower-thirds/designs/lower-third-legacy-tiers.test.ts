import { describe, expect, it } from 'vitest';
import original from '../../__fixtures__/lower-third-legacy-inputs-29.json';
import { LEGACY_LOWER_THIRD_TIERS, legacyLowerThirdTier } from './lower-third-legacy-tiers';
import { LOWER_THIRD_TEMPLATES } from '../templates/lower-third-templates';

const legacy = () => LOWER_THIRD_TEMPLATES.slice(0, 108);

describe('the owner final tier rule for every original lower third', () => {
  it('classifies exactly the original inventory and leaves new IDs to their own data', () => {
    expect(Object.keys(LEGACY_LOWER_THIRD_TIERS)).toEqual(original.map(({ id }) => id));
    expect(legacyLowerThirdTier('lt29-unregistered')).toBeUndefined();
    expect(legacyLowerThirdTier('toString')).toBeUndefined();
  });

  it('retains all 108 original IDs and exact saved words, look and input fields', () => {
    expect(legacy().map(({ id, input }) => ({ id, input }))).toEqual(original);
  });

  it('Standard contains only the actual still whole-fade design', () => {
    expect(
      legacy()
        .filter((template) => template.tier === 'standard')
        .map(({ id }) => id),
    ).toEqual(['glass']);
  });

  it('puts every other source-animated non-GPU design in Pro', () => {
    expect(legacy().filter((template) => template.tier === 'pro')).toHaveLength(101);
    expect(legacy().find(({ id }) => id === 'gold-underline')?.tier).toBe('pro');
    expect(legacy().find(({ id }) => id === 'hairline')?.tier).toBe('pro');
  });

  it('retains exactly the six source GPU-gated Blender clip designs as Max', () => {
    expect(
      legacy()
        .filter((template) => template.tier === 'max')
        .map(({ id }) => id),
    ).toEqual(['golden-streak', 'glass-ribbon', 'ember-gather', 'light-rays', 'diya-flame', 'golden-lotus']);
  });
});
