import { describe, expect, it } from 'vitest';
import { fixtureToolHue } from '../../../tests/e2e/top-bar-and-tools/tool-identity-fixture';
import { COMBINATION_TOOL_IDS } from './combinations/combination-contract';
import { SHARED_TOOL_PALETTE, selectSharedShade } from './colours/shared-colour-palette';

/** Executes the same selector used by the component e2e, not a copied hypothetical palette. */
describe.each(COMBINATION_TOOL_IDS)('%s component fixture canonical source', (id) => {
  it.each(['#000000', '#ffffff'])('uses the exact sanctioned shade on %s', (surface) => {
    const pair = SHARED_TOOL_PALETTE[id];
    expect(fixtureToolHue(id, surface)).toBe(pair[selectSharedShade(pair, surface)]);
  });
});
