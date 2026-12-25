import { ARRANGEMENT_IDS, isArrangementId, type ArrangementId } from '../arrangements/arrangements';
import {
  colourChoiceSchema,
  migrateLegacyColourChoice,
  type ColourChoice,
} from '../combinations/combination-selection';

export interface ArrangementColourState {
  readonly version: 1;
  readonly selections: Readonly<Partial<Record<ArrangementId, ColourChoice>>>;
}

/** This version marker distinguishes retired colour IDs from new combinations with the same ID. */
export function readArrangementColourState(
  input: unknown,
  legacyChoice: unknown,
  active: ArrangementId,
): ArrangementColourState {
  if (!isArrangementId(active)) throw new Error('Unknown arrangement.');
  if (input === null || typeof input !== 'object' || !('version' in input) || input.version !== 1)
    return { version: 1, selections: { [active]: migrateLegacyColourChoice(legacyChoice) } };
  const selections: Partial<Record<ArrangementId, ColourChoice>> = {};
  const raw = 'selections' in input ? input.selections : null;
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw))
    for (const id of ARRANGEMENT_IDS) {
      if (!Object.hasOwn(raw, id)) continue;
      const parsed = colourChoiceSchema.safeParse((raw as Record<string, unknown>)[id]);
      if (parsed.success) selections[id] = parsed.data;
    }
  selections[active] ??= { mode: 'system' };
  return { version: 1, selections };
}
