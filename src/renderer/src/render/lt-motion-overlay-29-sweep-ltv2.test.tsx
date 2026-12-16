import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { sampleLtContext29 } from '../../../shared/lt-motion-29/conformance';
import { underlineInkMotion } from '../../../shared/lt-motion-29/underline-ink';
import { ltLineClip29 } from './lt-line-clip-29';
import type { Pose } from '../../../shared/lower-third-animations';
import {
  LT_LOGO_CUT_REACH_29,
  LtMotionOverlay29,
  LtMotionOverlayView29,
  ltLogoCutPath29,
  paintLtLogoHole29,
  paintLtNode29,
  type LtMotionTargets29,
  type LtPaintable29,
} from './lt-motion-overlay-29';

/*
 * sc-ltv2, the alpha.29 open-items sweep (A29-OPEN-ITEMS-SWEEP.md, section 1): the overlay's own items.
 */

/** The element drawn for a node, as markup. */
const nodeMarkup = (html: string, id: string): string => {
  const at = html.indexOf(`data-lt29-node="${id}"`);
  return at < 0 ? '' : html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1);
};

describe('a stroke ends as its scene says (A114)', () => {
  it("underline-ink's copy of the native ink ends round, as the native vector's stroke does", () => {
    const html = renderToStaticMarkup(
      createElement(LtMotionOverlay29, {
        id: 'underline-ink',
        nodes: underlineInkMotion.scene(sampleLtContext29()),
      }),
    );
    expect(nodeMarkup(html, 'ink')).toContain('stroke-linecap="round"');
    // Its on-air highlight is a light running along the ink, not a copy of it: it keeps the square-cut dash.
    expect(nodeMarkup(html, 'glow')).toContain('stroke-linecap="butt"');
  });

  it('a stroke with no cap in its scene stays butt, as every stroke was', () => {
    const html = renderToStaticMarkup(
      createElement(LtMotionOverlay29, {
        id: 'x',
        nodes: [
          { id: 'line', part: 'p0', kind: 'line', stroke: 'accent', strokeWidth: 2, rest: { x1: 0, x2: 10 } },
        ],
      }),
    );
    expect(nodeMarkup(html, 'line')).toContain('stroke-linecap="butt"');
  });
});

describe("a node's clip is taken on its own fill box (A216, contract: clipPath)", () => {
  const stand = () => {
    const style = {
      opacity: '',
      transform: '',
      transformOrigin: '',
      strokeDasharray: '',
      strokeDashoffset: '',
      clipPath: '',
    };
    const element: LtPaintable29 = {
      style,
      getAttribute: () => null,
      setAttribute: () => undefined,
    };
    return { element, style };
  };

  it('a frame paints an inset() clip on the fill box, never the stroke box; an empty clip stays empty', () => {
    const { element, style } = stand();
    paintLtNode29(element, { clipPath: 'inset(0 50% 0 0)' });
    expect(style.clipPath).toBe('inset(0 50% 0 0) fill-box');
    paintLtNode29(element, { clipPath: '' });
    expect(style.clipPath).toBe('');
    paintLtNode29(element, { clipPath: 'inset(0 0 0 10%) stroke-box' });
    expect(style.clipPath).toBe('inset(0 0 0 10%) stroke-box');
  });

  it('a clip at rest is drawn on the fill box too', () => {
    const html = renderToStaticMarkup(
      createElement(LtMotionOverlay29, {
        id: 'x',
        nodes: [
          {
            id: 'cell',
            part: 'p0',
            kind: 'rect',
            fill: 'ground',
            stroke: 'accent',
            strokeWidth: 1,
            rest: { x: 0, y: 0, width: 10, height: 10, clipPath: 'inset(0 0 0 25%)' },
          },
        ],
      }),
    );
    expect(nodeMarkup(html, 'cell')).toContain('clip-path:inset(0 0 0 25%) fill-box');
  });
});

describe("an item's panel clip on a look drawn line by line (A246)", () => {
  const band = { width: 1000, height: 200 };
  it("moves the band's clip into each line's own box", () => {
    // The clip's left edge at 50% of the band is 500 px; a line from 300 to 700 px is cut at half of it.
    expect(ltLineClip29('inset(0 0 0 50%)', { x: 300, y: 120, width: 400, height: 60 }, band)).toBe(
      'inset(0% 0% 0% 50%)',
    );
    // A line wholly left of the edge is wholly cut; wholly right of it, not at all.
    expect(ltLineClip29('inset(0 0 0 50%)', { x: 40, y: 20, width: 400, height: 80 }, band)).toBe(
      'inset(0% 0% 0% 100%)',
    );
    expect(ltLineClip29('inset(0 0 0 50%)', { x: 600, y: 20, width: 300, height: 80 }, band)).toBe(
      'inset(0% 0% 0% 0%)',
    );
    // Both sides (letter-spread's contraction), and top and bottom.
    expect(ltLineClip29('inset(10% 20% 30% 5%)', { x: 100, y: 60, width: 800, height: 100 }, band)).toBe(
      'inset(0% 12.5% 20% 0%)',
    );
  });

  it('leaves what it cannot place as it is: no clip, or a clip not in band percentages', () => {
    expect(ltLineClip29('', { x: 0, y: 0, width: 10, height: 10 }, band)).toBe('');
    expect(ltLineClip29('inset(0 0 0 20px)', { x: 0, y: 0, width: 10, height: 10 }, band)).toBe(
      'inset(0 0 0 20px)',
    );
    expect(ltLineClip29('inset(0 0 0 50%)', { x: 0, y: 0, width: 0, height: 10 }, band)).toBe(
      'inset(0 0 0 50%)',
    );
  });
});

describe("the logo cut takes the logo's own pose each frame (sweep B109)", () => {
  const logo = { x: 40, y: 20, width: 120, height: 100 };
  const markup = renderToStaticMarkup(
    createElement(LtMotionOverlayView29, {
      id: 'x',
      nodes: [
        { id: 'rule', part: 'p0', kind: 'line', stroke: 'accent', strokeWidth: 2, rest: { x1: 0, x2: 300 } },
      ],
      logo,
      cutId: 'cut',
    }),
  );
  /** A frame's view of the overlay, with the cut's square as the page draws it. */
  const stand = () => {
    const style = { opacity: '', transform: '', clipPath: '', transformOrigin: '50% 50%' };
    const hole = { isConnected: true, style };
    const targets = {
      svg: {
        style: { opacity: '', transform: '' },
        querySelector: (selector: string) => (selector === '[data-lt29-logo-hole]' ? hole : null),
      },
      nodes: new Map(),
    } as unknown as LtMotionTargets29;
    return { targets, style };
  };
  const pose = (fields: Partial<Pose>): Pose => ({
    opacity: 1,
    transform: '',
    clip: '',
    origin: '',
    ...fields,
  });

  it("follows the logo's transform (about its origin), opacity and clip", () => {
    const { targets, style } = stand();
    paintLtLogoHole29(
      targets,
      pose({
        opacity: 0.4,
        transform: 'translate(12px, -6px) scale(0.5)',
        clip: 'inset(0 50% 0 0)',
        origin: '0 0',
      }),
    );
    expect(style).toEqual({
      opacity: '0.4',
      transform: 'translate(12px, -6px) scale(0.5)',
      clipPath: 'inset(0 50% 0 0) fill-box',
      transformOrigin: '0 0',
    });
    // Landed: the square at its place, wholly cut, about its centre (the logo box's default origin).
    paintLtLogoHole29(targets, pose({}));
    expect(style).toEqual({ opacity: '', transform: '', clipPath: '', transformOrigin: '50% 50%' });
    // Gone (a logo at 0): nothing is cut, and no transform or clip is kept on it.
    paintLtLogoHole29(
      targets,
      pose({ opacity: 0, transform: 'scale(2)', clip: 'inset(10%)', origin: '0 0' }),
    );
    expect(style).toEqual({ opacity: '0', transform: '', clipPath: '', transformOrigin: '50% 50%' });
  });

  it('every ornament group is masked by it, and the mask is the cut over the whole band', () => {
    expect(markup).toContain('<g data-lt29-logo-cut="" mask="url(#cut)">');
    expect(markup).not.toContain('clip-path="url(');
  });

  it('at rest it lets through exactly the pixels the fixed cut did', () => {
    // The fixed cut: an even-odd path, the far square less the logo's square.
    const numbers = (text: string) => (text.match(/-?\d+(?:\.\d+)?/gu) ?? []).map(Number);
    const [, inner] = ltLogoCutPath29(logo).split('ZM');
    const [ix, iy, iw, ih] = numbers(inner ?? '');
    const fixed = (x: number, y: number) =>
      Math.abs(x) < LT_LOGO_CUT_REACH_29 &&
      Math.abs(y) < LT_LOGO_CUT_REACH_29 &&
      !(x > (ix ?? 0) && x < (ix ?? 0) + (iw ?? 0) && y > (iy ?? 0) && y < (iy ?? 0) + (ih ?? 0));
    // The mask at the landed pose (opacity 1, no transform or clip): white everywhere, black on its square.
    const white = /<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" fill="white">/u.exec(
      markup,
    );
    const black =
      /data-lt29-logo-hole="" x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" fill="black"/u.exec(
        markup,
      );
    const [wx, wy, ww, wh] = (white?.slice(1) ?? []).map(Number);
    const [bx, by, bw, bh] = (black?.slice(1) ?? []).map(Number);
    const inside = (x: number, y: number, rx = 0, ry = 0, rw = 0, rh = 0) =>
      x > rx && x < rx + rw && y > ry && y < ry + rh;
    const masked = (x: number, y: number) => inside(x, y, wx, wy, ww, wh) && !inside(x, y, bx, by, bw, bh);
    let pixels = 0;
    for (let x = 0.5; x < 400; x += 1)
      for (let y = 0.5; y < 200; y += 1) {
        expect(masked(x, y), `${String(x)}, ${String(y)}`).toBe(fixed(x, y));
        pixels++;
      }
    expect(pixels).toBe(80_000);
    // The cut square itself: 120 x 100 px of the 400 x 200 sampled.
    let cut = 0;
    for (let x = 0.5; x < 400; x += 1) for (let y = 0.5; y < 200; y += 1) if (!masked(x, y)) cut++;
    expect(cut).toBe(12_000);
  });
});
