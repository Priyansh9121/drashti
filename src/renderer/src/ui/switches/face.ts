import { blend, clamp, css, down, glide, glow, pill, type Drawing, type Face } from './kit';

/*
 * A drawn switch on its canvas (alpha.31): painted once and then still, and again only while it moves. Each of its two
 * places at rest is kept as a picture, so a window full of switches is drawn from one.
 */

/** The small one is the size of every switch in the windows; the large one stands in the Appearance window. */
const SMALL = { w: 44, h: 24 } as const;
const LARGE = { w: 144, h: 62, round: 20, above: 16, below: 20 } as const;

export interface Size {
  large: boolean;
  /** The small one's height; its width keeps its shape. */
  h: number;
  dpr: number;
  dark: boolean;
}

/** How large the canvas is, in the window's px. */
export function canvasSize({ large, h }: Pick<Size, 'large' | 'h'>): { w: number; h: number } {
  return large
    ? { w: LARGE.w + 2 * LARGE.round, h: LARGE.h + LARGE.above + LARGE.below }
    : { w: Math.round((h * SMALL.w) / SMALL.h), h };
}

/**
 * Where it stands after another `passed` ms, 0 off and 1 on. It goes from wherever it is, at one pace, so one turned
 * round half-way is back in half the time. `way` is the way it goes: turned round, it swings into it.
 */
export function onward(
  { p, way }: { readonly p: number; readonly way: number },
  on: boolean,
  passed: number,
  ms: number,
): { p: number; way: number } {
  const to = on ? 1 : -1;
  const next = clamp(p + (to * passed) / ms);
  // Many small steps never add up to the very end: a hair before it is the end, and nothing is drawn after it.
  const end = on ? 1 : 0;
  return {
    p: Math.abs(end - next) < 1e-6 ? end : next,
    way: way + (to - way) * Math.min(1, passed / 90),
  };
}

export function drawFace(
  canvas: HTMLCanvasElement,
  drawing: Drawing,
  size: Size,
  p: number,
  way: number,
): void {
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return;
  const { large, dpr, dark } = size;
  const whole = canvasSize(size);
  const [width, height] = [Math.round(whole.w * dpr), Math.round(whole.h * dpr)];
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const [ox, oy] = large ? [LARGE.round, LARGE.above] : [0, 0];
  const f: Face = {
    g,
    w: large ? LARGE.w : whole.w,
    h: large ? LARGE.h : whole.h,
    ox,
    oy,
    dpr,
    p,
    way,
    large,
    dark,
  };
  g.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
  g.clearRect(-ox, -oy, whole.w, whole.h);
  g.save();
  if (large) room(f, drawing);
  drawing.paint(f);
  g.restore();
}

/** The room round a large one: its own colour, which changes with it, light from above, and the shadow it throws. */
function room(f: Face, drawing: Drawing): void {
  const { g, w, h, ox, oy } = f;
  const colour = blend(drawing.room[0], drawing.room[1], glide(clamp(f.p)));
  g.fillStyle = down(g, -oy, h + LARGE.below, [
    [0, css(blend(colour, [255, 255, 255], 0.1))],
    [0.55, css(colour)],
    [1, css(blend(colour, [0, 0, 0], 0.12))],
  ]);
  g.fillRect(-ox, -oy, w + 2 * ox, h + oy + LARGE.below);
  drawing.around?.(f);
  const bright = (colour[0] * 0.3 + colour[1] * 0.59 + colour[2] * 0.11) / 255;
  glow(g, w * 0.25, -oy, h * 1.4, [255, 255, 255], 0.1 * bright);
  g.save();
  g.shadowColor = `rgb(0 0 0 / ${(0.62 - 0.3 * bright).toFixed(3)})`;
  g.shadowBlur = 13 * f.dpr;
  g.shadowOffsetY = 7 * f.dpr;
  pill(g, 2, 2, w - 4, h - 4);
  g.fillStyle = '#000000';
  g.fill();
  g.restore();
}

const stills = new Map<string, ImageData>();
/**
 * One of the two places at rest, from its kept picture: its points alone. To draw another canvas into one that is in the
 * window, the browser first styles and lays out all that has changed there (alpha.33).
 */
export function drawStill(
  canvas: HTMLCanvasElement,
  name: string,
  drawing: Drawing,
  size: Size,
  on: boolean,
): void {
  const key = [name, size.large, size.h, size.dpr, size.dark, on].join(' ');
  let still = stills.get(key);
  if (!still) {
    const sheet = canvas.ownerDocument.createElement('canvas');
    drawFace(sheet, drawing, size, on ? 1 : 0, on ? 1 : -1);
    still = sheet
      .getContext('2d', { willReadFrequently: true })
      ?.getImageData(0, 0, sheet.width, sheet.height);
    if (!still) return;
    // As many as one window shows at one size, both ways; another screen's or size's take their place.
    if (stills.size > 64) stills.clear();
    stills.set(key, still);
  }
  canvas.width = still.width;
  canvas.height = still.height;
  canvas.getContext('2d', { willReadFrequently: true })?.putImageData(still, 0, 0);
}
