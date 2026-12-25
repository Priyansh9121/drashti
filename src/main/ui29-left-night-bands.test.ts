import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NIGHT_BAND_STRIPE_TOKENS } from '../shared/appearance/combination-contract';
import { combinationManifest } from '../shared/appearance/combination-manifest';

const css = readFileSync(new URL('../renderer/src/operator/arrangement-left.css', import.meta.url), 'utf8');

describe('Night’s two list-column bands, for the colours saved with it, have their distinct published stripe roles', () => {
  it('are in the real role inventory, and the old generic stripe is unused', () => {
    const roles = new Set(combinationManifest('night').roles);
    expect(roles.has(NIGHT_BAND_STRIPE_TOKENS.library)).toBe(true);
    expect(roles.has(NIGHT_BAND_STRIPE_TOKENS.playlist)).toBe(true);
    expect(css).not.toContain('var(--zone-left-stripe)');
    expect(NIGHT_BAND_STRIPE_TOKENS.library).not.toBe(NIGHT_BAND_STRIPE_TOKENS.playlist);
  });
});
