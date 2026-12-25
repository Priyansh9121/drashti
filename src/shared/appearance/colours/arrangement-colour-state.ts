import { ARRANGEMENT_IDS, isArrangementId, type ArrangementId } from '../arrangements/arrangements';
import {
  colourChoiceSchema,
  migrateLegacyColourChoice,
  type ColourChoice,
} from '../combinations/combination-selection';
import type { CatalogueRegistry } from '../combinations/catalogue-registry';
import type { DraftCombination } from '../combinations/draft-combination-schema';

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

export function rememberArrangementColour(
  state: ArrangementColourState,
  arrangement: ArrangementId,
  input: unknown,
  registry: CatalogueRegistry,
): ArrangementColourState {
  const choice = colourChoiceSchema.parse(input);
  registry.catalogue(arrangement);
  if (choice.mode === 'chosen' && registry.get(arrangement, choice.id) === null)
    throw new Error('Unknown colour combination for this arrangement.');
  return { version: 1, selections: { ...state.selections, [arrangement]: choice } };
}

/** Resolve stale memories only inside the target arrangement; system mode follows later OS changes. */
export function selectArrangementColour(
  state: ArrangementColourState,
  arrangement: ArrangementId,
  systemDark: boolean,
  registry: CatalogueRegistry,
): { state: ArrangementColourState; choice: ColourChoice; combination: DraftCombination } {
  registry.catalogue(arrangement);
  const saved = state.selections[arrangement];
  const choice: ColourChoice =
    saved?.mode === 'chosen' && registry.get(arrangement, saved.id) !== null ? saved : { mode: 'system' };
  return {
    state: rememberArrangementColour(state, arrangement, choice, registry),
    choice,
    combination: registry.resolve(arrangement, choice, systemDark),
  };
}
