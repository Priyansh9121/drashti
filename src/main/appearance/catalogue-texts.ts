/**
 * The bundled colour catalogues as Main has them: one JSON text per arrangement (sc-pstart, alpha.29).
 *
 * Main used to put all twenty through the full strict check at every start, before its first window: over 2,000
 * combinations through zod, about 0.2-0.3 s on an Apple Silicon Mac at rest and over a second when it is busy. The
 * build now runs that same check on the exact texts it puts in Main (checkCatalogueTexts, from electron.vite.config.ts)
 * and gives Main their digest. At start, Main takes the digest of the texts it actually has
 * (combinationProviderFromTexts):
 * - If it is the build's digest, these are the texts the build checked. Each is then only rebuilt in the strict
 *   parse's own shape and frozen; the build also held that this gives the strict parse's exact result for each.
 * - If it is any other digest (a changed or damaged text), or there is no build digest (the build's check refused
 *   them, or this is a test), Main runs the full check as before, with its own refusals.
 */
import { createHash } from 'node:crypto';
import {
  createBuildCheckedCombinationProvider,
  createCombinationProvider,
  type CombinationProvider,
} from '../../shared/appearance/combination-provider';
import {
  parseDraftCatalogue,
  rebuildCheckedCatalogue,
} from '../../shared/appearance/draft-combination-schema';

export type CatalogueTexts = Readonly<Record<string, string>>;
type Entries = readonly (readonly [string, string])[];

/** SHA-256 over every text with its arrangement and length, in the order given. */
export function catalogueTextsDigest(texts: CatalogueTexts): string {
  return digestOf(Object.entries(texts));
}

function digestOf(entries: Entries): string {
  const hash = createHash('sha256');
  for (const [id, text] of entries) hash.update(`${id}\n${text.length}\n`).update(text).update('\n');
  return hash.digest('hex');
}

const parsed = (entries: Entries): Record<string, unknown> =>
  Object.fromEntries(entries.map(([id, text]) => [id, JSON.parse(text) as unknown]));

/**
 * The build's check: the full one Main ran at start, then that rebuilding each catalogue gives the strict parse's exact
 * result. It throws the check's own refusal; it returns the texts' digest.
 */
export function checkCatalogueTexts(texts: CatalogueTexts): string {
  const entries = Object.entries(texts);
  createCombinationProvider(parsed(entries));
  for (const [id, catalogue] of Object.entries(parsed(entries)))
    if (JSON.stringify(rebuildCheckedCatalogue(catalogue)) !== JSON.stringify(parseDraftCatalogue(catalogue)))
      throw new Error(`The ${id} catalogue reads differently when rebuilt; Main must check it in full.`);
  return digestOf(entries);
}

/**
 * Main's provider from its texts: the build's checked ones as checked, any others through the full check. The digest
 * and the catalogues come from the same one reading of the texts.
 */
export function combinationProviderFromTexts(
  texts: CatalogueTexts,
  checked: string | null,
): CombinationProvider {
  const entries = Object.entries(texts);
  const catalogues = parsed(entries);
  return checked !== null && digestOf(entries) === checked
    ? createBuildCheckedCombinationProvider(catalogues)
    : createCombinationProvider(catalogues);
}
