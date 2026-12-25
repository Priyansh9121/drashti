import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ltMotion29, ltMotionIds29 } from '../../../../../shared/lower-thirds/motion/kit';
import type { LtNode29, LtRect29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import { LtMotionOverlayView29, ltOrnamentRuns29, type LtWordsCap29 } from './lt-motion-overlay-29';

/*
 * The logo's cut (sweep B109, a mask) and the words' cap (D159, a mask) on one run of ornaments. The logo is measured
 * in the overlay's own state, after its first commit; the view reads its paint targets once per drawing of its own
 * (readLtMotionTargets29), and the words' ink is the view's (a drawing of its own, its targets read anew). So the logo
 * arriving, with or without a cap, must change only a group's mask, never the markup's shape: React keeps a node's
 * element only while every element on its path keeps its type and key, and a node it mounts anew is not the one the
 * view paints. Placeholder geometry only.
 */

const ctx = sampleLtContext29({ movement: 'bold' });
const LINES: readonly (LtRect29 | null)[] = [
  { x: 46, y: 30, width: 424, height: 80 },
  { x: 46, y: 132, width: 364, height: 50 },
];
const LOGO: LtRect29 = { x: 0, y: 0, width: 120, height: 120 };
const scene = (id: string) => ltMotion29(id)?.scene(ctx) ?? [];
/** Every run kept to half its strength over both lines' ink. */
const halfCap = (id: string): LtWordsCap29 => ({
  lines: LINES,
  runs: ltOrnamentRuns29(scene(id)).map(() => [0.5, 0.5]),
});
const props = (id: string, cap: LtWordsCap29 | null, logo: LtRect29 | null) => ({
  id,
  nodes: scene(id),
  cap,
  logo,
  cutId: 'cut',
});

/**
 * Each scene node's place in the element tree, as React matches it from one drawing to the next: from the root, each
 * element's type and key, and the slot of an unkeyed child or nested list. Equal places: the same element.
 */
function places(tree: ReactNode): Map<string, string> {
  const found = new Map<string, string>();
  const walk = (child: ReactNode, path: readonly string[], slot: number | null) => {
    if (Array.isArray(child)) {
      const here = slot === null ? path : [...path, `[${String(slot)}]`];
      (child as ReactNode[]).forEach((item, i) => {
        walk(item, here, i);
      });
      return;
    }
    if (!isValidElement(child)) return;
    const element = child as ReactElement<{ children?: ReactNode; node?: LtNode29 }>;
    const type = typeof element.type === 'string' ? element.type : (element.type as { name?: string }).name;
    const at =
      element.key !== null ? `${String(type)}#${element.key}` : `${String(type)}@${String(slot ?? 0)}`;
    const here = [...path, at];
    if (element.props.node) found.set(element.props.node.id, here.join(' / '));
    walk(element.props.children, here, null);
  };
  walk(tree, [], null);
  return found;
}
/** The overlay's tree for these props (its markup function holds no state, so it is called as React would). */
const tree = (id: string, cap: LtWordsCap29 | null, logo: LtRect29 | null) =>
  (LtMotionOverlayView29 as (p: ReturnType<typeof props>) => ReactNode)(props(id, cap, logo));
const markup = (id: string, cap: LtWordsCap29 | null, logo: LtRect29 | null) =>
  renderToStaticMarkup(createElement(LtMotionOverlayView29, props(id, cap, logo)));

describe('a logo and the words’ cap on one run (B109, D159)', () => {
  const ids = ltMotionIds29().filter((id) => ltOrnamentRuns29(scene(id)).length > 0);

  it('the places model React: a node keeps its place across drawings, and a group wrapped round it moves it', () => {
    const base = places(tree(ids[0] ?? '', null, null));
    expect(base.size).toBe(scene(ids[0] ?? '').length);
    const wrapped = places(createElement('g', null, tree(ids[0] ?? '', null, null)));
    for (const [id, place] of base) expect(wrapped.get(id), id).not.toBe(place);
  });

  it('a logo measured after the overlay is drawn keeps every node’s element, with the words’ cap or without', () => {
    let both = 0;
    for (const id of ids) {
      const nodes = scene(id).length;
      const bare = places(tree(id, null, null));
      const capped = places(tree(id, halfCap(id), null));
      const cut = places(tree(id, null, LOGO));
      const cutAndCapped = places(tree(id, halfCap(id), LOGO));
      expect(bare.size, id).toBe(nodes);
      expect(capped.size, id).toBe(nodes);
      expect(cut, `${id}: the logo`).toEqual(bare);
      expect(cutAndCapped, `${id}: the logo after the cap`).toEqual(capped);
      if (/data-lt29-words-cap="[^"]*"/u.test(markup(id, halfCap(id), LOGO))) both++;
    }
    // Runs under both a logo and a cap were drawn (the case that would restructure).
    expect(both).toBeGreaterThan(0);
  });

  it('under both, each run is one group whose mask is its words’ mask taken inside the cut', () => {
    for (const id of ids) {
      const html = markup(id, halfCap(id), LOGO);
      const runs = [...html.matchAll(/<g data-lt29-logo-cut=""([^>]*)>/gu)].map((m) => m[1] ?? '');
      const outlines = [...html.matchAll(/<g data-lt29-outline="[^"]*" mask="url\(#([^)]+)\)"/gu)].map(
        (m) => m[1],
      );
      // Every run (an outlined ground's outline is one too) has its group.
      expect(runs.length + outlines.length, id).toBe(ltOrnamentRuns29(scene(id)).length);
      // An outlined ground's outline is never cut by the logo, as the reading grounds never were.
      for (const mask of outlines) expect(mask, id).toMatch(/^cut-words-[\d-]+$/u);
      for (const attributes of runs) {
        const mask = /mask="url\(#([^)]+)\)"/u.exec(attributes)?.[1];
        expect(mask, `${id}: ${attributes}`).toMatch(/^cut-words-[\d-]+-cut$/u);
        // That mask: its words' layer with the cut's square drawn over it (a mask on a mask's content is not drawn
        // in Chromium), the cut's own mask unchanged.
        expect(html, id).toContain(`<mask id="${mask ?? ''}" maskUnits="userSpaceOnUse"`);
        expect(html, id).toMatch(
          new RegExp(
            `<mask id="${mask ?? ''}" [^>]*><rect [^>]*fill="#fff"></rect>(?:<rect [^>]*fill="#000"[^>]*></rect>)*` +
              '<use href="#cut-hole"></use></mask>',
            'u',
          ),
        );
      }
      expect(html, id).toContain('<mask id="cut" maskUnits="userSpaceOnUse"');
      expect(html, id).toMatch(/<rect data-lt29-logo-hole="" [^>]*id="cut-hole"><\/rect>/u);
      // No mask's content carries a mask of its own.
      expect(html, id).not.toMatch(/<mask [^>]*><g mask=/u);
      // No run is a group inside another.
      expect(html, id).not.toMatch(/<g data-lt29-logo-cut=""[^>]*><g /u);
    }
  });
});
