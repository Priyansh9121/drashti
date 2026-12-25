import { describe, expect, it } from 'vitest';
import { checkTokenCombination, generateTokenCatalogue } from './arrangements/layout-token-generator';

/*
 * sc-secrev (alpha.29): checkTokenCombination gives generateTokenCatalogue's exact refusal for any combination it is
 * handed, not only the plain ones a parse makes. A role the combination holds but does not list (not enumerable) must
 * not let an extra role through in its place: the generator names the extra role.
 */

const refusal = (run: () => unknown): string | null => {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

/** Tokens with `listed` as plain roles and `unlisted` as own roles that Object.keys does not list. */
function tokensOf(listed: Record<string, string>, unlisted: Record<string, string>): Record<string, string> {
  const tokens: Record<string, string> = { ...listed };
  for (const [role, value] of Object.entries(unlisted))
    Object.defineProperty(tokens, role, { value, enumerable: false });
  return tokens;
}

const roles = ['--frame-next-on-card', '--frame-live-on-card'];
const manifests = [{ version: 2, roles }, Object.freeze({ version: 2, roles: Object.freeze([...roles]) })];

describe('checkTokenCombination against generateTokenCatalogue, on combinations a parse never makes (sc-secrev)', () => {
  it.each(manifests.map((manifest, i) => [i === 0 ? 'mutable' : 'frozen', manifest] as const))(
    'an extra role in place of an unlisted one is refused as the generator refuses it (%s manifest)',
    (_kind, manifest) => {
      const combination = {
        layout: 'console',
        id: 'probe',
        tokens: tokensOf(
          { '--frame-next-on-card': '#f29a3a', '--zone-top-fg': '#ffffff' },
          { '--frame-live-on-card': '#ff5c5c' },
        ),
      };
      for (let i = 0; i < 2; i++) {
        const expected = refusal(() => generateTokenCatalogue(manifest, [combination]));
        expect(expected).toBe('The combination has extra roles: --zone-top-fg.');
        expect(refusal(() => checkTokenCombination(manifest, combination))).toBe(expected);
      }
    },
  );

  it.each(manifests.map((manifest, i) => [i === 0 ? 'mutable' : 'frozen', manifest] as const))(
    'an unlisted role and nothing extra: the same answer as the generator (%s manifest)',
    (_kind, manifest) => {
      const combination = {
        layout: 'console',
        id: 'probe',
        tokens: tokensOf({ '--frame-next-on-card': '#f29a3a' }, { '--frame-live-on-card': 'not a colour' }),
      };
      const expected = refusal(() => generateTokenCatalogue(manifest, [combination]));
      expect(refusal(() => checkTokenCombination(manifest, combination))).toBe(expected);
    },
  );
});
