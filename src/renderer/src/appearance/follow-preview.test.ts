import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BLACK, WHITE, BUILT_IN } from '../../../shared/appearance/appearances';
import { FollowPreview } from './AppearanceDialog';
import { AppearancePreview } from './AppearancePreview';
import { DepthPreview } from './DepthPreview';
import type { Appearance } from '../../../shared/appearance/appearances';
import { plainZones } from '../../../shared/appearance/zones';
import { deriveAppearance } from '../../../shared/appearance/derive';
import { contrastRatio, over } from '../../../shared/contrast';

/*
 * The Appearance window's real Follow picture uses Black and White's native palettes in the same rounded Depth
 * structure as named/custom choices. These rendering checks retain the static picture, accessible-name and
 * no-blur/no-gradient contracts while replacing only the superseded fixed ground/header/bar/ring drawing.
 */

interface Tag {
  attrs: Record<string, string>;
}
/** Every opening tag of the markup, with its attributes. */
function tags(html: string): Tag[] {
  return [...html.matchAll(/<([a-z]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>/gu)].map((m) => ({
    attrs: Object.fromEntries(
      [...(m[2] ?? '').matchAll(/([\w-]+)(?:="([^"]*)")?/gu)].map((a) => [a[1] ?? '', a[2] ?? '']),
    ),
  }));
}
/** A style attribute as its declarations. */
const styleOf = (t: Tag | undefined): Record<string, string> =>
  Object.fromEntries(
    (t?.attrs['style'] ?? '')
      .split(';')
      .filter((d) => d.includes(':'))
      .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
  );
const classes = (t: Tag | undefined) => (t?.attrs['class'] ?? '').split(/\s+/u);

/** Follow the computer's two pictures, each as its tags from its root on. */
function pictures(): Tag[][] {
  const all = tags(renderToStaticMarkup(createElement(FollowPreview)));
  const roots = all.flatMap((t, i) => (t.attrs['data-testid'] === 'appearance-preview' ? [i] : []));
  return roots.map((at, n) => all.slice(at, roots[n + 1] ?? all.length));
}
const part = (picture: Tag[], name: string) => picture.find((t) => t.attrs['data-part'] === name);

describe('the Appearance window: Follow the computer’s picture', () => {
  it('draws Black and White in Depth on their native ground, in that order, with White’s one exact ground', () => {
    const drawn = pictures();
    expect(drawn).toHaveLength(2);
    for (const [picture, appearance] of [
      [drawn[0] ?? [], BLACK],
      [drawn[1] ?? [], WHITE],
    ] as const) {
      expect(picture[0]?.attrs['data-look'], `${appearance.name}: drawn in Depth`).toBe('depth');
      expect(styleOf(picture[0])['background'], `${appearance.name}: native ground`).toBe(
        appearance.colours.ink,
      );
      expect(picture[0]?.attrs['aria-hidden'], `${appearance.name}: the choice names this picture`).toBe(
        'true',
      );
    }
    // A light cream since alpha.28 (12 Dec, the owner on the warm white: “this is tooo white”).
    expect(styleOf(drawn[1]?.[0])['background'], 'White stays exactly its cream').toBe('#f3eee3');
  });

  it('draws rounded native-zone columns with static native edges and no layout border', () => {
    for (const [picture, appearance] of [
      [pictures()[0] ?? [], BLACK],
      [pictures()[1] ?? [], WHITE],
    ] as const) {
      for (const zone of ['left', 'middle', 'right'] as const) {
        const colours = appearance.zones[zone];
        const background = zone === 'middle' ? colours.panel : colours['panel-2'];
        const shadow =
          appearance.base === 'light' ? `inset 0 0 0 1px ${colours.line}` : 'inset 0 1px 0 #ffffff17';
        const column = part(picture, zone);
        expect(styleOf(column), `${appearance.name}: ${zone} keeps its native paint`).toMatchObject({
          background,
          'border-color': colours.line,
          'box-shadow': shadow,
        });
        expect(classes(column), `${appearance.name}: ${zone} has no layout border`).not.toContain('border');
        expect(
          classes(column).some((name) => /^rounded-\[\d+px\]$/u.test(name)),
          `${appearance.name}: ${zone} rounded`,
        ).toBe(true);
        if (appearance.id === 'white')
          expect(contrastRatio(colours.line, background), `White: ${zone} crisp edge`).toBeGreaterThanOrEqual(
            3,
          );
      }
      const header = part(picture, 'header');
      const bar = part(picture, 'bar');
      expect(styleOf(header), `${appearance.name}: native header`).toMatchObject({
        'background-color': appearance.decoration.header,
        'border-color': appearance.colours.line,
      });
      expect(styleOf(bar), `${appearance.name}: native layer bar`).toMatchObject({
        background: appearance.zones.bar.panel,
        'border-color': appearance.zones.bar.line,
      });
      expect(classes(header), `${appearance.name}: native header edge`).toContain('border-b');
      expect(classes(bar), `${appearance.name}: native layer-bar edge`).toContain('border-t');
    }
  });

  it('keeps each Depth column an edge in forced colours, where the system drops its fill and its shadow', () => {
    // Follow's two pictures and every built-in choice's card (AppearanceDialog draws each in Depth): in a Windows
    // contrast theme a column's panel colour becomes the Canvas and its shadow none, so an edge is all that draws it.
    const cards = BUILT_IN.map((appearance) =>
      tags(renderToStaticMarkup(createElement(AppearancePreview, { appearance, depth: true }))),
    );
    for (const [n, picture] of [...pictures(), ...cards].entries())
      for (const zone of ['left', 'middle', 'right'] as const)
        expect(classes(part(picture, zone)), `picture ${String(n)}: ${zone}`).toContain(
          'forced-colors:border',
        );
  });

  it('keeps the measured LIVE frame/ring and contains no gradients, blurred shadows or motion', () => {
    for (const [picture, appearance] of [
      [pictures()[0] ?? [], BLACK],
      [pictures()[1] ?? [], WHITE],
    ] as const) {
      const ring =
        appearance.base === 'dark'
          ? `color-mix(in srgb, ${appearance.colours['live-edge']} 45%, transparent)`
          : '#d42a314b';
      const live = styleOf(part(picture, 'live'));
      expect(live['border-color'], `${appearance.name}: LIVE frame`).toBe(appearance.colours['live-edge']);
      expect(live['box-shadow'], `${appearance.name}: LIVE ring`).toBe(`0 0 0 1px ${ring}`);
      const panel = appearance.zones.right['panel-2'];
      const compositeRing = over(
        appearance.base === 'dark' ? appearance.colours['live-edge'] : '#d42a31',
        appearance.base === 'dark' ? 0.45 : 75 / 255,
        panel,
      );
      expect(contrastRatio(compositeRing, panel), `${appearance.name}: ring contrast`).toBeGreaterThanOrEqual(
        1.5,
      );
      expect(
        contrastRatio(appearance.colours['live-edge'], panel),
        `${appearance.name}: frame contrast`,
      ).toBeGreaterThanOrEqual(3);
      const styles = picture.map((tag) => tag.attrs['style'] ?? '').join(';');
      expect(styles, `${appearance.name}: no gradient`).not.toMatch(/gradient\(/u);
      expect(styles, `${appearance.name}: static drawing`).not.toMatch(
        /(?:animation|transition|filter|will-change):/u,
      );
      const allowedShadows = new Set([
        `0 0 0 1px ${ring}`,
        ...(['left', 'middle', 'right'] as const).map((zone) =>
          appearance.base === 'light'
            ? `inset 0 0 0 1px ${appearance.zones[zone].line}`
            : 'inset 0 1px 0 #ffffff17',
        ),
      ]);
      for (const shadow of picture
        .map((tag) => styleOf(tag)['box-shadow'])
        .filter((value) => value !== undefined))
        expect(
          allowedShadows.has(shadow),
          `${appearance.name}: only the exact static edge/ring, no blur`,
        ).toBe(true);
    }
  });

  it('retains the flat component fallback when Depth is not requested', () => {
    for (const appearance of [BLACK, WHITE]) {
      const [root] = tags(renderToStaticMarkup(createElement(AppearancePreview, { appearance })));
      expect(root?.attrs['data-look'], `${appearance.name}: explicit component fallback`).toBeUndefined();
      expect(styleOf(root)['background'], `${appearance.name}: its native ground`).toBe(
        appearance.colours.ink,
      );
    }
  });
});

const pureColours = {
  ...WHITE.colours,
  ink: '#ffffff',
  panel: '#ffffff',
  'panel-2': '#ffffff',
  'panel-3': '#ffffff',
  line: '#85898f',
};
const PURE_WHITE: Appearance = {
  ...WHITE,
  name: 'Pure White fixture',
  colours: pureColours,
  zones: plainZones(pureColours),
};
const PALETTE_PREVIEWS: readonly Appearance[] = [
  ...BUILT_IN,
  deriveAppearance({
    id: 'own-placeholder-dark',
    name: 'Placeholder own dark',
    base: 'dark',
    accent: '#16a3a0',
    second: '#3aa0d8',
  }),
  deriveAppearance({
    id: 'own-placeholder-light',
    name: 'Placeholder own light',
    base: 'light',
    accent: '#16a3a0',
    second: '#3aa0d8',
  }),
  PURE_WHITE,
];

const COMBO_CORNER: Readonly<Record<string, string>> = {
  parijat: 'rounded-[7px]',
  'raat-rani': 'rounded-[7px]',
  diya: 'rounded-none',
  jyot: 'rounded-none',
};

describe('prepared Depth previews: existing depth field can activate every palette only with matching CSS', () => {
  it.each(PALETTE_PREVIEWS)(
    '$name ($id): retains native ground, zones, header, band, primary and measured LIVE frame/ring',
    (a) => {
      // Variable props deliberately allow the feature's red before the optional prop is implemented.
      const props = { appearance: a, depth: true };
      const picture = tags(renderToStaticMarkup(createElement(AppearancePreview, props)));
      expect(picture[0]?.attrs['data-look']).toBe('depth');
      expect(styleOf(picture[0])['background']).toBe(a.colours.ink);
      expect(picture[0]?.attrs['aria-hidden']).toBe('true');
      expect(styleOf(part(picture, 'header'))['background-color']).toBe(a.decoration.header);
      for (const zone of ['left', 'middle', 'right'] as const) {
        expect(styleOf(part(picture, zone))['background']).toBe(
          zone === 'middle' ? a.zones[zone].panel : a.zones[zone]['panel-2'],
        );
        // alpha.28 UI P6 (AP1): the four combos whose one detail is their corners draw them (looks-combos.css).
        expect(classes(part(picture, zone))).toContain(COMBO_CORNER[a.id] ?? 'rounded-[4px]');
        expect(styleOf(part(picture, zone))['box-shadow'], `${a.name}: ${zone} native edge`).toBe(
          a.base === 'light' ? `inset 0 0 0 1px ${a.zones[zone].line}` : 'inset 0 1px 0 #ffffff17',
        );
      }
      expect(styleOf(part(picture, 'bar'))['background']).toBe(a.zones.bar.panel);
      const ring =
        a.base === 'dark' ? `color-mix(in srgb, ${a.colours['live-edge']} 45%, transparent)` : '#d42a314b';
      const live = styleOf(part(picture, 'live'));
      expect(live['border-color']).toBe(a.colours['live-edge']);
      expect(live['box-shadow']).toBe(`0 0 0 1px ${ring}`);
      const panel = a.zones.right['panel-2'];
      const ringPaint = over(
        a.base === 'dark' ? a.colours['live-edge'] : '#d42a31',
        a.base === 'dark' ? 0.45 : 75 / 255,
        panel,
      );
      expect(contrastRatio(ringPaint, panel)).toBeGreaterThanOrEqual(1.5);
      expect(contrastRatio(a.colours['live-edge'], panel)).toBeGreaterThanOrEqual(3);
      const allStyles = picture.map((t) => t.attrs['style'] ?? '').join(';');
      // One's own has its metal's line there, as the bar itself has (alpha.31), not the three pieces it had.
      const own = a.id.startsWith('own-');
      const band = picture.some((tag) => tag.attrs['data-testid'] === 'appearance-preview-band');
      expect(band).toBe(!own && a.decoration.band.length > 0);
      for (const colour of own ? [] : a.decoration.band) expect(allStyles).toContain(`background:${colour}`);
      expect(allStyles).toContain(`background:${a.colours.primary}`);
      expect(contrastRatio(a.colours.primary, a.colours['on-primary'])).toBeGreaterThanOrEqual(4.5);
      expect(picture.flatMap((t) => (t.attrs['tabindex'] === undefined ? [] : [t]))).toEqual([]);
      expect(allStyles).not.toMatch(/(?:animation|transition|filter|will-change):/u);
    },
  );

  it.each([BLACK, BUILT_IN.find((a) => a.id === 'dhaja') ?? BLACK, PURE_WHITE])(
    '$name: prepared Follow rendering uses the same palette structure',
    (appearance) => {
      const props = { appearance };
      const picture = tags(renderToStaticMarkup(createElement(DepthPreview, props)));
      expect(picture[0]?.attrs['data-look']).toBe('depth');
      expect(styleOf(picture[0])['background']).toBe(appearance.colours.ink);
      expect(styleOf(part(picture, 'header'))['background-color']).toBe(appearance.decoration.header);
    },
  );
});
