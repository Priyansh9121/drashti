import { describe, expect, it } from 'vitest';
import { engineCommandSchema } from '../../../shared/engine/commands';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip';
import { showCommand } from './pip-window';

/*
 * The pip/pipl join (alpha.28): every way the Picture in Picture window goes live sends the layout it shows chosen
 * (the engine's layoutId), so the box comes up in that layout even while the window's choice is still on its way to
 * the library. Slides big is sent by its id too: the engine draws it as the classic box.
 */

describe('the Picture in Picture window’s Go live', () => {
  it('sends the chosen layout with the box, as one command the engine takes', () => {
    for (const layoutId of ['slides-big', 'side-by-side', 'own-1']) {
      const command = showCommand({ kind: 'slides' }, DEFAULT_PIP_PLACE, layoutId);
      expect(command).toEqual({
        type: 'showPip',
        source: { kind: 'slides' },
        place: DEFAULT_PIP_PLACE,
        layoutId,
      });
      expect(engineCommandSchema.safeParse(command).success, layoutId).toBe(true);
    }
  });
});
