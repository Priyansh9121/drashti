import { describe, expect, it } from 'vitest';
import type { AnimationFrame } from '../../../../shared/lower-thirds/designs/lower-third-animations';
import { paintReviewedWords, type ReviewedPaintTargets } from './lower-third-29-paint';

/*
 * sc-pout (alpha.29, A228): a reviewed lower third's frame writes only what changed. The same frame painted again (a
 * loop that holds a pose, or a part that does not move in it) writes nothing: no style, no custom property and no data
 * attribute (a data attribute written, even to the same value, is a change the page's styles are checked against).
 */

/** An element that logs every write: its styles, its custom properties and its data attributes. */
function face() {
  const writes: string[] = [];
  const values: Record<string, string> = {};
  const custom = new Map<string, string>();
  const style = new Proxy(values, {
    set(target, key, value: string) {
      writes.push(`style.${String(key)}=${value}`);
      target[String(key)] = value;
      return true;
    },
    get(target, key) {
      if (key === 'setProperty')
        return (name: string, value: string) => {
          writes.push(`${name}=${value}`);
          custom.set(name, value);
        };
      if (key === 'getPropertyValue') return (name: string) => custom.get(name) ?? '';
      return target[String(key)] ?? '';
    },
  });
  const data: Record<string, string> = {};
  const dataset = new Proxy(data, {
    set(target, key, value: string) {
      writes.push(`data.${String(key)}=${value}`);
      target[String(key)] = value;
      return true;
    },
  });
  return { writes, element: { style, dataset } as unknown as HTMLElement };
}

const frame = (caretLeft: number): AnimationFrame =>
  ({
    reviewed: {
      words: () => ({ opacity: 0.5, transform: 'translateY(4px)', clip: 'inset(0 10% 0 0)', origin: '' }),
      parts: {
        accent: { kind: 'glint', xp: 40 },
        flare: { kind: 'under' },
        caret: { left: caretLeft, op: 1 },
      },
    },
  }) as unknown as AnimationFrame;

describe('a reviewed lower third paints only what changed', () => {
  it('the same frame again writes nothing', () => {
    const inner = face();
    const mask = face();
    const accent = face();
    const flare = face();
    const caret = face();
    const targets: ReviewedPaintTargets = {
      words: [{ inner: inner.element, mask: mask.element, index: 0 }],
      contexts: new Map(),
      accent: accent.element,
      flare: flare.element,
      caret: caret.element,
    };
    paintReviewedWords(targets, frame(20));
    expect(inner.writes).toEqual(['style.opacity=0.5', 'style.transform=translateY(4px)']);
    expect(mask.writes).toEqual(['style.clipPath=inset(0 10% 0 0)']);
    expect(accent.writes).toEqual(['data.lt29Kind=glint', '--lt29-glint=40%']);
    expect(flare.writes).toEqual(['data.lt29Kind=under']);
    expect(caret.writes).toEqual(['style.opacity=1', 'style.transform=translateX(20%)']);
    const all = [inner, mask, accent, flare, caret];
    for (const f of all) f.writes.length = 0;
    paintReviewedWords(targets, frame(20));
    expect(all.flatMap((f) => f.writes)).toEqual([]);
    // A moved caret: only its move is written.
    paintReviewedWords(targets, frame(30));
    expect(all.flatMap((f) => f.writes)).toEqual(['style.transform=translateX(30%)']);
  });
});
