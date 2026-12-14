import { ARRANGEMENT_IDS, isArrangementId, type ArrangementId } from './arrangements';
import { resolveColourChoice, type ColourChoice } from './combination-selection';
import { parseDraftCatalogue, type DraftCatalogue, type DraftCombination } from './draft-combination-schema';
export interface CatalogueRegistry {
  readonly arrangements: readonly ArrangementId[];
  catalogue(arrangement: ArrangementId): DraftCatalogue;
  get(arrangement: ArrangementId, id: string): DraftCombination | null;
  resolve(arrangement: ArrangementId, choice: ColourChoice, systemDark: boolean): DraftCombination;
}
function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

/** Structural loading only: installation also requires the sole common checker's full R1–R8 receipt. */
export function createCatalogueRegistry(input: unknown): CatalogueRegistry {
  if (input === null || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Expected all eight own catalogues.');
  const records = input as Record<string, unknown>;
  if (
    Object.keys(records).length !== ARRANGEMENT_IDS.length ||
    Object.keys(records).some((id) => !isArrangementId(id))
  )
    throw new Error('Exactly the eight approved arrangement catalogues are required.');
  const data = new Map<ArrangementId, DraftCatalogue>();
  const entries = new Map<ArrangementId, Map<string, DraftCombination>>();
  for (const id of ARRANGEMENT_IDS) {
    const catalogue = parseDraftCatalogue(records[id]);
    if (catalogue.arrangement !== id) throw new Error('A catalogue must belong to its own arrangement.');
    data.set(id, freeze(catalogue));
    entries.set(id, new Map(catalogue.combinations.map((entry) => [entry.id, entry])));
  }
  const catalogue = (arrangement: ArrangementId): DraftCatalogue => {
    if (!isArrangementId(arrangement)) throw new Error('Unknown arrangement; no palette is borrowed.');
    const own = data.get(arrangement);
    if (!own) throw new Error('The arrangement catalogue is missing.');
    return own;
  };
  const ownEntries = (arrangement: ArrangementId): Map<string, DraftCombination> => {
    catalogue(arrangement);
    const own = entries.get(arrangement);
    if (!own) throw new Error('The arrangement combinations are missing.');
    return own;
  };
  const get = (arrangement: ArrangementId, id: string): DraftCombination | null => {
    return ownEntries(arrangement).get(id) ?? null;
  };
  return Object.freeze({
    arrangements: Object.freeze([...ARRANGEMENT_IDS]),
    catalogue,
    get,
    resolve(arrangement: ArrangementId, choice: ColourChoice, systemDark: boolean) {
      const own = ownEntries(arrangement);
      const entry = own.get(resolveColourChoice(choice, systemDark, new Set(own.keys())));
      if (!entry) throw new Error('The resolved combination is missing.');
      return entry;
    },
  });
}

export type CatalogueFilename = `${ArrangementId}.json`;
/** Callers read only these fixed app-data names beneath shared/appearance/catalogues. */
export function loadCatalogueRegistry(read: (filename: CatalogueFilename) => unknown): CatalogueRegistry {
  return createCatalogueRegistry(Object.fromEntries(ARRANGEMENT_IDS.map((id) => [id, read(`${id}.json`)])));
}
