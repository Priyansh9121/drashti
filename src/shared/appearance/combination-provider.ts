import { combinationManifest, type DraftArrangement } from './combination-manifest';
import {
  createBuildCheckedCatalogueRegistry,
  createCatalogueRegistry,
  type CatalogueRegistry,
} from './catalogue-registry';
import type { ColourChoice } from './combination-selection';
import type { DraftCombination } from './draft-combination-schema';

const preparedProviders = new WeakSet<object>();

/**
 * Main accepts only immutable providers created through the full all20/100 structural gate: here, or from texts the
 * build put through that gate (createBuildCheckedCombinationProvider).
 */
export function isCombinationProvider(value: unknown): value is CombinationProvider {
  return typeof value === 'object' && value !== null && preparedProviders.has(value);
}

export interface CombinationSnapshot {
  readonly arrangement: DraftArrangement;
  readonly combination: DraftCombination;
  readonly vars: Readonly<Record<string, string>>;
}

export interface CombinationProvider {
  readonly arrangements: readonly DraftArrangement[];
  /** Clear only combination roles when returning to an existing custom appearance. */
  readonly resetVars: Readonly<Record<string, string>>;
  list(arrangement: DraftArrangement): readonly DraftCombination[];
  preview(arrangement: DraftArrangement, id: string): CombinationSnapshot;
  resolve(arrangement: DraftArrangement, choice: ColourChoice, systemDark: boolean): CombinationSnapshot;
}

/** Structural presentation only; installation still requires sole-checker and live owner approval receipts. */
export function createCombinationProvider(input: unknown): CombinationProvider {
  return providerOf(createCatalogueRegistry(input));
}

/**
 * The same provider for the bundled catalogues the build already put through createCombinationProvider (sc-pstart,
 * alpha.29). Only main/appearance/catalogue-texts.ts calls this, and only on catalogues it has just parsed from texts
 * whose digest is the one the build recorded for those it checked; it hands anything else to createCombinationProvider.
 * Each catalogue is rebuilt in the strict parse's own shape, not parsed again; every other check here still runs.
 */
export function createBuildCheckedCombinationProvider(input: unknown): CombinationProvider {
  return providerOf(createBuildCheckedCatalogueRegistry(input));
}

function providerOf(registry: CatalogueRegistry): CombinationProvider {
  for (const id of registry.arrangements)
    if (registry.catalogue(id).combinations.length < 100)
      throw new Error(`The ${id} catalogue needs at least 100 combinations before presentation.`);
  const roles = [...new Set(registry.arrangements.flatMap((id) => combinationManifest(id).roles))].sort();
  // drawAppearance writes supplied properties. Explicit resets prevent an earlier layout's extra roles lingering.
  const resets = Object.freeze(Object.fromEntries(roles.map((role) => [role, 'initial'])));
  const snapshot = (combination: DraftCombination): CombinationSnapshot =>
    Object.freeze({
      arrangement: combination.arrangement,
      combination,
      vars: Object.freeze({ ...resets, ...combination.tokens }),
    });
  const provider = Object.freeze({
    arrangements: registry.arrangements,
    resetVars: resets,
    list: (arrangement: DraftArrangement) => registry.catalogue(arrangement).combinations,
    preview(arrangement: DraftArrangement, id: string) {
      const combination = registry.get(arrangement, id);
      if (!combination) throw new Error('Unknown colour combination for this arrangement.');
      return snapshot(combination);
    },
    resolve(arrangement: DraftArrangement, choice: ColourChoice, systemDark: boolean) {
      if (typeof systemDark !== 'boolean') throw new Error('The computer preference must be a boolean.');
      return snapshot(registry.resolve(arrangement, choice, systemDark));
    },
  });
  preparedProviders.add(provider);
  return provider;
}
