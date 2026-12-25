import type { CombinationToolId } from '../../../src/shared/appearance/combinations/combination-contract';
import {
  SHARED_TOOL_PALETTE,
  selectSharedShade,
} from '../../../src/shared/appearance/colours/shared-colour-palette';

/** Shared by component e2e and the source-parity unit test; never an installed catalogue. */
export function fixtureToolHue(id: CombinationToolId, ground: string): string {
  const pair = SHARED_TOOL_PALETTE[id];
  return pair[selectSharedShade(pair, ground)];
}
