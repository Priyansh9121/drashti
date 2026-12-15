import { describe, expect, it } from 'vitest';
import {
  checkTokenCombination,
  generateTokenCatalogue,
  layoutTokenVars,
  serializeTokenCatalogue,
} from './layout-token-generator';

describe('layout colour-combination generator plumbing', () => {
  it('transports the selected combination’s supplied context and card-frame roles without an old-ground mapping', () => {
    // Transport probes, not a generated or AA-certified operator palette.
    const tokens = {
      '--tool-audio-chrome': '#123456',
      '--tool-audio-on-chrome': '#abcdef',
      '--frame-live-on-card': '#ff5c5c',
      '--frame-next-on-card': '#f29a3a',
    };
    expect(layoutTokenVars('daylight', { layout: 'daylight', id: 'transport-probe', tokens })).toEqual(
      tokens,
    );
  });

  it('rejects a combination from another arrangement instead of silently selecting an old ground', () => {
    expect(() =>
      layoutTokenVars('console', {
        layout: 'night',
        id: 'other-arrangement-probe',
        tokens: { '--tool-audio-chrome': '#123456' },
      }),
    ).toThrow(/arrangement/iu);
  });

  it('returns a separate role map so a consumer cannot overwrite the source combination', () => {
    const tokens = { '--tool-audio-chrome': '#123456' };
    const vars = layoutTokenVars('console', { layout: 'console', id: 'copy-probe', tokens });
    expect(vars).toEqual(tokens);
    expect(vars).not.toBe(tokens);
    vars['--tool-audio-chrome'] = '#abcdef';
    expect(tokens['--tool-audio-chrome']).toBe('#123456');
  });

  const manifest = { version: 2, roles: ['--frame-next-on-card', '--frame-live-on-card'] };
  const consoleProbe = {
    layout: 'console',
    id: 'console',
    tokens: { '--frame-next-on-card': '#f29a3a', '--frame-live-on-card': '#ff5c5c' },
  };

  it('generates a canonical copy independent of source role and entry order', () => {
    const other = { ...consoleProbe, id: 'another-probe' };
    const result = generateTokenCatalogue(manifest, [consoleProbe, other]);
    expect(result).toEqual({ version: 2, combinations: [other, consoleProbe] });
    expect(Object.keys(result.combinations[0]?.tokens ?? {})).toEqual([
      '--frame-live-on-card',
      '--frame-next-on-card',
    ]);
    expect(result.combinations[1]?.tokens).not.toBe(consoleProbe.tokens);
  });

  it('rejects missing and extra roles instead of adding defaults or dropping supplied data', () => {
    expect(() =>
      generateTokenCatalogue(manifest, [{ ...consoleProbe, tokens: { '--frame-live-on-card': '#ff5c5c' } }]),
    ).toThrow(/missing/iu);
    expect(() =>
      generateTokenCatalogue(manifest, [
        { ...consoleProbe, tokens: { ...consoleProbe.tokens, '--zone-top-fg': '#ffffff' } },
      ]),
    ).toThrow(/extra/iu);
  });

  it('rejects duplicate manifest roles and duplicate arrangement/combination keys', () => {
    expect(() => generateTokenCatalogue({ version: 2, roles: ['--same', '--same'] }, [])).toThrow(
      /duplicate/iu,
    );
    expect(() => generateTokenCatalogue(manifest, [consoleProbe, consoleProbe])).toThrow(/duplicate/iu);
  });

  it.each(['#fff', '#ff5c5c80', 'transparent', 'var(--old-role)', 'rgba(1,2,3,0.5)'])(
    'rejects an unresolved or non-opaque six-digit role value: %s',
    (value) => {
      expect(() =>
        generateTokenCatalogue(manifest, [
          { ...consoleProbe, tokens: { ...consoleProbe.tokens, '--frame-live-on-card': value } },
        ]),
      ).toThrow(/opaque/iu);
    },
  );

  it('serializes deterministic transport data without claiming numeric validation or installation', () => {
    const expected = {
      version: 2,
      combinations: [
        {
          layout: 'console',
          id: 'console',
          tokens: { '--frame-live-on-card': '#ff5c5c', '--frame-next-on-card': '#f29a3a' },
        },
      ],
    };
    expect(serializeTokenCatalogue(manifest, [consoleProbe])).toBe(`${JSON.stringify(expected, null, 2)}\n`);
  });
});

describe('checkTokenCombination: the one-entry catalogue’s refusals, without the catalogue (sc-pstart)', () => {
  /** The error's message a call throws, or null. */
  const refusal = (run: () => unknown): string | null => {
    try {
      run();
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  const roles = ['--frame-next-on-card', '--frame-live-on-card', '--tool-audio-chrome'];
  const good = {
    '--frame-next-on-card': '#f29a3a',
    '--frame-live-on-card': '#ff5c5c',
    '--tool-audio-chrome': '#123456',
  };
  const entry = (tokens: Record<string, string>, id = 'probe', layout = 'console') => ({
    layout,
    id,
    tokens,
  });
  const cases: [string, { version: number; roles: readonly string[] }, ReturnType<typeof entry>, boolean][] =
    [
      ['every role, each opaque', { version: 2, roles }, entry(good), false],
      [
        'a role missing',
        { version: 2, roles },
        entry({ '--frame-live-on-card': '#ff5c5c', '--tool-audio-chrome': '#123456' }),
        true,
      ],
      ['a role extra', { version: 2, roles }, entry({ ...good, '--zone-top-fg': '#ffffff' }), true],
      [
        'as many roles, one of them another',
        { version: 2, roles },
        entry({
          '--frame-next-on-card': '#f29a3a',
          '--frame-live-on-card': '#ff5c5c',
          '--zone-top-fg': '#ffffff',
        }),
        true,
      ],
      [
        'two values wrong, the first in sorted order named',
        { version: 2, roles },
        entry({
          '--tool-audio-chrome': '#fff',
          '--frame-next-on-card': 'transparent',
          '--frame-live-on-card': '#ff5c5c',
        }),
        true,
      ],
      [
        'a value with alpha',
        { version: 2, roles },
        entry({ ...good, '--frame-live-on-card': '#ff5c5c80' }),
        true,
      ],
      ['a combination id that is not kebab-case', { version: 2, roles }, entry(good, 'Not Kebab'), true],
      ['a combination id over 80 characters', { version: 2, roles }, entry(good, 'a'.repeat(81)), true],
      [
        'an arrangement id that is not kebab-case',
        { version: 2, roles },
        entry(good, 'probe', 'Console'),
        true,
      ],
      ['a manifest version of 0', { version: 0, roles }, entry(good), true],
      [
        'a manifest with a duplicate role',
        { version: 2, roles: [...roles, roles[0] ?? ''] },
        entry(good),
        true,
      ],
      ['a manifest with no roles', { version: 2, roles: [] }, entry({}), true],
    ];

  it.each(cases)('%s: the same answer as generateTokenCatalogue', (_name, made, combination, refused) => {
    for (const manifest of [made, Object.freeze({ ...made, roles: Object.freeze([...made.roles]) })]) {
      // Twice each: a frozen manifest's roles are kept after a first check that passed, and never after one that failed.
      for (let i = 0; i < 2; i++) {
        const expected = refusal(() => generateTokenCatalogue(manifest, [combination]));
        expect(expected !== null).toBe(refused);
        expect(refusal(() => checkTokenCombination(manifest, combination))).toBe(expected);
      }
    }
  });

  it('names the first wrong role in sorted order, as the catalogue’s own copy does', () => {
    const tokens = {
      '--tool-audio-chrome': '#fff',
      '--frame-next-on-card': 'transparent',
      '--frame-live-on-card': '#ff5c5c',
    };
    expect(refusal(() => checkTokenCombination({ version: 2, roles }, entry(tokens)))).toBe(
      'Colour role --frame-next-on-card needs an opaque six-digit hex value.',
    );
  });
});
