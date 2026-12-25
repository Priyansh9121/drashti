import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import {
  layersReadOverAnything29,
  stackedWordsShares29,
  wordsShare29,
} from '../../../../../shared/lower-thirds/lifecycle/lower-third-band-floor';
import { groundUnder } from '../../../../../shared/lower-thirds/templates/lower-third-styles';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../../shared/lower-thirds/lower-thirds';
import { ltMotion29, ltMotionIds29 } from '../../../../../shared/lower-thirds/motion/kit';
import type { LtInk29, LtNode29, LtRect29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import { LowerThirdView } from '../LowerThirdView';
import { LtMotionOverlayView29, ltOrnamentRuns29, type LtWordsCap29 } from './lt-motion-overlay-29';
import {
  inkFrom29,
  inkReach29,
  paddedInk29,
  sameWordsInk29,
  type WordsInk29,
  wordsInkMask29,
} from './words-ink';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * The alpha.29 ornaments over the words (BAND round 4: D159, E159, E158). An alpha.29 motion's runs of ornaments (its
 * accent plates, lights and lines) each keep, over each line's glyph ink, the share of their strength at which the
 * words read over any picture; a reading ground never gives way. The live ray, an item's native faces, its own shader
 * and vector ornament are masked the same way (wordsInkMask29). Until the words' ink is measured (a drawing's layout,
 * words-ink.ts) nothing is added: a static drawing is exactly as before. Placeholder words only.
 */

const AMBER = '#f59e0b';
const ctx = sampleLtContext29({ movement: 'bold' });
const LINES: readonly (LtRect29 | null)[] = [
  { x: 46, y: 30, width: 424, height: 80 },
  { x: 46, y: 132, width: 364, height: 50 },
];
const look = { ...DEFAULT_LOWER_THIRD_LOOK, accent: AMBER };
const colourOf = (ink: LtInk29) =>
  ink === 'accent' || ink === 'fromAccent'
    ? [AMBER]
    : ink === 'text' || ink === 'fromText'
      ? [look.text]
      : [];
const scene = (id: string) => ltMotion29(id)?.scene(ctx) ?? [];
/** A motion's ornaments as one layer over the words: every run's inks. */
const inksOf = (id: string) => [...new Set(ltOrnamentRuns29(scene(id)).flat())].flatMap(colourOf);
/** The view's cap for the default look with an amber accent and the motion alone (LowerThirdView's overlayCap). */
const cap = (id: string, lines = LINES): LtWordsCap29 => {
  const [shares = []] = stackedWordsShares29(
    look.text,
    lines.map((_, i) => groundUnder(look, i)),
    [{ inks: inksOf(id), most: 1 }],
  );
  return {
    lines,
    runs: ltOrnamentRuns29(scene(id)).map((inks) => (inks.flatMap(colourOf).length > 0 ? shares : [])),
  };
};
const overlay = (id: string, words?: LtWordsCap29 | null, logo: LtRect29 | null = null) =>
  renderToStaticMarkup(
    createElement(LtMotionOverlayView29, {
      id,
      nodes: ltMotion29(id)?.scene(ctx) ?? null,
      cap: words,
      logo,
      cutId: 'cut',
    }),
  );
const ground = (node: LtNode29) => node.fill === 'ground' || node.fill === 'fromGround';
/** Each group of the overlay: its mask, its shares, and the nodes in it. */
/** Each group of the overlay, in order: a run's (its nodes), or a row of outlined grounds' outlines (those grounds). */
const groups = (html: string) =>
  [...html.matchAll(/<g (?:data-lt29-logo-cut=""|data-lt29-outline="([^"]*)")([^>]*)>(.*?)<\/g>/gu)].map(
    (m) => ({
      outline: m[1] ?? null,
      mask: /mask="url\(#([^)]+)\)"/u.exec(m[2] ?? '')?.[1] ?? null,
      shares: /data-lt29-words-cap="([^"]*)"/u.exec(m[2] ?? '')?.[1] ?? null,
      nodes: m[1]
        ? m[1].split(' ')
        : [...(m[3] ?? '').matchAll(/data-lt29-node="([^"]+)"/gu)].map((n) => n[1] ?? ''),
      body: m[3] ?? '',
    }),
  );

describe('an alpha.29 motion’s ornaments over the words’ ink (D159)', () => {
  it('draw exactly as before with no cap, and with one where every share is 1', () => {
    for (const id of ltMotionIds29()) {
      const before = overlay(id);
      expect(overlay(id, null), id).toBe(before);
      const runs = ltOrnamentRuns29(scene(id));
      expect(overlay(id, { lines: LINES, runs: runs.map(() => [1, 1]) }), id).toBe(before);
      expect(overlay(id, { lines: [null, null], runs: runs.map(() => [0, 0]) }), id).toBe(before);
    }
  });

  it('keep each run of ornaments, one masked group, to the motion’s share over each line’s ink; reading grounds never', () => {
    let masked = 0;
    for (const id of ltMotionIds29()) {
      const html = overlay(id, cap(id));
      const runs = ltOrnamentRuns29(scene(id));
      const all = groups(html);
      expect(all, id).toHaveLength(runs.length);
      for (const [r, group] of all.entries()) {
        const nodes = scene(id).filter((node) => group.nodes.includes(node.id));
        if (group.outline) {
          // A row of outlined grounds' outlines: those grounds' strokes alone (their fills drawn whole, apart).
          expect(
            nodes.map((node) => node.id),
            id,
          ).toEqual(group.nodes);
          expect(nodes.every(ground), id).toBe(true);
          expect(new Set(nodes.map((node) => node.stroke)), id).toEqual(new Set(runs[r]));
        } else expect(nodes.some(ground), `${id}: a reading ground in a masked run`).toBe(false);
        const inks = group.outline
          ? (runs[r] ?? [])
          : [
              ...new Set(
                nodes.flatMap((node) =>
                  [node.fill, node.stroke].filter(
                    (ink): ink is LtInk29 =>
                      ink !== undefined && ink !== 'none' && ink !== 'ground' && ink !== 'fromGround',
                  ),
                ),
              ),
            ];
        expect(new Set(inks), `${id}: run ${String(r)}`).toEqual(new Set(runs[r]));
        const shares = cap(id).runs[r] ?? [];
        if (shares.every((share) => share >= 1)) {
          expect(group.mask, `${id}: ${group.nodes.join(',')}`).toBeNull();
          continue;
        }
        masked++;
        expect(group.shares, id).toBe(shares.join(' '));
        expect(group.mask, id).toBe(`cut-words-${shares.map((share) => Math.round(share * 255)).join('-')}`);
        // The mask: whole everywhere, less 1 - share over each line's ink.
        const defs =
          new RegExp(`<mask id="${group.mask ?? ''}"[^>]*>(.*?)</mask>`, 'u').exec(html)?.[1] ?? '';
        const rects = [...defs.matchAll(/<rect ([^>]*)><\/rect>/gu)].map((m) => m[1] ?? '');
        expect(rects[0]).toBe('x="-100000" y="-100000" width="200000" height="200000" fill="#fff"');
        expect(rects.slice(1)).toEqual(
          LINES.flatMap((line, i) =>
            line && (shares[i] ?? 1) < 1
              ? [
                  `x="${String(line.x)}" y="${String(line.y)}" width="${String(line.width)}" height="${String(line.height)}" fill="#000" fill-opacity="${String(Math.round((1 - (shares[i] ?? 1)) * 10000) / 10000)}"`,
                ]
              : [],
          ),
        );
      }
    }
    expect(masked, 'runs of ornaments kept to a share').toBeGreaterThan(48);
  });

  it('plate-shutter: its accent seam and depth strip and its text-ink light, one run, kept to the share light allows', () => {
    const html = overlay('plate-shutter', cap('plate-shutter'));
    const [run] = groups(html);
    expect(run?.nodes).toEqual(['p2', 'p1', 'p1-light']);
    const share = wordsShare29(look.text, groundUnder(look), [AMBER, look.text], 1);
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(wordsShare29(look.text, groundUnder(look), [AMBER], 1));
    expect(run?.shares).toBe(`${String(share)} ${String(share)}`);
    // The plane, the reading ground, is drawn whole.
    expect(html).toMatch(/^<svg[^>]*><polygon data-lt29-node="p0"[^>]*><\/polygon><g /u);
  });

  it('keep every run to the one share all the motion’s inks together allow, the words reading under it', () => {
    const ground = groundUnder(look) ?? [];
    for (const id of ltMotionIds29()) {
      const inks = inksOf(id);
      if (inks.length === 0) continue;
      const share = wordsShare29(look.text, ground, inks, 1);
      expect(
        cap(id).runs.every((line) => line.length === 0 || line.every((each) => each === share)),
        id,
      ).toBe(true);
      expect(share, id).toBeLessThan(1);
      for (const colour of new Set(inks))
        expect(layersReadOverAnything29(look.text, [...ground, { colour, alpha: share + 1 / 255 }]), id).toBe(
          true,
        );
    }
  });

  it('keep an outline round a reading ground to its share, apart from the ground it rings (drawn whole)', () => {
    const outlined = ltMotionIds29().flatMap((id) =>
      scene(id)
        .filter((node) => ground(node) && colourOf(node.stroke ?? 'none').length > 0)
        .map((node) => [id, node] as const),
    );
    // hairline-type's, letter-drop's and type-both's amber edges cross the words at rest.
    for (const id of ['hairline-type', 'letter-drop', 'type-both'])
      expect(
        outlined.some(([each]) => each === id),
        id,
      ).toBe(true);
    for (const [id, node] of outlined) {
      const html = overlay(id, cap(id));
      const share = cap(id).runs.find((run) => run.length > 0)?.[0] ?? 1;
      expect(share, id).toBeLessThan(1);
      const own = `cut-outlined-${node.id}`;
      // The node draws its fill whole, its outline's inks clear (in its row's fill group).
      expect(html, `${id} ${node.id}`).toMatch(
        new RegExp(
          `<g style="--lt29-accent:transparent;--lt29-text:transparent;--lt29-from-accent:transparent;--lt29-from-text:transparent">(?:(?!</g>).)*<[a-z]+ id="${own}" data-lt29-node="${node.id}"`,
          'u',
        ),
      );
      // Its copy draws the outline alone, masked to the share over each line's ink, in its row's one layer.
      const outline = groups(html).find((group) => group.nodes.includes(node.id) && group.outline !== null);
      expect(outline?.shares, `${id} ${node.id}`).toBe(`${String(share)} ${String(share)}`);
      expect(html, `${id} ${node.id}`).toContain(
        `<g data-lt29-outline="${outline?.outline ?? ''}" mask="url(#${outline?.mask ?? ''})" data-lt29-words-cap="${String(share)} ${String(share)}"><use `,
      );
      expect(outline?.body, `${id} ${node.id}`).toContain(
        `<use href="#${own}" style="--lt29-ground:transparent;--lt29-from-ground:transparent"></use>`,
      );
      // With no cap, the node as ever: one element, its outline its own.
      expect(overlay(id), id).not.toContain('data-lt29-outline');
      expect(overlay(id), id).not.toContain(own);
    }
  });

  it('draws a word’s letter cells’ outlines as one masked layer, not one a letter (hall GPU, O95)', () => {
    for (const id of ['hairline-type', 'letter-drop', 'type-both']) {
      const cells = scene(id).filter((node) => ground(node) && colourOf(node.stroke ?? 'none').length > 0);
      expect(cells.length, id).toBeGreaterThan(1);
      const html = overlay(id, cap(id));
      const outlines = groups(html).filter((group) => group.outline !== null);
      // Each row of cells (nothing else between them) one layer, its outlines in scene order, one copy each.
      const rows: string[][] = [];
      let open = false;
      for (const node of scene(id)) {
        const cell = cells.some((each) => each.id === node.id);
        if (cell && open) rows[rows.length - 1]?.push(node.id);
        else if (cell) rows.push([node.id]);
        open = cell;
      }
      expect(
        outlines.map((group) => group.nodes),
        id,
      ).toEqual(rows);
      expect(outlines.length, id).toBeLessThan(cells.length);
      for (const group of outlines)
        expect(
          [...group.body.matchAll(/<use href="#cut-outlined-([^"]+)"/gu)].map((m) => m[1]),
          id,
        ).toEqual(group.nodes);
      // Their fills: one group, each cell whole in scene order, ahead of the outlines.
      for (const row of rows) {
        const fill = new RegExp(
          `<g style="--lt29-accent:transparent;--lt29-text:transparent;--lt29-from-accent:transparent;--lt29-from-text:transparent">(.*?)</g><g data-lt29-outline="${row.join(' ')}"`,
          'u',
        ).exec(html)?.[1];
        expect(
          [...(fill ?? '').matchAll(/ id="cut-outlined-[^"]+" data-lt29-node="([^"]+)"/gu)].map((m) => m[1]),
          id,
        ).toEqual(row);
      }
    }
  });

  it('keeps the logo’s cut with the words’ mask, on the same group: its words’ mask taken inside the cut', () => {
    const html = overlay('ribbon-left', cap('ribbon-left'), { x: 0, y: 0, width: 120, height: 120 });
    for (const group of groups(html)) expect(group.mask).not.toBeNull();
    expect(html).toMatch(
      /<g data-lt29-logo-cut="" mask="url\(#cut-words-[\d-]+-cut\)" data-lt29-words-cap="/u,
    );
    expect(html).toMatch(
      /<mask id="cut-words-[\d-]+-cut" [^>]*><rect [^>]*fill="#fff"><\/rect>(?:<rect [^>]*fill="#000"[^>]*><\/rect>)+<use href="#cut-hole"><\/use><\/mask>/u,
    );
    expect(html).toContain('<mask id="cut"');
    expect(html).toMatch(/<rect data-lt29-logo-hole="" [^>]*id="cut-hole"><\/rect>/u);
  });
});

describe('the words’ ink (E158) and an ornament’s mask over it', () => {
  it('pads each line’s ink by a step of rounding, and moves band pixels into an element’s own', () => {
    expect(paddedInk29({ x: 10, y: 20, width: 100, height: 40 }, 2)).toEqual({
      x: 8,
      y: 18,
      width: 104,
      height: 44,
    });
    expect(inkFrom29([{ x: 10, y: 20, width: 5, height: 5 }], { x: 4, y: 30, width: 1, height: 1 })).toEqual([
      { x: 6, y: -10, width: 5, height: 5 },
    ]);
    expect(inkFrom29([{ x: 10, y: 20, width: 5, height: 5 }], null)).toEqual([
      { x: 10, y: 20, width: 5, height: 5 },
    ]);
  });

  it('says how far the ink reaches past a box’s inside: vowel signs above and below the line box', () => {
    const inner = { top: 19.2, right: 300, bottom: 154.8, left: 38.4 };
    expect(inkReach29([{ x: 40, y: 25, width: 200, height: 100 }, null], inner)).toEqual([0, 0, 0, 0]);
    expect(inkReach29([{ x: 37, y: 16.19, width: 270, height: 100 }], inner)).toEqual([3.01, 7, 0, 1.4]);
    expect(inkReach29([null, { x: 40, y: 100, width: 10, height: 61.5 }], inner)).toEqual([0, 0, 6.7, 0]);
  });

  it('masks an ornament whole, less 1 - share over each rect, and none of it over a cut', () => {
    const rects = [
      { x: 10, y: 20, width: 100, height: 40 },
      { x: 10.5, y: 70.25, width: 80, height: 30 },
    ];
    expect(wordsInkMask29(rects, 1)).toBeUndefined();
    expect(wordsInkMask29([], 0.5)).toBeUndefined();
    expect(wordsInkMask29(rects, 0.4)).toEqual({
      maskImage:
        'linear-gradient(#000, #000), linear-gradient(rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0.6)), linear-gradient(rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0.6))',
      maskSize: '100% 100%, 100px 40px, 80px 30px',
      maskPosition: '0 0, 10px 20px, 10.5px 70.25px',
      maskRepeat: 'no-repeat',
      maskComposite: 'subtract, add, add',
    });
    // A logo's square: cut out whether or not the words need a share.
    expect(wordsInkMask29(rects, 1, { x: 0, y: 0, width: 60, height: 60 })).toEqual({
      maskImage: 'linear-gradient(#000, #000), linear-gradient(#000, #000)',
      maskSize: '100% 100%, 60px 60px',
      maskPosition: '0 0, 0px 0px',
      maskRepeat: 'no-repeat',
      maskComposite: 'subtract, add',
    });
  });

  it('knows a measure that changed from one that did not', () => {
    const one: WordsInk29 = {
      width: 500,
      height: 200,
      lines: [{ box: { x: 1, y: 2, width: 3, height: 4 }, ink: { x: 1, y: 1, width: 3, height: 6 } }],
      logo: null,
      accent: { x: 0, y: 0, width: 12, height: 200 },
      flare: null,
    };
    expect(sameWordsInk29(one, { ...one, lines: [...one.lines] })).toBe(true);
    expect(
      sameWordsInk29(one, { ...one, lines: [{ box: { x: 1, y: 2, width: 3, height: 4 }, ink: null }] }),
    ).toBe(false);
    expect(sameWordsInk29(one, { ...one, accent: null })).toBe(false);
    expect(sameWordsInk29(one, null)).toBe(false);
    expect(sameWordsInk29(null, null)).toBe(true);
  });
});

describe('a drawing before its words are measured', () => {
  const layer = (animation: string): LowerThirdLayer => ({
    id: 'ornaments-floor',
    lines: ['Placeholder name', 'Placeholder role'],
    look: { ...DEFAULT_LOWER_THIRD_LOOK, accent: AMBER },
    where: 'both',
    animation,
    shownAt: 0,
  });
  it('adds no mask to the overlay, the live ray, the faces, the shader or the vector ornament', () => {
    for (const id of [
      'plate-shutter',
      'ribbon-left',
      'glint-twice',
      'underline-dual',
      'beam-gl',
      'ribbon-wave',
    ]) {
      const html = renderToStaticMarkup(
        createElement(LowerThirdView, {
          layer: layer(id),
          off: null,
          canvas: { width: 1920, height: 1080 },
          place: 'hall',
          frozenAt: 5000,
        }),
      );
      expect(html, id).not.toContain('mask-image');
      expect(html, id).not.toContain('mask="url');
      expect(html, id).not.toContain('words-cap');
    }
  });
});
