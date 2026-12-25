import { describe, expect, it } from 'vitest';
import {
  declarationsOf,
  forcedColoursOnly,
  subjectMatches,
  windowStyleRules,
  windowStyleSheets,
} from '../../../../src/main/testing/style-rules/window-style-rules';

/*
 * LIVE's frame line drawn above the picture (GA28b, the owner's approved look; operator/live/live-corners.css,
 * warm-up.spec :491, sig4.spec.ts): the corners' box draws the line on its ::before, and the frame's own 2 px
 * border, under the picture, paints nothing, in every arrangement and colour set. In alpha.29 Pro's LIVE
 * (arrangement-live.css) coloured that border again (the zone's edge, rgb(200, 204, 211) in White), over GA28b's
 * transparent, and the picture's rounded clip covered its inner curve's antialiased pixels one way in one frame and
 * another in the next. Forced colours keep the frame's own border, as before. sig4.spec.ts measures it in the
 * window; this pins the rules it rests on in every style sheet of the window (source only).
 */

const FRAME = "[data-testid='live-preview']";

/** The border colours a rule's declarations give (border-color, border-top-color, ... and the border shorthands). */
const borderColours = (body: string) =>
  declarationsOf(body).filter(({ property }) =>
    /^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?$/u.test(property),
  );

/** The selector's subject is LIVE's frame itself: not something in it, not a pseudo-element. */
const subjectIsFrame = (selector: string) =>
  subjectMatches(selector, /\[data-testid=(['"])live-preview\1\]/u);

const sheets = windowStyleSheets();
const all = windowStyleRules();

describe('LIVE’s frame’s own border paints nothing under the picture (GA28b), in every arrangement', () => {
  it('reads the window’s style sheets, live-corners.css and arrangement-live.css among them', () => {
    const files = sheets.map((s) => s.file);
    expect(files).toContain('operator/live/live-corners.css');
    expect(files).toContain('operator/layout/columns/arrangement-live.css');
    expect(all.length).toBeGreaterThan(100);
  });

  it('draws the frame’s line on the corners’ box, above the picture, and leaves the frame’s border transparent', () => {
    const corners = all.filter((r) => r.file === 'operator/live/live-corners.css');
    const frame = corners.find((r) => r.selectors.join(', ') === FRAME);
    expect(frame?.media).toEqual(['@media not (forced-colors: active)']);
    expect(frame?.body).toBe('border-color: transparent;');
    const line = corners.find((r) => r.selectors.join(', ') === "[data-testid='live-corners']::before");
    expect(line?.media).toEqual(['@media not (forced-colors: active)']);
    expect(line?.body).toContain('border: 2px solid');
  });

  it('gives LIVE’s frame no other border colour outside forced colours, in any sheet (Pro’s LIVE among them)', () => {
    const coloured = all
      .filter((r) => !forcedColoursOnly(r.media) && r.selectors.some(subjectIsFrame))
      .flatMap((r) =>
        borderColours(r.body)
          .filter(({ value }) => value !== 'transparent')
          .map(({ property, value }) => `${r.file}: ${r.selectors.join(', ')} { ${property}: ${value} }`),
      );
    expect(coloured).toEqual([]);
  });
});
