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

/**
 * A manifest's roles, as a set, once its version and roles are checked. Kept for a frozen manifest and its frozen
 * roles (as the catalogue entry check's own, one per arrangement: sc-pstart, alpha.29), which can never change.
 */
const checkedRoles = new WeakMap<TokenRoleManifest, ReadonlySet<string>>();
function manifestRoles(manifest: TokenRoleManifest): ReadonlySet<string> {
  const kept = checkedRoles.get(manifest);
  if (kept) return kept;
  if (!Number.isSafeInteger(manifest.version) || manifest.version < 1)
    throw new Error('The token manifest needs a positive integer version.');
  const roles = new Set(manifest.roles);
  if (roles.size !== manifest.roles.length) throw new Error('The token manifest has duplicate roles.');
  if (roles.size === 0) throw new Error('The token manifest is missing its roles.');
  if (Object.isFrozen(manifest) && Object.isFrozen(manifest.roles)) checkedRoles.set(manifest, roles);
  return roles;
}

/** A combination's roles against the manifest's: none missing, none extra. */
function checkRoles(
  manifest: TokenRoleManifest,
  roles: ReadonlySet<string>,
  combination: LayoutTokenCombination,
): void {
  const missing = manifest.roles.filter((role) => !Object.hasOwn(combination.tokens, role));
  const extra = Object.keys(combination.tokens).filter((role) => !roles.has(role));
  if (missing.length > 0) throw new Error(`The combination is missing roles: ${missing.join(', ')}.`);
  if (extra.length > 0) throw new Error(`The combination has extra roles: ${extra.join(', ')}.`);
}

/** The arrangement/combination key a catalogue holds once. */
function combinationKey(combination: LayoutTokenCombination): string {
  return JSON.stringify([combination.layout, combination.id]);
}

export function generateTokenCatalogue(
  manifest: TokenRoleManifest,
  combinations: readonly LayoutTokenCombination[],
): GeneratedTokenCatalogue {
  const roles = manifestRoles(manifest);
  const seen = new Set<string>();
  const prepared = combinations.map((combination) => {
    const key = combinationKey(combination);
    if (seen.has(key)) throw new Error('The token catalogue has a duplicate arrangement/combination key.');
    seen.add(key);
    checkRoles(manifest, roles, combination);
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

/**
 * What generateTokenCatalogue(manifest, [combination]) would refuse, refused the same way (the same error, from the
 * same check first), without making the catalogue: its sorted, frozen copy of the roles is made only to name the first
 * role whose value is wrong. For a schema's check of each entry (sc-pstart, alpha.29: Main checks over 2,000 bundled
 * entries before its first window).
 */
export function checkTokenCombination(
  manifest: TokenRoleManifest,
  combination: LayoutTokenCombination,
): void {
  const roles = manifestRoles(manifest);
  combinationKey(combination);
  const { tokens } = combination;
  const keys = Object.keys(tokens);
  // As many listed roles as the manifest has, each one of its roles, is every role and no other: checkRoles would find
  // nothing missing and nothing extra. Otherwise it says what is. (Asked of the listed roles, not of the manifest's:
  // a role held but not listed must not let an extra one through in its place, sc-secrev.)
  if (keys.length !== roles.size || !keys.every((role) => roles.has(role)))
    checkRoles(manifest, roles, combination);
  checkId(combination.layout);
  checkId(combination.id);
  for (const role of keys) {
    const value = tokens[role];
    // The copy's own check, in its (sorted) order, says which role is wrong.
    if (typeof value !== 'string' || !opaqueHex.test(value)) tokenCopy(tokens);
  }
}

export function serializeTokenCatalogue(
  manifest: TokenRoleManifest,
  combinations: readonly LayoutTokenCombination[],
): string {
  return `${JSON.stringify(generateTokenCatalogue(manifest, combinations), null, 2)}\n`;
}
