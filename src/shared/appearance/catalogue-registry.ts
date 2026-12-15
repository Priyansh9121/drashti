import { DRAFT_ARRANGEMENTS, type DraftArrangement } from './combination-manifest';
import { isApprovedArrangementId } from './arrangement-registration';
import { resolveColourChoice, type ColourChoice } from './combination-selection';
import {
  parseDraftCatalogue,
  rebuildCheckedCatalogue,
  type DraftCatalogue,
  type DraftCombination,
} from './draft-combination-schema';
export interface CatalogueRegistry {
  readonly arrangements: readonly DraftArrangement[];
  catalogue(arrangement: DraftArrangement): DraftCatalogue;
  get(arrangement: DraftArrangement, id: string): DraftCombination | null;
  resolve(arrangement: DraftArrangement, choice: ColourChoice, systemDark: boolean): DraftCombination;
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
  return registryOf(input, parseDraftCatalogue);
}

/**
 * createCatalogueRegistry for catalogues whose texts the build checked with it (sc-pstart, alpha.29): the same
 * registry, each catalogue rebuilt in the strict parse's shape instead of parsed again. Only
 * createBuildCheckedCombinationProvider calls this.
 */
export function createBuildCheckedCatalogueRegistry(input: unknown): CatalogueRegistry {
  return registryOf(input, rebuildCheckedCatalogue);
}

function registryOf(input: unknown, read: (catalogue: unknown) => DraftCatalogue): CatalogueRegistry {
  if (input === null || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Expected all twenty own catalogues.');
  const records = input as Record<string, unknown>;
  if (
    Object.keys(records).length !== DRAFT_ARRANGEMENTS.length ||
    Object.keys(records).some((id) => !isApprovedArrangementId(id))
  )
    throw new Error('Exactly the twenty approved arrangement catalogues are required.');
  const data = new Map<DraftArrangement, DraftCatalogue>();
  const entries = new Map<DraftArrangement, Map<string, DraftCombination>>();
  for (const id of DRAFT_ARRANGEMENTS) {
    const catalogue = read(records[id]);
    if (catalogue.arrangement !== id) throw new Error('A catalogue must belong to its own arrangement.');
    data.set(id, freeze(catalogue));
    entries.set(id, new Map(catalogue.combinations.map((entry) => [entry.id, entry])));
  }
  const catalogue = (arrangement: DraftArrangement): DraftCatalogue => {
    if (!isApprovedArrangementId(arrangement))
      throw new Error('Unknown arrangement; no palette is borrowed.');
    const own = data.get(arrangement);
    if (!own) throw new Error('The arrangement catalogue is missing.');
    return own;
  };
  const ownEntries = (arrangement: DraftArrangement): Map<string, DraftCombination> => {
    catalogue(arrangement);
    const own = entries.get(arrangement);
    if (!own) throw new Error('The arrangement combinations are missing.');
    return own;
  };
  const get = (arrangement: DraftArrangement, id: string): DraftCombination | null => {
    return ownEntries(arrangement).get(id) ?? null;
  };
  return Object.freeze({
    arrangements: Object.freeze([...DRAFT_ARRANGEMENTS]),
    catalogue,
    get,
    resolve(arrangement: DraftArrangement, choice: ColourChoice, systemDark: boolean) {
      const own = ownEntries(arrangement);
      const entry = own.get(resolveColourChoice(choice, systemDark, new Set(own.keys())));
      if (!entry) throw new Error('The resolved combination is missing.');
      return entry;
    },
  });
}

export type CatalogueFilename = `${DraftArrangement}.json`;
/** Callers read only these fixed app-data names beneath shared/appearance/catalogues. */
export function loadCatalogueRegistry(read: (filename: CatalogueFilename) => unknown): CatalogueRegistry {
  return createCatalogueRegistry(
    Object.fromEntries(DRAFT_ARRANGEMENTS.map((id) => [id, read(`${id}.json`)])),
  );
}
