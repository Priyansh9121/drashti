import { describe, expect, it } from 'vitest';
import { generateTokenCatalogue, layoutTokenVars, serializeTokenCatalogue } from './layout-token-generator';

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
