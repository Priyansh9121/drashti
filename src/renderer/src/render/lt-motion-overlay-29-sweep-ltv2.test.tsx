import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { sampleLtContext29 } from '../../../shared/lt-motion-29/conformance';
import { underlineInkMotion } from '../../../shared/lt-motion-29/underline-ink';
import { ltLineClip29 } from './lt-line-clip-29';
import { LtMotionOverlay29, paintLtNode29, type LtPaintable29 } from './lt-motion-overlay-29';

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
