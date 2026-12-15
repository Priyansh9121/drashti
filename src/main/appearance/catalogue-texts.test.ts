import { beforeAll, describe, expect, it } from 'vitest';
import { DRAFT_ARRANGEMENTS } from '../../shared/appearance/combination-manifest';
import {
  createCombinationProvider,
  isCombinationProvider,
  type CombinationProvider,
} from '../../shared/appearance/combination-provider';
import { BUILD_CHECKED_CATALOGUES, BUNDLED_CATALOGUE_TEXTS } from './bundled-catalogue-texts';
import {
  catalogueTextsDigest,
  checkCatalogueTexts,
  combinationProviderFromTexts,
  type CatalogueTexts,
} from './catalogue-texts';

interface Catalogue {
  combinations: { id: string; default: boolean; tokens: Record<string, string>; [key: string]: unknown }[];
  [key: string]: unknown;
}
const texts = BUNDLED_CATALOGUE_TEXTS;
const parsed = (from: CatalogueTexts) =>
  Object.fromEntries(Object.entries(from).map(([id, text]) => [id, JSON.parse(text) as unknown]));
/** The texts with one catalogue changed as data and written again. */
const changed = (id: string, change: (catalogue: Catalogue) => void): CatalogueTexts => {
  const catalogue = JSON.parse(texts[id as keyof typeof texts]) as Catalogue;
  change(catalogue);
  return { ...texts, [id]: JSON.stringify(catalogue) };
};
const at = (catalogue: Catalogue, index: number) => {
  const entry = catalogue.combinations[index];
  if (!entry) throw new Error(`No combination ${index}.`);
  return entry;
};
const refusal = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  }
  return 'accepted';
};
const sameProvider = (actual: CombinationProvider, expected: CombinationProvider) => {
  expect(actual.arrangements).toEqual(expected.arrangements);
  expect(JSON.stringify(actual.resetVars)).toBe(JSON.stringify(expected.resetVars));
  for (const id of DRAFT_ARRANGEMENTS) {
    expect(JSON.stringify(actual.list(id)), id).toBe(JSON.stringify(expected.list(id)));
    expect(JSON.stringify(actual.preview(id, 'white'))).toBe(JSON.stringify(expected.preview(id, 'white')));
    for (const dark of [true, false])
      expect(JSON.stringify(actual.resolve(id, { mode: 'system' }, dark))).toBe(
        JSON.stringify(expected.resolve(id, { mode: 'system' }, dark)),
      );
  }
};

let digest: string;
let full: CombinationProvider;
beforeAll(() => {
  digest = checkCatalogueTexts(texts);
  full = createCombinationProvider(parsed(texts));
}, 60_000);

describe('the bundled catalogues from their texts (sc-pstart, alpha.29)', () => {
  it('holds the twenty texts in the approved order, with no build digest outside a build', () => {
    expect(Object.keys(texts)).toEqual([...DRAFT_ARRANGEMENTS]);
    expect(BUILD_CHECKED_CATALOGUES).toBeNull();
  });

  it("the build's check accepts them and gives their digest", () => {
    expect(digest).toMatch(/^[0-9a-f]{64}$/u);
    expect(digest).toBe(catalogueTextsDigest(texts));
  });

  it("with the build's digest, gives exactly the full check's provider, frozen", () => {
    const provider = combinationProviderFromTexts(texts, digest);
    expect(isCombinationProvider(provider)).toBe(true);
    sameProvider(provider, full);
    const first = provider.list('console')[0];
    expect(Object.isFrozen(provider.list('console'))).toBe(true);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first?.tokens)).toBe(true);
  });

  it('with no build digest, runs the full check and gives the same provider', () => {
    sameProvider(combinationProviderFromTexts(texts, null), full);
  });

  const bad: [string, () => CatalogueTexts][] = [
    [
      'a role with no colour',
      () => changed('night', (c) => (at(c, 3).tokens['--frame-live-on-card'] = 'red')),
    ],
    ['a role missing', () => changed('studio', (c) => delete at(c, 0).tokens['--frame-next-on-card'])],
    ['an unknown field', () => changed('console', (c) => (at(c, 5)['extra'] = 1))],
    ['too few combinations', () => changed('mirror', (c) => (c.combinations = c.combinations.slice(0, 99)))],
    ['a third default', () => changed('paired-bays', (c) => (at(c, 12).default = true))],
    ['a catalogue missing', () => Object.fromEntries(Object.entries(texts).slice(1))],
  ];

  it.each(bad)('%s: refused with the old digest exactly as the full check refuses it', (_, make) => {
    const texts = make();
    const expected = refusal(() => createCombinationProvider(parsed(texts)));
    expect(expected).not.toBe('accepted');
    expect(refusal(() => combinationProviderFromTexts(texts, digest))).toBe(expected);
    expect(refusal(() => combinationProviderFromTexts(texts, null))).toBe(expected);
  });

  it.each(bad)("%s: the build's check refuses it in the full check's words", (_, make) => {
    const texts = make();
    expect(refusal(() => checkCatalogueTexts(texts))).toBe(
      refusal(() => createCombinationProvider(parsed(texts))),
    );
  });

  it('a text that is not JSON is refused whatever the digest', () => {
    const broken = { ...texts, night: texts.night.slice(0, -2) };
    expect(() => combinationProviderFromTexts(broken, digest)).toThrow(SyntaxError);
    expect(() => combinationProviderFromTexts(broken, catalogueTextsDigest(broken))).toThrow(SyntaxError);
  });

  it('the digest changes with any text, an arrangement name or their order', () => {
    const entries = Object.entries(texts);
    const swapped = [entries[1], entries[0], ...entries.slice(2)] as [string, string][];
    const renamed = entries.map(([id, text]) => [id === 'console' ? 'consolf' : id, text] as const);
    expect(catalogueTextsDigest({ ...texts, console: `${texts.console} ` })).not.toBe(digest);
    expect(catalogueTextsDigest(Object.fromEntries(swapped))).not.toBe(digest);
    expect(catalogueTextsDigest(Object.fromEntries(renamed))).not.toBe(digest);
  });
});
