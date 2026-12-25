import { describe, expect, it } from 'vitest';
import { type Layers, type Paint, paintLayers } from './SlideLayerView';

/*
 * sc-pout (alpha.29, E197): a slide transition's frame writes only what changed on the two slides, the black and the
 * words. Across a dissolve only the opacities change: each slide's move and clip, and the outgoing slide's stacking,
 * are the same every frame and were written again at each one.
 */

/** A box that logs every style written (no page in a unit test: its inline style only). */
function box() {
  const writes: string[] = [];
  const values: Record<string, string> = {
    opacity: '',
    transform: '',
    clipPath: '',
    maskImage: '',
    filter: '',
    zIndex: '',
  };
  const style = new Proxy(values, {
    set(target, key, value: string) {
      writes.push(`${String(key)}=${value}`);
      target[String(key)] = value;
      return true;
    },
  });
  return { writes, element: { style } as unknown as HTMLDivElement };
}

const FULL = { x: 0, y: 0, width: 1920, height: 1080 };
const dissolve: Paint = {
  kind: 'dissolve',
  native: undefined,
  movement: 'calm',
  move: null,
  width: 1920,
  height: 1080,
  scaleIn: 1,
  scaleOut: 1,
  placeIn: FULL,
  placeOut: FULL,
};

describe('a slide transition paints only what changed', () => {
  it('the same frame again writes nothing; the next one only the opacities', () => {
    const coming = box();
    const going = box();
    const black = box();
    const els: Layers = {
      in: coming.element,
      out: going.element,
      black: black.element,
      wordsIn: null,
      wordsOut: null,
    };
    paintLayers(els, dissolve, 0.4);
    const all = [coming, going, black];
    const opacityOf = (b: ReturnType<typeof box>) =>
      (b.element.style as unknown as Record<string, string>)['opacity'] ?? '';
    const first = all.map(opacityOf);
    for (const b of all) b.writes.length = 0;
    paintLayers(els, dissolve, 0.4);
    expect(all.flatMap((b) => b.writes)).toEqual([]);
    expect(all.map(opacityOf)).toEqual(first);
    paintLayers(els, dissolve, 0.6);
    // Only opacities move in a dissolve.
    const written = all.flatMap((b) => b.writes);
    expect(written.length).toBeGreaterThan(0);
    expect(written.every((w) => w.startsWith('opacity='))).toBe(true);
  });

  it('a slide laid over the going one leaves that one as it is: only the coming one’s opacity is written (alpha.31)', () => {
    const coming = box();
    const going = box();
    const els: Layers = {
      in: coming.element,
      out: going.element,
      black: null,
      wordsIn: null,
      wordsOut: null,
    };
    const opacity = (b: ReturnType<typeof box>) => Number(b.element.style.opacity);
    paintLayers(els, dissolve, 0.3);
    const [share, other] = [opacity(coming), opacity(going)];
    expect(share + other).toBeCloseTo(1, 6);
    // The same share of the coming slide, over the going one whole: share x new + (1 - share) x old, as light for light.
    paintLayers(els, { ...dissolve, laid: true }, 0.3);
    expect([opacity(coming), opacity(going)]).toEqual([share, 1]);
    going.writes.length = coming.writes.length = 0;
    paintLayers(els, { ...dissolve, laid: true }, 0.6);
    expect(going.writes).toEqual([]);
    expect(coming.writes).toEqual([`opacity=${String(opacity(coming))}`]);
  });
});
