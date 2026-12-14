/**
 * Role-independent generator plumbing. The final manifest and palette values are supplied by BUILD-SPEC and
 * the palette workers; this transport model does not select a default, generate a palette or certify AA.
 */
export interface LayoutTokenCombination {
  readonly layout: string;
  readonly id: string;
  readonly tokens: Readonly<Record<string, string>>;
}

export interface TokenRoleManifest {
  readonly version: number;
  readonly roles: readonly string[];
}

export interface GeneratedTokenCatalogue {
  readonly version: number;
  readonly combinations: readonly LayoutTokenCombination[];
}

export const OPAQUE_HEX_PATTERN = '^#[0-9a-fA-F]{6}$';
export const COMBINATION_ID_PATTERN = '^[a-z0-9]+(?:-[a-z0-9]+)*$';
const opaqueHex = new RegExp(OPAQUE_HEX_PATTERN, 'u');
const identifier = new RegExp(COMBINATION_ID_PATTERN, 'u');

function tokenCopy(tokens: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(
    Object.keys(tokens)
      .sort()
      .map((role) => {
        const value = tokens[role];
        if (typeof value !== 'string' || !opaqueHex.test(value))
          throw new Error(`Colour role ${role} needs an opaque six-digit hex value.`);
        return [role, value];
      }),
  );
}

function checkId(value: string): void {
  if (!identifier.test(value) || value.length > 80)
    throw new Error('A combination or arrangement id needs at most 80 kebab-case characters.');
}

/** The layout argument names an arrangement, not the existing Saral/Ek/Rekha density setting. */
export function layoutTokenVars(layout: string, combination: LayoutTokenCombination): Record<string, string> {
  if (layout !== combination.layout) throw new Error('The combination belongs to another arrangement.');
  checkId(layout);
  checkId(combination.id);
  return tokenCopy(combination.tokens);
}

export function generateTokenCatalogue(
  manifest: TokenRoleManifest,
  combinations: readonly LayoutTokenCombination[],
): GeneratedTokenCatalogue {
  if (!Number.isSafeInteger(manifest.version) || manifest.version < 1)
    throw new Error('The token manifest needs a positive integer version.');
  const roles = new Set(manifest.roles);
  if (roles.size !== manifest.roles.length) throw new Error('The token manifest has duplicate roles.');
  if (roles.size === 0) throw new Error('The token manifest is missing its roles.');
  const seen = new Set<string>();
  const prepared = combinations.map((combination) => {
    const key = JSON.stringify([combination.layout, combination.id]);
    if (seen.has(key)) throw new Error('The token catalogue has a duplicate arrangement/combination key.');
    seen.add(key);
    const missing = manifest.roles.filter((role) => !Object.hasOwn(combination.tokens, role));
    const extra = Object.keys(combination.tokens).filter((role) => !roles.has(role));
    if (missing.length > 0) throw new Error(`The combination is missing roles: ${missing.join(', ')}.`);
    if (extra.length > 0) throw new Error(`The combination has extra roles: ${extra.join(', ')}.`);
    return Object.freeze({
      layout: combination.layout,
      id: combination.id,
      tokens: Object.freeze(layoutTokenVars(combination.layout, combination)),
    });
  });
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  prepared.sort((a, b) => compare(a.layout, b.layout) || compare(a.id, b.id));
  return Object.freeze({ version: manifest.version, combinations: Object.freeze(prepared) });
}

export function serializeTokenCatalogue(
  manifest: TokenRoleManifest,
  combinations: readonly LayoutTokenCombination[],
): string {
  return `${JSON.stringify(generateTokenCatalogue(manifest, combinations), null, 2)}\n`;
}
