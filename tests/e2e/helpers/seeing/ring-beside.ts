import type { Page } from '@playwright/test';
import { contrastRatio } from '../../../../src/shared/words/contrast';
import { settled } from '../a11y';
import { decodePng } from './png-decode';

/*
 * The keyboard's ring round what has the focus, and what lies beside it, read from a picture of the window: a pane under
 * it may be a gradient (the tools', operator/tools/tool-pill.css) or let the still silk through (styles/glass-material.css),
 * and only the picture says what is drawn there. Ask for the page with PLAIN_COLOURS (pixels.ts): a ring is found by its
 * own colour.
 */

/** Where a side is crossed: at a quarter, half and three quarters of its length. */
const ALONG = [0.25, 0.5, 0.75] as const;
/** How far a line across the ring reaches past its place, each way, in CSS pixels. */
const PAST = 4;
/** A pixel is the ring's when no channel is further from the ring's own colour than this. */
const SAME = 12;

export interface RingSide {
  /** Which side, and where along it. */
  at: string;
  /** How much of the line is the ring's own colour, unbroken, in the screen's pixels. */
  px: number;
  /** The ring as drawn there, and the pixels beside it; '' beyond the window. */
  ring: string;
  inside: string;
  outside: string;
  /** The pixels across it, from the inside out, for the words of a failure. */
  across: string;
}

export interface RingRead {
  name: string;
  visible: boolean;
  width: number;
  /** Its width as this screen can draw it, in the screen's pixels. */
  drawn: number;
  ring: string;
  /** What cuts the ring off, and by how much. */
  cuts: string[];
  sides: RingSide[];
  /** The brightest light of the silk, in a colour of glass, where the ring stands on a pane that lets it through; or ''. */
  lit: string;
  /** The ring meets the line under the top bar. */
  meetsLine: boolean;
}

/** The ring round the element with the keyboard, as it is drawn; null with the keyboard on none. */
export async function ringAsDrawn(win: Page): Promise<RingRead | null> {
  await settled(win);
  const read = await win.evaluate((along) => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No colour resolver');
    const colour = (css: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
      return {
        hex: `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
        solid: a === 255,
      };
    };
    const style = getComputedStyle(el);
    const width = style.outlineStyle === 'none' ? 0 : Number.parseFloat(style.outlineWidth);
    const offset = Number.parseFloat(style.outlineOffset) || 0;
    const { top, right, bottom, left } = el.getBoundingClientRect();
    const out = offset + width;
    const ring = { top: top - out, bottom: bottom + out, left: left - out, right: right + out };
    const cuts: string[] = [];
    const cut = (by: string, box: { top: number; bottom: number; left: number; right: number }) => {
      const px = Math.max(
        box.top - ring.top,
        ring.bottom - box.bottom,
        box.left - ring.left,
        ring.right - box.right,
      );
      if (px > 0.5) cuts.push(`${by} ${px.toFixed(1)} px`);
    };
    for (let at = el.parentElement; at && at !== document.body; at = at.parentElement) {
      const s = getComputedStyle(at);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const b = at.getBoundingClientRect();
      const [y, x] = [b.top + at.clientTop, b.left + at.clientLeft];
      cut(at.dataset['testid'] ?? at.tagName.toLowerCase(), {
        top: y,
        left: x,
        bottom: y + at.clientHeight,
        right: x + at.clientWidth,
      });
    }
    cut('the window', { top: 0, left: 0, bottom: innerHeight, right: innerWidth });

    // The silk is seen where nothing solid lies over it. Every box takes the pointer while that is asked.
    const glass = document.documentElement.dataset['material'] === 'glass';
    const onSilk = (x: number, y: number): boolean => {
      for (const b of document.elementsFromPoint(x, y)) {
        if (b !== el && el.contains(b)) continue;
        if (b.matches('[data-light-ground]')) return true;
        const s = getComputedStyle(b);
        const stops = s.backgroundImage.match(/(?:rgba?|color|oklab|oklch)\([^()]*\)/gu) ?? [];
        if (colour(s.backgroundColor).solid || (stops.length > 0 && stops.every((c) => colour(c).solid)))
          return false;
      }
      return false;
    };
    const probe = document.createElement('style');
    probe.textContent = '*, *::before, *::after { pointer-events: auto !important; }';
    document.head.append(probe);
    const [xs, ys] = [
      along.map((at) => left + (right - left) * at),
      along.map((at) => top + (bottom - top) * at),
    ];
    const beside = [offset - 0.5, out + 0.5].flatMap((d) => [
      ...ys.flatMap((y) => [[left - d, y] as const, [right + d, y] as const]),
      ...xs.flatMap((x) => [[x, top - d] as const, [x, bottom + d] as const]),
    ]);
    const lit =
      glass && beside.some(([x, y]) => onSilk(x, y))
        ? colour(getComputedStyle(document.documentElement).getPropertyValue('--console-w1').trim()).hex
        : '';
    probe.remove();
    const under = document.querySelector('[data-arrangement-boundary="top"]')?.getBoundingClientRect();
    return {
      name: el.getAttribute('aria-label') ?? el.textContent.trim(),
      visible: el.matches(':focus-visible'),
      width,
      ring: colour(style.outlineColor).hex,
      cuts,
      lit,
      meetsLine:
        under !== undefined &&
        under.bottom >= ring.top - 1 &&
        under.top <= ring.bottom + 1 &&
        under.right > ring.left &&
        under.left < ring.right,
      place: { top, right, bottom, left, offset },
      scale: devicePixelRatio,
    };
  }, ALONG);
  if (!read) return null;
  const { place, scale, ...said } = read;
  // What it holds, its icon and its words, is no neighbour of its ring.
  const picture = decodePng(
    await win.screenshot({
      scale: 'device',
      animations: 'disabled',
      style: ':focus-visible > * { visibility: hidden !important; }',
    }),
  );
  const at = (x: number, y: number): number[] | null => {
    const [px, py] = [Math.floor(x * scale), Math.floor(y * scale)];
    if (px < 0 || py < 0 || px >= picture.width || py >= picture.height) return null;
    const from = (py * picture.width + px) * 4;
    return [...picture.rgba.subarray(from, from + 3)];
  };
  const hex = (rgb: number[] | null | undefined) =>
    rgb ? `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}` : '';
  const own = [1, 3, 5].map((i) => Number.parseInt(said.ring.slice(i, i + 2), 16));
  const isRing = (rgb: number[] | null) => rgb?.every((v, i) => Math.abs(v - (own[i] ?? 0)) <= SAME) === true;
  const sides = (['top', 'right', 'bottom', 'left'] as const).flatMap((side) =>
    ALONG.map((along): RingSide => {
      const [x, y] = [
        place.left + (place.right - place.left) * along,
        place.top + (place.bottom - place.top) * along,
      ];
      const line: (number[] | null)[] = [];
      // Out from the side, a pixel of the screen at a time, each at its middle.
      const edge = { top: place.top, right: place.right, bottom: place.bottom, left: place.left }[side];
      const way = side === 'top' || side === 'left' ? -1 : 1;
      const first = Math.round(edge * scale) + (way === 1 ? 0 : -1);
      const from = Math.round((place.offset - PAST) * scale);
      const to = Math.round((place.offset + said.width + PAST) * scale);
      for (let d = from; d < to; d++) {
        const on = (first + way * d + 0.5) / scale;
        line.push(side === 'top' || side === 'bottom' ? at(x, on) : at(on, y));
      }
      // The longest unbroken run of the ring's own colour.
      let [start, length] = [0, 0];
      for (let i = 0; i < line.length; i++) {
        let n = 0;
        while (i + n < line.length && isRing(line[i + n] ?? null)) n++;
        if (n > length) [start, length] = [i, n];
        i += n;
      }
      return {
        at: `${side} ${String(along)}`,
        px: length,
        ring: hex(line[start + Math.floor(length / 2)]),
        inside: hex(line[start - 1]),
        outside: hex(line[start + length]),
        across: line.map(hex).join(' '),
      };
    }),
  );
  return { ...said, drawn: Math.floor(said.width * scale), sides };
}

/** What is wrong with a ring, in words: cut off, not whole on a side, or under 3:1 to what lies beside it. */
export function ringFaults(read: RingRead): string[] {
  const faults = read.cuts.map((by) => `ring cut by ${by}`);
  const beside = read.sides.flatMap(({ at, ring, inside, outside }) => [
    { at: `inside ${at}`, ring, hex: inside },
    { at: `outside ${at}`, ring, hex: outside },
  ]);
  for (const { at, px, across } of read.sides)
    // Thinner, it is not whole; wider, what lies beside it has its colour and was taken for it.
    if (px !== read.drawn)
      faults.push(`${String(px)} of its ${String(read.drawn)} px drawn on the ${at}: ${across}`);
  if (read.lit) beside.push({ at: 'the silk’s brightest light', ring: read.ring, hex: read.lit });
  const seen = beside.filter(({ ring, hex }) => ring && hex);
  if (seen.length < 12) faults.push(`only ${String(seen.length)} neighbours read`);
  for (const { at, ring, hex } of seen) {
    const ratio = contrastRatio(ring, hex);
    if (ratio < 3) faults.push(`ring ${ring} on ${at} ${hex} ${ratio.toFixed(2)}:1`);
  }
  return faults;
}
