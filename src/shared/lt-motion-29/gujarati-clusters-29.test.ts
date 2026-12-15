/**
 * Gujarati stays whole through the letter- and word-level lower-third motions (SC-GUJ).
 *
 * The bands are real: gujarati-bands-29-fixture.ts was laid out in Electron with the app's Noto Sans Gujarati and
 * measured with measureLtBox29's own code, with each cluster's real ink (its vowel signs included) beside it.
 * - (a) Intl.Segmenter keeps conjuncts and their vowel signs and viramas in one cluster; the view's letter units are
 *   those clusters.
 * - (b) No item moves, scales or clips the words below a whole line face, and every per-grapheme or per-word node
 *   spans whole clusters: no node edge falls inside a cluster.
 * - (c) The grounds under the words cover each cluster's measured rect, its line, and its real ink (matras above and
 *   below the line included).
 */
import { describe, expect, it } from 'vitest';
import { cutIntoUnits, LOWER_THIRD_ANIMATIONS } from '../lower-third-animations';
import type { ReviewedPose, ReviewedPoseFrame } from '../lower-third-29';
import { ltMotionProblems29 } from './conformance';
import {
  ltMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNodePaint29,
  type LtRect29,
} from './contract';
import { GUJARATI_BANDS_29, type GujaratiBand29 } from './gujarati-bands-29-fixture';
import './hairline-type';
import './letter-drop';
import './letter-rise';
import './ticker-in';
import './type-both';
import './word-cascade-fade';
import './word-cascade-settle';
import './word-cascade-up';

const graphemesOf = (text: string): string[] =>
  Array.from(new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(text), (s) => s.segment);

/** The owner's names and the hard cases: conjuncts, matras, ZWJ / ZWNJ, digits and Latin beside Gujarati. */
const CLUSTERS: readonly (readonly [string, readonly string[]])[] = [
  ['શ્રી ક્ષેત્રપાલ', ['શ્રી', ' ', 'ક્ષે', 'ત્ર', 'પા', 'લ']],
  ['દ્વારકાધીશ', ['દ્વા', 'ર', 'કા', 'ધી', 'શ']],
  ['પ્રિય સત્સંગી', ['પ્રિ', 'ય', ' ', 'સ', 'ત્સં', 'ગી']],
  ['ઋષિ', ['ઋ', 'ષિ']],
  // ZWJ keeps the conjunct's half form in one cluster; ZWNJ asks for the explicit virama, which stays on its base.
  ['ક્\u200dષ', ['ક્\u200dષ']],
  ['ક્\u200cષ', ['ક્\u200c', 'ષ']],
  ['સભા 2026', ['સ', 'ભા', ' ', '2', '0', '2', '6']],
  ['Shri શ્રી', ['S', 'h', 'r', 'i', ' ', 'શ્રી']],
  ['સ્ત્રી ધર્મ', ['સ્ત્રી', ' ', 'ધ', 'ર્મ']],
  ['કુંદન ગૃહ હૃદય રૂપ', ['કું', 'દ', 'ન', ' ', 'ગૃ', 'હ', ' ', 'હૃ', 'દ', 'ય', ' ', 'રૂ', 'પ']],
];
const VIRAMA = '્';
const CONSONANT = /^[ક-હ]/u;
const STARTS_WITH_A_SIGN = /^[\p{M}\u200c\u200d]/u;

const IN_SCOPE = [
  'hairline-type',
  'letter-drop',
  'letter-rise',
  'ticker-in',
  'type-both',
  'word-cascade-fade',
  'word-cascade-settle',
  'word-cascade-up',
] as const;
type Id = (typeof IN_SCOPE)[number];
const motionOf = (id: string): LtMotion29 => {
  const m = ltMotion29(id);
  if (!m) throw new Error(`not registered: ${id}`);
  return m;
};

/** The band as the contract describes it and the view now measures it (SC-GUJ2 P1): graphemes without the spaces. */
const withoutSpaces = (band: GujaratiBand29): LtBox29 => ({
  ...band.box,
  lines: band.box.lines.map((line, l) => ({
    ...line,
    graphemes: line.graphemes.filter((_, i) => band.ink[l]?.[i] !== null),
  })),
});
const BOXES: readonly { label: string; band: GujaratiBand29; box: LtBox29 }[] = GUJARATI_BANDS_29.flatMap(
  (band) => [
    { label: `${band.name} / ${band.role ?? '-'}`, band, box: band.box },
    { label: `${band.name} / ${band.role ?? '-'} (no spaces)`, band, box: withoutSpaces(band) },
  ],
);

function badValues(value: unknown, path: string, out: string[]): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(`${path} = ${String(value)}`);
  } else if (typeof value === 'string') {
    if (/NaN|Infinity|undefined/u.test(value)) out.push(`${path} = ${value}`);
  } else if (Array.isArray(value)) value.forEach((v, i) => badValues(v, `${path}[${String(i)}]`, out));
  else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value))
      if (typeof v !== 'function') badValues(v, `${path}.${k}`, out);
}
const lengthOf = (m: LtMotion29, phase: LtMotionPhase29) =>
  phase === 'in' ? m.inMs : phase === 'out' ? m.outMs : phase === 'takeover' ? m.takeoverMs : m.loopMs;
/** Every owned phase, sampled every 1/48 of its length (the loop to one period past its end). */
function* frames(m: LtMotion29, ctx: LtMotionContext29): Generator<[string, LtMotionFrame29]> {
  for (const phase of m.owns) {
    const length = Math.max(1, lengthOf(m, phase)) * (phase === 'still' ? 2 : 1);
    for (let k = 0; k <= 48; k++) {
      const ms = (length * k) / 48;
      yield [`${phase}@${ms.toFixed(1)}`, m.frame(phase, ms, ctx)];
    }
  }
}
const CONTEXTS = (box: LtBox29, from: LtBox29): readonly LtMotionContext29[] => [
  { box, movement: 'bold', reduced: false, from: { ...from, x: 0, y: 0 } },
  { box, movement: 'bold', reduced: false },
  { box, movement: 'calm', reduced: false, from },
  { box, movement: 'bold', reduced: true, from },
];

// ---- geometry --------------------------------------------------------------------------------------------------

const EPS = 0.01;
const rectOfPaint = (p: LtNodePaint29 | undefined): LtRect29 | null =>
  p?.x !== undefined && p.y !== undefined && p.width !== undefined && p.height !== undefined
    ? { x: p.x, y: p.y, width: p.width, height: p.height }
    : null;
const restOf = (m: LtMotion29, box: LtBox29): ReadonlyMap<string, LtNodePaint29> =>
  new Map(m.scene({ box, movement: 'bold', reduced: false }).map((n) => [n.id, n.rest]));
const bottom = (r: LtRect29) => r.y + r.height;
const right = (r: LtRect29) => r.x + r.width;
/** Whether x falls inside a cluster of the line (more than half a pixel from either of its edges). */
const splitsACluster = (x: number, graphemes: readonly LtRect29[]) =>
  graphemes.some((g) => x > g.x + 0.5 && x < right(g) - 0.5);
const centreIn = (g: LtRect29, w: LtRect29) => g.x + g.width / 2 > w.x && g.x + g.width / 2 < right(w);

/** One node of an item that grounds or marks whole clusters: which line, and which of its graphemes it spans. */
interface Cell {
  readonly node: string;
  readonly line: number;
  readonly graphemes: readonly number[];
  /** The node is a reading ground (its ink is the reading ground's): (c) applies to it. */
  readonly ground: boolean;
}
const perGrapheme =
  (node: (line: number, i: number) => string, lines: readonly number[], ground: boolean) =>
  (box: LtBox29): Cell[] =>
    lines.flatMap((l) =>
      (box.lines[l]?.graphemes ?? []).map((_, i) => ({ node: node(l, i), line: l, graphemes: [i], ground })),
    );
const perWord =
  (node: (line: number, i: number) => string, lines: readonly number[], ground: boolean) =>
  (box: LtBox29): Cell[] =>
    lines.flatMap((l) => {
      const line = box.lines[l];
      if (!line) return [];
      return line.words.map((w, i) => ({
        node: node(l, i),
        line: l,
        graphemes: line.graphemes.flatMap((g, k) => (centreIn(g, w) ? [k] : [])),
        ground,
      }));
    });
const roleLine = (box: LtBox29) => (box.lines[1] ? 1 : 0);
const CELLS: Readonly<Record<Id, (box: LtBox29) => Cell[]>> = {
  'hairline-type': perGrapheme((_, i) => `p1-${String(i)}`, [0], true),
  'letter-drop': perGrapheme((_, i) => `p1-${String(i)}`, [0], true),
  // Accent dashes under each cluster, not grounds: they must span whole clusters, (c) does not apply.
  'letter-rise': (box) =>
    box.lines.flatMap((_, l) => perGrapheme((ll, i) => `base-${String(ll)}-${String(i)}`, [l], false)(box)),
  // Blank flaps under the role words, tinted 0.12: whole words, not grounds.
  'ticker-in': (box) => perWord((_, i) => `p0-${String(i)}`, [roleLine(box)], false)(box),
  'type-both': (box) =>
    [0, 1].flatMap((l) => {
      const line = box.lines[l];
      return line
        ? [{ node: `p${String(l)}`, line: l, graphemes: line.graphemes.map((_, i) => i), ground: true }]
        : [];
    }),
  'word-cascade-fade': perWord((_, i) => `p0-${String(i)}`, [0], true),
  'word-cascade-settle': perWord((_, i) => `p2-${String(i)}`, [0], true),
  'word-cascade-up': (box) =>
    box.lines.flatMap((_, l) => perWord((ll, i) => `step-${String(ll)}-${String(i)}`, [l], true)(box)),
};

/** The node's landed rect: a rect's own, a line's span (x1..x2 at its stroke), a polygon's bounds. */
function landedRect(paint: LtNodePaint29 | undefined): LtRect29 | null {
  const r = rectOfPaint(paint);
  if (r) return r;
  if (paint?.x1 !== undefined && paint.x2 !== undefined && paint.y1 !== undefined)
    return { x: Math.min(paint.x1, paint.x2), y: paint.y1, width: Math.abs(paint.x2 - paint.x1), height: 0 };
  if (paint?.points) {
    const pts = paint.points.split(' ').map((p) => p.split(',').map(Number));
    const xs = pts.map((p) => p[0] ?? 0);
    const ys = pts.map((p) => p[1] ?? 0);
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
  }
  return null;
}

/** A measured grapheme's real ink (null: a space), found by identity in the band it was taken from. */
const inkOf = (band: GujaratiBand29, line: number, g: LtRect29) =>
  band.ink[line]?.[band.box.lines[line]?.graphemes.indexOf(g) ?? -1] ?? null;

/** The ground's span in y at (x, y): the grounds of the item that x falls in, merged where they meet. */
function groundSpanAt(
  x: number,
  y: number,
  grounds: readonly LtRect29[],
): { top: number; foot: number } | null {
  const merged: { top: number; foot: number }[] = [];
  for (const r of [...grounds].filter((g) => g.x <= x && right(g) >= x).sort((a, b) => a.y - b.y)) {
    const last = merged[merged.length - 1];
    if (last && r.y <= last.foot + EPS) last.foot = Math.max(last.foot, bottom(r));
    else merged.push({ top: r.y, foot: bottom(r) });
  }
  return merged.find((m) => m.top <= y && m.foot >= y) ?? null;
}

/**
 * (c): what of a cluster lies off the ground.
 * - Its rect and its line box, against its own node, exactly. A cluster's rect is the font's full height, taller
 *   than its line box: the strip where it runs into the next (or the previous) line's box is that line's, so a node
 *   may stop at the line boundary there.
 * - Its real ink, against every ground of the item (two grounds that meet make one), within one band pixel:
 *   Chromium rounds the font's ascent and descent to whole pixels, so an outline can pass a rect by a fraction of one.
 */
function uncovered(
  band: GujaratiBand29,
  box: LtBox29,
  cell: Cell,
  r: LtRect29,
  grounds: readonly LtRect29[],
): string[] {
  const out: string[] = [];
  const line = box.lines[cell.line];
  if (!line) return out;
  const above = box.lines[cell.line - 1]?.rect;
  const below = box.lines[cell.line + 1]?.rect;
  for (const i of cell.graphemes) {
    const g = line.graphemes[i];
    if (!g) continue;
    const ink = inkOf(band, cell.line, g);
    const name = `${cell.node} ${ink ? `'${ink.seg}'` : `#${String(i)}`}`;
    const top = Math.max(
      Math.min(g.y, line.rect.y),
      above ? Math.min(line.rect.y, bottom(above)) : Number.NEGATIVE_INFINITY,
    );
    const foot = Math.min(
      Math.max(bottom(g), bottom(line.rect)),
      below ? Math.max(bottom(line.rect), below.y) : Number.POSITIVE_INFINITY,
    );
    if (r.y > top + EPS) out.push(`${name}: rect top ${(r.y - top).toFixed(2)} px above its ground`);
    if (bottom(r) < foot - EPS)
      out.push(`${name}: rect foot ${(foot - bottom(r)).toFixed(2)} px below its ground`);
    if (!ink) continue;
    const span = groundSpanAt(ink.x + ink.width / 2, ink.y + ink.height / 2, grounds);
    if (!span) out.push(`${name}: ink not on a ground`);
    else {
      if (span.top > ink.y + box.px)
        out.push(`${name}: ink top ${(span.top - ink.y).toFixed(2)} px above the ground`);
      if (span.foot < bottom(ink) - box.px)
        out.push(`${name}: ink foot ${(bottom(ink) - span.foot).toFixed(2)} px below the ground`);
    }
  }
  return out;
}

// ---- (a) clusters -----------------------------------------------------------------------------------------------

describe('Gujarati clusters (a): Intl.Segmenter keeps conjuncts, matras and viramas whole', () => {
  it.each(CLUSTERS)('%s', (text, want) => {
    expect(graphemesOf(text)).toEqual(want);
  });

  it('no cluster starts with a sign, and none ends in a virama before a consonant (a split conjunct)', () => {
    const texts = [
      ...CLUSTERS.map(([text]) => text),
      ...GUJARATI_BANDS_29.flatMap((b) => [b.name, b.role ?? '']),
    ];
    for (const text of texts) {
      const g = graphemesOf(text);
      expect(g.join('')).toBe(text);
      g.forEach((c, i) => {
        expect(STARTS_WITH_A_SIGN.test(c), `${text}: '${c}' starts with a sign`).toBe(false);
        const next = g[i + 1] ?? '';
        expect(c.endsWith(VIRAMA) && CONSONANT.test(next), `${text}: '${c}|${next}' splits a conjunct`).toBe(
          false,
        );
      });
    }
  });

  it("the view's letter units are those clusters (spaces stay unmoved), its word units whole words", () => {
    const letter = LOWER_THIRD_ANIMATIONS.find((a) => a.unit === 'letter');
    const word = LOWER_THIRD_ANIMATIONS.find((a) => a.unit === 'word');
    if (!letter || !word) throw new Error('no letter or word animation');
    const texts = CLUSTERS.map(([text]) => text);
    const units = cutIntoUnits(texts, letter).pieces;
    texts.forEach((text, l) => {
      const moving = (units[l] ?? []).filter((p) => p.unit !== null).map((p) => p.text);
      expect(moving).toEqual(graphemesOf(text).filter((c) => c.trim() !== ''));
    });
    const words = cutIntoUnits(['શ્રી ક્ષેત્રપાલ', 'ક્\u200dષ ક્\u200cષ', 'સભા 2026'], word).pieces;
    expect(words.map((line) => line.filter((p) => p.unit !== null).map((p) => p.text))).toEqual([
      ['શ્રી', 'ક્ષેત્રપાલ'],
      ['ક્\u200dષ', 'ક્\u200cષ'],
      ['સભા', '2026'],
    ]);
  });

  it('the fixture bands were measured one rect per cluster (the view measures what the segmenter gives)', () => {
    for (const band of GUJARATI_BANDS_29)
      band.box.lines.forEach((line, l) => {
        const text = l === 0 ? band.name : (band.role ?? '');
        expect(line.graphemes).toHaveLength(graphemesOf(text).length);
        expect(band.ink[l]).toHaveLength(line.graphemes.length);
      });
  });
});

// ---- every in-scope item, every band ------------------------------------------------------------------------

type Check = 'finite' | 'units' | 'whole' | 'edges' | 'grounds' | 'marks';
/**
 * Gaps found here whose fix would change geometry an item's existing test pins on the sample band (expectation
 * changes are the owner's; see SC-GUJ-REPORT.md for the measured gap and the proposed patch). Each runs as it.fails:
 * it turns red the day the gap closes, and its entry comes out with the fix.
 */
const KNOWN_GAPS: Partial<Record<`${Id} ${Check}`, string>> = {
  'word-cascade-fade grounds':
    'its word cells take y/height from the authored band (0.05H, 0.46H; pinned in word-cascade-fade.test.ts), ' +
    "so they stop 0.18 to 0.63 em short of the words' feet and leave the tails of ુ, ૃ, ્ર off the ground",
  'word-cascade-fade edges':
    "its 0.35em side padding is not capped at half the gap to the next word (pinned), so a word's cell ends " +
    "inside the next word's first cluster (and the previous word's last), e.g. inside 'શ્રી'",
  'letter-rise marks':
    'its dashes sit inside the foot of the line box (y = line bottom - 1.5 px; pinned in letter-rise.test.ts), ' +
    "so a below-base sign's tail ('દ્રુ' in the role) runs 2.4 px into the 3 px dash",
};

describe.each(IN_SCOPE)('%s with Gujarati names', (id) => {
  const m = motionOf(id);
  const check = (what: Check, title: string, body: () => void) => {
    const gap = KNOWN_GAPS[`${id} ${what}`];
    if (gap) it.fails(`KNOWN GAP (owner's call, SC-GUJ-REPORT): ${title}: ${gap}`, body);
    else it(title, body);
  };

  check('finite', 'conforms and draws finite frames for every band, movement and handover', () => {
    BOXES.forEach(({ label, box }, k) => {
      const from = BOXES[(k + 2) % BOXES.length]?.box ?? box;
      for (const ctx of CONTEXTS(box, from)) {
        expect(ltMotionProblems29(m, ctx), label).toEqual([]);
        const bad: string[] = [];
        badValues(m.scene(ctx), 'scene', bad);
        for (const [at, f] of frames(m, ctx)) badValues(f, at, bad);
        expect(bad, `${label} ${ctx.movement}${ctx.reduced ? ' reduced' : ''}`).toEqual([]);
      }
    });
  });

  check('units', '(b) never moves, scales or clips a unit of the words: per-unit poses stay identity', () => {
    const moved = (pose: ReviewedPose) =>
      (['x', 'y', 'xp', 'yp', 'r', 'rx'] as const).some((k) => (pose[k] ?? 0) !== 0) ||
      (['s', 'sx', 'sy'] as const).some((k) => (pose[k] ?? 1) !== 1) ||
      (pose.cl ?? '') !== '';
    for (const { label, box } of BOXES) {
      const ctx: LtMotionContext29 = { box, movement: 'bold', reduced: false };
      for (const [at, f] of frames(m, ctx)) {
        const native: ReviewedPoseFrame = f.native ?? {};
        for (const units of [native.nu, native.ru])
          for (let i = 0; units && i < 12; i++)
            expect(moved(units(i, 11)), `${label} ${at} unit ${String(i)}`).toBe(false);
      }
    }
  });

  const landed = (box: LtBox29) => {
    const rest = restOf(m, box);
    return CELLS[id](box).map((cell) => ({ cell, r: landedRect(rest.get(cell.node)) }));
  };

  const groundRects = (box: LtBox29): LtRect29[] =>
    landed(box).flatMap(({ cell, r }) => (cell.ground && r ? [r] : []));

  check('whole', '(b) one node per cluster or word, spanning its whole clusters', () => {
    for (const { label, box } of BOXES)
      for (const { cell, r } of landed(box)) {
        expect(r, `${label}: ${cell.node}`).not.toBeNull();
        if (!r) continue;
        const graphemes = box.lines[cell.line]?.graphemes ?? [];
        if (cell.ground)
          for (const i of cell.graphemes) {
            const g = graphemes[i];
            if (!g) continue;
            expect(r.x, `${label}: ${cell.node} left of cluster ${String(i)}`).toBeLessThanOrEqual(g.x + EPS);
            expect(right(r), `${label}: ${cell.node} right of cluster ${String(i)}`).toBeGreaterThanOrEqual(
              right(g) - EPS,
            );
          }
        else {
          // A mark, not a ground: it stays under its own clusters.
          const first = graphemes[cell.graphemes[0] ?? -1];
          const last = graphemes[cell.graphemes[cell.graphemes.length - 1] ?? -1];
          if (first && last) {
            expect(r.x, `${label}: ${cell.node}`).toBeGreaterThanOrEqual(first.x - EPS);
            expect(right(r), `${label}: ${cell.node}`).toBeLessThanOrEqual(right(last) + EPS);
          }
        }
      }
  });

  check(
    'edges',
    '(b) no node edge falls inside another cluster (a translucent ground would draw its edge through it)',
    () => {
      const out: string[] = [];
      for (const { label, band, box } of BOXES)
        for (const { cell, r } of landed(box)) {
          // A space is no cluster: an edge may fall in it. A mark (a dash under one cluster) sits inside its own.
          const own = new Set(cell.ground ? [] : cell.graphemes);
          const graphemes = (box.lines[cell.line]?.graphemes ?? []).filter(
            (g, i) => inkOf(band, cell.line, g) !== null && !own.has(i),
          );
          if (r && splitsACluster(r.x, graphemes)) out.push(`${label}: ${cell.node} starts inside a cluster`);
          if (r && splitsACluster(right(r), graphemes))
            out.push(`${label}: ${cell.node} ends inside a cluster`);
        }
      expect(out).toEqual([]);
    },
  );

  const sample = CELLS[id](GUJARATI_BANDS_29[0]?.box ?? { width: 0, height: 0, px: 1, lines: [] });
  if (id === 'letter-rise')
    check(
      'marks',
      "(c) a cluster's dash runs under its Gujarati cluster, clear of the vowel signs' tails",
      () => {
        const out: string[] = [];
        for (const { label, band, box } of BOXES) {
          const scene = new Map(m.scene({ box, movement: 'bold', reduced: false }).map((n) => [n.id, n]));
          for (const { cell, r } of landed(box)) {
            const half = (scene.get(cell.node)?.strokeWidth ?? 0) / 2;
            for (const i of cell.graphemes) {
              const g = box.lines[cell.line]?.graphemes[i];
              const ink = g ? inkOf(band, cell.line, g) : null;
              if (!r || !ink || !/[\u0a80-\u0aff]/u.test(ink.seg)) continue;
              const into = bottom(ink) - (r.y - half);
              if (into > box.px)
                out.push(`${label}: ${cell.node} '${ink.seg}' reaches ${into.toFixed(2)} px into its dash`);
            }
          }
        }
        expect(out).toEqual([]);
      },
    );

  if (sample.some((c) => c.ground))
    check(
      'grounds',
      '(c) its grounds cover every cluster, its line and its real ink, matras above and below',
      () => {
        const out: string[] = [];
        for (const { label, band, box } of BOXES)
          for (const { cell, r } of landed(box))
            if (cell.ground && r)
              out.push(...uncovered(band, box, cell, r, groundRects(box)).map((s) => `${label}: ${s}`));
        expect(out).toEqual([]);
      },
    );
});
