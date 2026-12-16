import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NIGHT_BAND_STRIPE_TOKENS } from '../shared/appearance/combination-contract';
import { combinationManifest } from '../shared/appearance/combination-manifest';

const css = readFileSync(new URL('../renderer/src/operator/arrangement-left.css', import.meta.url), 'utf8');
const rule = (selector: string) => css.split(selector)[1]?.split('}')[0] ?? '';

describe('Night’s two list-column bands use their distinct published stripe roles', () => {
  it('binds the Library/list header and compact open-playlist header one to one', () => {
    expect(rule("[data-arrangement='night'] .arrangement-list-column [data-strip]")).toContain(
      `var(${NIGHT_BAND_STRIPE_TOKENS.library})`,
    );
    expect(rule("[data-arrangement='night'] .arrangement-list-band")).toContain(
      `var(${NIGHT_BAND_STRIPE_TOKENS.playlist})`,
    );
  });

  it('consumes the real role inventory and leaves the old generic stripe unused', () => {
    const roles = new Set(combinationManifest('night').roles);
    expect(roles.has(NIGHT_BAND_STRIPE_TOKENS.library)).toBe(true);
    expect(roles.has(NIGHT_BAND_STRIPE_TOKENS.playlist)).toBe(true);
    expect(css).not.toContain('var(--zone-left-stripe)');
    expect(NIGHT_BAND_STRIPE_TOKENS.library).not.toBe(NIGHT_BAND_STRIPE_TOKENS.playlist);
  });
});
