// eslint-disable-next-line no-restricted-imports -- only this test: PDF.js's own Node canvas stands in for the page's
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SWITCH_STYLES, type DrawnSwitch } from '../../../../shared/appearance/switches/switches';
import { canvasSize, drawFace, drawStill, onward, type Size } from './face';
import type { Drawing } from './kit';
// Here before the stand-in window is: what it brings looks at the page as it comes.
import './SwitchFace';
import { bringSwitches, switchesNow, switchesShown } from './styles-shown';

/*
 * The eleven drawn switches (alpha.31), drawn here as the window draws them, on PDF.js's own Node canvas. A volunteer
 * must know on from off at a glance, at 44 by 24 and from across a table: by where the knob is and by its light, never
 * by a colour alone.
 */

interface NodeCanvas {
  width: number;
  height: number;
  getContext(kind: '2d'): CanvasRenderingContext2D;
}
const canvas = createRequire(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))(
  '@napi-rs/canvas',
) as { createCanvas(w: number, h: number): NodeCanvas; Path2D: typeof Path2D };

const DRAWN = SWITCH_STYLES.filter((s): s is DrawnSwitch => s !== 'plain' && s !== 'glass');
const drawings = new Map<DrawnSwitch, Drawing>();

function fresh(): HTMLCanvasElement {
  const made = canvas.createCanvas(1, 1);
  Object.assign(made, { ownerDocument: { createElement: fresh } });
  return made as unknown as HTMLCanvasElement;
}
interface Picture {
  data: Uint8ClampedArray;
  w: number;
  h: number;
}
function drawn(style: DrawnSwitch, p: number, size: Partial<Size> = {}, way = p * 2 - 1): Picture {
  const drawing = drawings.get(style);
  if (!drawing) throw new Error(`${style} did not come`);
  const whole: Size = { large: false, h: 24, dpr: 2, dark: true, ...size };
  const node = fresh();
  drawFace(node, drawing, whole, p, way);
  const [w, h] = [node.width, node.height];
  const g = node.getContext('2d');
  if (!g) throw new Error('no canvas here');
  return { data: g.getImageData(0, 0, w, h).data, w, h };
}
/** How light a round part of the small one is, 0 to 255: `x` in its own 44, one knob's middle or the other's. */
function light({ data, w, h }: Picture, x: number): number {
  const [cx, cy, r] = [(x / 44) * w, h / 2, h * 0.3];
  let [sum, many] = [0, 0];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (Math.hypot(i + 0.5 - cx, j + 0.5 - cy) > r) continue;
      const n = (j * w + i) * 4;
      sum += 0.2126 * (data[n] ?? 0) + 0.7152 * (data[n + 1] ?? 0) + 0.0722 * (data[n + 2] ?? 0);
      many++;
    }
  return sum / many;
}
const [LEFT, RIGHT] = [12.5, 31.5];

beforeAll(async () => {
  vi.stubGlobal('Path2D', canvas.Path2D);
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), devicePixelRatio: 2 });
  vi.stubGlobal('document', { documentElement: { dataset: {} } });
  for (const style of DRAWN) bringSwitches(style);
  await vi.waitFor(() => {
    for (const style of DRAWN) expect(switchesNow(style).drawn, style).not.toBeNull();
  }, 20_000);
  for (const style of DRAWN) {
    const come = switchesNow(style).drawn;
    if (come) drawings.set(style, come.drawing);
  }
  vi.unstubAllGlobals();
  vi.stubGlobal('Path2D', canvas.Path2D);
}, 30_000);

describe.each(DRAWN)('%s', (style) => {
  it.each([true, false])('small, says on by its place and by its light (dark window: %s)', (dark) => {
    const [off, on] = [drawn(style, 0, { dark }), drawn(style, 1, { dark })];
    // Lit, the knob is far lighter than it was in the shade at the other end.
    expect(light(on, RIGHT) - light(off, LEFT)).toBeGreaterThan(40);
    // And the end it goes to is another thing altogether once it is there.
    expect(light(on, RIGHT) - light(off, RIGHT)).toBeGreaterThan(60);
  });

  it('is only itself: nothing of it outside its round ends, so it sits on any colour', () => {
    for (const p of [0, 0.5, 1]) {
      const { data, w, h } = drawn(style, p);
      for (const [x, y] of [
        [0, 0],
        [w - 1, 0],
        [0, h - 1],
        [w - 1, h - 1],
      ] as const)
        expect(data[(y * w + x) * 4 + 3], `corner ${String(x)} ${String(y)} at ${String(p)}`).toBe(0);
    }
  });

  // A picture of another canvas had the browser style and lay out the whole window first: once for every switch that came
  // into it, in the middle of Pro and Simple changing (alpha.33).
  it('is put at rest as it is drawn, and never as a picture of another canvas', () => {
    const drawing = drawings.get(style);
    const node = fresh();
    const g = node.getContext('2d');
    if (!drawing || !g) throw new Error(`${style} did not come`);
    const pictures = vi.spyOn(g, 'drawImage');
    for (const p of [0, 1]) {
      drawStill(node, style, drawing, { large: false, h: 24, dpr: 2, dark: true }, p === 1);
      const still = drawn(style, p);
      expect([node.width, node.height]).toEqual([still.w, still.h]);
      expect(Buffer.from(g.getImageData(0, 0, still.w, still.h).data).equals(Buffer.from(still.data))).toBe(
        true,
      );
    }
    expect(pictures).not.toHaveBeenCalled();
  });

  it('is the same picture each time it stands in one place, large and small', () => {
    for (const large of [false, true])
      for (const p of [0, 1]) {
        const [one, two] = [drawn(style, p, { large }), drawn(style, p, { large })];
        expect(Buffer.from(one.data).equals(Buffer.from(two.data))).toBe(true);
      }
  });

  it('moves in no more than 0.6 s small and 0.9 s large', () => {
    const drawing = drawings.get(style);
    expect(drawing?.ms.small).toBeLessThanOrEqual(600);
    expect(drawing?.ms.large).toBeLessThanOrEqual(900);
  });

  it('has no green, teal, purple or pink in it', () => {
    for (const large of [false, true])
      for (const p of [0, 0.5, 1]) {
        const { data } = drawn(style, p, { large, dpr: 1 });
        let [strange, seen] = [0, 0];
        for (let n = 0; n < data.length; n += 4) {
          const [r, g, b] = [(data[n] ?? 0) / 255, (data[n + 1] ?? 0) / 255, (data[n + 2] ?? 0) / 255];
          const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
          if ((data[n + 3] ?? 0) < 200) continue;
          seen++;
          const chroma = most - least;
          if (chroma < 0.16) continue;
          const sixth =
            most === r
              ? ((g - b) / chroma + 6) % 6
              : most === g
                ? (b - r) / chroma + 2
                : (r - g) / chroma + 4;
          const hue = sixth * 60;
          if ((hue > 80 && hue < 188) || (hue > 262 && hue < 345)) strange++;
        }
        expect(strange / seen, `${large ? 'large' : 'small'} at ${String(p)}`).toBeLessThan(0.01);
      }
  });
});

describe('one movement', () => {
  it('goes at one pace, is turned round from where it stands, and ends exactly at rest', () => {
    let at = { p: 0, way: 1 };
    for (let n = 0; n < 15; n++) at = onward(at, true, 20, 600);
    expect(at.p).toBeCloseTo(0.5);
    // Turned round: back over the way it came, in the same time, never a jump.
    const turned = onward(at, false, 20, 600);
    expect(at.p - turned.p).toBeCloseTo(20 / 600);
    expect(turned.way).toBeLessThan(at.way);
    expect(turned.way).toBeGreaterThan(-1);
    let back = turned;
    for (let n = 0; n < 14; n++) back = onward(back, false, 20, 600);
    expect(back.p).toBe(0);
    expect(back.way).toBeCloseTo(-1, 1);
    // A computer that was busy for a second does not go past the end.
    expect(onward({ p: 0.4, way: 1 }, true, 1000, 600)).toEqual({ p: 1, way: 1 });
  });

  it('is the chosen one in the very first frame of a window, and after one is chosen while no switch is there', () => {
    const dataset: Record<string, string> = { switches: 'tide', base: 'light' };
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), devicePixelRatio: 2 });
    vi.stubGlobal('document', { documentElement: { dataset } });
    // Nothing has listened yet: no Plain switch stands there first.
    const first = switchesShown();
    expect(first).toMatchObject({ style: 'tide', ready: true, dark: false, dpr: 2 });
    // Asked again it is the same answer, or a page would draw it without end.
    expect(switchesShown()).toBe(first);
    Object.assign(dataset, { switches: 'neon', base: 'dark' });
    expect(switchesShown()).toMatchObject({ style: 'neon', ready: true, dark: true });
    vi.unstubAllGlobals();
    vi.stubGlobal('Path2D', canvas.Path2D);
  });

  it('tells every card that waits when another style’s drawing comes, though this window’s own is as it was', async () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), devicePixelRatio: 2 });
    vi.stubGlobal('document', { documentElement: { dataset: { switches: 'tide', base: 'dark' } } });
    const before = switchesShown();
    expect(switchesNow('glass').ready).toBe(false);
    bringSwitches('glass');
    await vi.waitFor(() => expect(switchesNow('glass').ready).toBe(true), 10_000);
    // The same in what it says, and a new one: only so does React draw the cards again.
    expect(switchesShown()).toEqual(before);
    expect(switchesShown()).not.toBe(before);
    vi.unstubAllGlobals();
    vi.stubGlobal('Path2D', canvas.Path2D);
  });

  it('takes the room of one switch in every window, and a larger one where it is shown', () => {
    expect(canvasSize({ large: false, h: 24 })).toEqual({ w: 44, h: 24 });
    expect(canvasSize({ large: false, h: 28 })).toEqual({ w: 51, h: 28 });
    expect(canvasSize({ large: true, h: 24 })).toEqual({ w: 184, h: 98 });
  });
});
