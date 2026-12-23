import { CONSOLE_GLIDE30 } from './console-motion30';
import { trackConsoleAnimation30 } from './console-transition30';
import { showpiece31 } from './showpiece31';

/*
 * A deleted row leaves as gold dust, and Undo gathers it back (alpha.31; the owner, 23 Dec: "add delete playlist
 * transitions, crazy animations and transitions from the photos": particle disintegration, animated undo). A glow runs
 * along the row, and behind it the row breaks into grains of its own colours that turn to the colour's metal, are carried
 * off and go out, while the rows under it glide up.
 *
 * All of it is one small picture over the window, drawn by the pixel (no layer for a grain, so a slow graphics chip is
 * asked for nothing), and it is gone with its last grain. The row itself has gone at once, as ever: what is pressed
 * meanwhile is the list as it now is.
 */

export const DUST_MS31 = 980;
export const GATHER_MS31 = 760;
/** How long the glow takes to run along the row, as a share of the whole, and how long one grain lives. */
const FRONT = 0.5;
const LIFE = 0.46;
/** The room the grains have to fly in, round the row. */
const ROOM = { left: 24, top: 84, right: 190, bottom: 46 } as const;
const MOST_ROWS = 6;
const MOST_GRAINS = 12_000;

const clamp = (n: number): number => Math.max(0, Math.min(1, n));
const smooth = (n: number): number => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};
/** The same grain is the same each time it is asked for: no list of random numbers to keep. */
const chance = (i: number, salt: number): number => {
  let n = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
};

/** When the grain at `across` (0 to 1 along the row) lets go, in the whole's time. */
export const letsGo31 = (across: number, grain: number): number =>
  across * FRONT + chance(grain, 1) * (1 - FRONT - LIFE);

/** Where a grain is `t` (0 to 1) into its flight, from its place in the row, in pixels: up and away, never straight. */
export function flight31(grain: number, t: number): { x: number; y: number; seen: number } {
  const far = 0.35 + 0.65 * chance(grain, 2);
  const out = 1 - (1 - t) ** 2;
  return {
    x: out * 128 * far + Math.sin(t * 5 + chance(grain, 3) * 6.28) * 7 * t,
    y: -out * 54 * chance(grain, 4) + Math.cos(t * 4 + chance(grain, 5) * 6.28) * 9 * t + 22 * t * t,
    seen: 1 - smooth((t - 0.38) / 0.62),
  };
}

type Rgb = readonly [number, number, number];
/** Gold and its light, seen on a dark window and on a light one: always gold, whatever the colour's own metal. */
const GOLD: Record<'dark' | 'light', readonly [metal: Rgb, light: Rgb]> = {
  dark: [
    [233, 185, 73],
    [255, 246, 220],
  ],
  light: [
    [184, 124, 14],
    [236, 178, 48],
  ],
};

/** A row as it stands, drawn again: its plate, its icons, its pictures and its words, in their places. */
function pictureOf(row: HTMLElement, box: DOMRect, scale: number): ImageData | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen || canvas.width === 0 || canvas.height === 0) return null;
  const draw = (pictures: boolean): void => {
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.setTransform(scale, 0, 0, scale, -box.left * scale, -box.top * scale);
    const walk = (node: Element): void => {
      const style = getComputedStyle(node);
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return;
      const at = node.getBoundingClientRect();
      if (style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
        pen.fillStyle = style.backgroundColor;
        pen.beginPath();
        pen.roundRect(at.left, at.top, at.width, at.height, Number.parseFloat(style.borderRadius) || 0);
        pen.fill();
      }
      if (node instanceof SVGSVGElement) {
        const view = node.viewBox.baseVal;
        const size = at.width / (view.width || 24);
        pen.save();
        pen.translate(at.left, at.top);
        pen.scale(size, size);
        pen.strokeStyle = style.color;
        pen.lineWidth = Number.parseFloat(style.strokeWidth) || 2;
        pen.lineCap = pen.lineJoin = 'round';
        for (const shape of node.querySelectorAll('path'))
          pen.stroke(new Path2D(shape.getAttribute('d') ?? ''));
        pen.restore();
        return;
      }
      if (node instanceof HTMLImageElement) {
        if (pictures && node.complete && node.naturalWidth > 0)
          pen.drawImage(node, at.left, at.top, at.width, at.height);
        return;
      }
      for (const child of node.childNodes) {
        if (child instanceof Element) walk(child);
        const words = child.nodeType === Node.TEXT_NODE ? (child.textContent ?? '').trim() : '';
        if (words === '') continue;
        const range = document.createRange();
        range.selectNodeContents(child);
        const line = range.getBoundingClientRect();
        if (line.width < 1 || line.height < 1) continue;
        pen.save();
        pen.beginPath();
        pen.rect(at.left, at.top - 2, at.width, at.height + 4);
        pen.clip();
        pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        pen.fillStyle = style.color;
        const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText(words);
        pen.fillText(words, line.left, line.top + (line.height - up - down) / 2 + up);
        pen.restore();
      }
    };
    walk(row);
  };
  // A picture from elsewhere may not be read back: the row is then drawn without it.
  for (const pictures of [true, false]) {
    draw(pictures);
    try {
      return pen.getImageData(0, 0, canvas.width, canvas.height);
    } catch {
      continue;
    }
  }
  return null;
}

interface Leaving {
  /** Its picture, and where its top left stands in the canvas, in the canvas's pixels. */
  picture: ImageData;
  x: number;
  y: number;
}

/**
 * Draw the rows at `at` (0 whole, 1 gone) into `out`. What has not let go is the row's own pixel; what has is a grain.
 * Nothing is made anew for a frame, and any moment can be asked for.
 */
export function drawDust31(
  out: ImageData,
  rows: readonly Leaving[],
  at: number,
  scale: number,
  metal: Rgb,
  light: Rgb,
): void {
  const to = out.data;
  const { width: outWidth, height: outHeight } = out;
  to.fill(0);
  const pixels = rows.reduce((sum, { picture }) => sum + picture.width * picture.height, 0);
  const size = Math.max(Math.round(scale), Math.ceil(Math.sqrt(pixels / MOST_GRAINS)));
  for (const { picture, x: left, y: top } of rows) {
    const { data: from, width, height } = picture;
    for (let y = 0; y < height; y += size)
      for (let x = 0; x < width; x += size) {
        const grain = (y / size) * Math.ceil(width / size) + x / size;
        const due = letsGo31(x / width, grain);
        if (at <= due) {
          // Still the row: warmer the nearer the glow.
          const near = smooth(1 - (due - at) / 0.13) * (at > 0 ? 0.75 : 0);
          for (let v = y; v < Math.min(y + size, height); v++)
            for (let u = x; u < Math.min(x + size, width); u++) {
              const s = (v * width + u) * 4;
              const d = ((v + top) * outWidth + u + left) * 4;
              for (let c = 0; c < 3; c++)
                to[d + c] = (from[s + c] ?? 0) * (1 - near) + (light[c] ?? 0) * near;
              to[d + 3] = from[s + 3] ?? 0;
            }
          continue;
        }
        const s = ((y + (size >> 1)) * width + Math.min(x + (size >> 1), width - 1)) * 4;
        const solid = from[s + 3] ?? 0;
        const t = (at - due) / LIFE;
        // The row's bare parts give gold too, one place in three, unseen until it is in the air.
        const bare = solid < 12;
        if (t >= 1 || (bare && chance(grain, 7) > 0.34)) continue;
        const fly = flight31(grain, t);
        const px = Math.round(left + x + fly.x * scale);
        const py = Math.round(top + y + fly.y * scale);
        if (px < 0 || py < 0 || px + size > outWidth || py + size > outHeight) continue;
        // Its own colour turns to metal as it goes; one in nine is a spark.
        const spark = chance(grain, 6) > 0.89;
        const into = spark ? light : metal;
        const turned = bare ? 1 : smooth(t / 0.22) * 0.92;
        const seen = Math.max(solid, 150) * fly.seen * (spark ? 1 : 0.82) * (bare ? smooth(t / 0.3) : 1);
        for (let v = py; v < py + size; v++)
          for (let u = px; u < px + size; u++) {
            const d = (v * outWidth + u) * 4;
            if ((to[d + 3] ?? 0) > seen) continue;
            for (let c = 0; c < 3; c++)
              to[d + c] = (from[s + c] ?? 0) * (1 - turned) + (into[c] ?? 0) * turned;
            to[d + 3] = seen;
          }
      }
  }
}

/** The rows' pictures over the window, played from whole to gone, or from gone to whole. */
function play(rows: readonly { picture: ImageData; box: DOMRect }[], back: boolean, done?: () => void): void {
  const [first] = rows;
  const pen = document.createElement('canvas').getContext('2d');
  if (!first || !pen) {
    done?.();
    return;
  }
  const scale = first.picture.width / first.box.width;
  const left = Math.max(0, Math.min(...rows.map((r) => r.box.left)) - ROOM.left);
  const top = Math.max(0, Math.min(...rows.map((r) => r.box.top)) - ROOM.top);
  const right = Math.min(innerWidth, Math.max(...rows.map((r) => r.box.right)) + ROOM.right);
  const bottom = Math.min(innerHeight, Math.max(...rows.map((r) => r.box.bottom)) + ROOM.bottom);
  const { canvas } = pen;
  canvas.width = Math.ceil((right - left) * scale);
  canvas.height = Math.ceil((bottom - top) * scale);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset['showpiece31'] = back ? 'gather' : 'dust';
  canvas.style.cssText = `position:fixed;left:${String(left)}px;top:${String(top)}px;width:${String(canvas.width / scale)}px;height:${String(canvas.height / scale)}px;pointer-events:none;z-index:60`;
  const placed = rows.map(({ picture, box }) => ({
    picture,
    x: Math.round((box.left - left) * scale),
    y: Math.round((box.top - top) * scale),
  }));
  const out = pen.createImageData(canvas.width, canvas.height);
  const [metal, light] =
    GOLD[getComputedStyle(document.documentElement).colorScheme === 'light' ? 'light' : 'dark'];
  const length = back ? GATHER_MS31 : DUST_MS31;
  let start = 0;
  const frame = (now: number): void => {
    start ||= now;
    const at = Math.min(1, (now - start) / length);
    // The show moved on: the operator's eye belongs to it.
    if (at >= 1 || !showpiece31()) {
      canvas.remove();
      done?.();
      return;
    }
    drawDust31(out, placed, back ? 1 - smooth(at) : at, scale, metal, light);
    pen.putImageData(out, 0, 0);
    requestAnimationFrame(frame);
  };
  drawDust31(out, placed, back ? 1 : 0, scale, metal, light);
  pen.putImageData(out, 0, 0);
  document.body.append(canvas);
  requestAnimationFrame(frame);
}

const named = (id: string): string =>
  `:is([data-select-id="${CSS.escape(id)}"],[data-structure-row="${CSS.escape(id)}"])`;
const ROW = ':is([data-select-id],[data-structure-row])';

/** The rows of these ids that can be seen now, a card by its own line, never the slides under it. */
function seen(ids: readonly string[]): { id: string; row: HTMLElement; line: HTMLElement; box: DOMRect }[] {
  const found = [];
  for (const id of ids) {
    const row = document.querySelector<HTMLElement>(named(id));
    const line = row?.querySelector<HTMLElement>('[data-testid="playlist-item"]') ?? row;
    if (!row || !line) continue;
    const box = line.getBoundingClientRect();
    const list = row.parentElement?.getBoundingClientRect();
    if (
      !list ||
      box.width < 1 ||
      box.height > 160 ||
      box.bottom > innerHeight ||
      box.top < Math.max(0, list.top - 1)
    )
      continue;
    found.push({ id, row, line, box });
    if (found.length === MOST_ROWS) break;
  }
  return found;
}
const picturesOf = (rows: ReturnType<typeof seen>): { picture: ImageData; box: DOMRect }[] =>
  rows.flatMap(({ line, box }) => {
    const picture = pictureOf(line, box, Math.min(2, devicePixelRatio || 1));
    return picture ? [{ picture, box }] : [];
  });

/** Run `then` in the same turn as the page changes so that `ready`, before it is drawn; give up after a moment. */
function whenChanged(ready: () => boolean, then: () => void): void {
  const stop = (): void => {
    watch.disconnect();
    clearTimeout(late);
  };
  const watch = new MutationObserver(() => {
    if (!ready()) return;
    stop();
    then();
  });
  const late = setTimeout(stop, 1500);
  watch.observe(document.body, { childList: true, subtree: true });
}

/** Call it just before the rows of these ids are deleted: as they leave the page they go as dust. */
export function dustAway31(ids: readonly string[]): void {
  if (typeof document === 'undefined' || !showpiece31()) return;
  const rows = seen(ids);
  const pictures = picturesOf(rows);
  if (pictures.length === 0) return;
  // By their ids: the list may be drawn anew without the rows that go.
  const idOf = (el: Element): string =>
    el.getAttribute('data-select-id') ?? el.getAttribute('data-structure-row') ?? '';
  const tops = new Map(
    [...(rows[0]?.row.parentElement?.querySelectorAll(ROW) ?? [])]
      .filter((el) => !ids.includes(idOf(el)))
      .map((el) => [idOf(el), el.getBoundingClientRect().top]),
  );
  whenChanged(
    () => rows.every(({ id }) => document.querySelector(named(id)) === null),
    () => {
      if (!showpiece31()) return;
      play(pictures, false);
      // The rows under it wait for the dust to clear them, then close the gap.
      for (const [id, top] of tops) {
        const el = document.querySelector(named(id));
        const by = el ? top - el.getBoundingClientRect().top : 0;
        if (!el || Math.abs(by) < 1) continue;
        trackConsoleAnimation30(
          el.animate([{ translate: `0px ${String(by)}px` }, { translate: 'none' }], {
            duration: 360,
            delay: 240,
            easing: CONSOLE_GLIDE30,
            fill: 'backwards',
          }),
        );
      }
    },
  );
}

/** Call it just before Undo brings the rows of these ids back: their dust flies in and is the rows again. */
export function gatherBack31(ids: readonly string[]): void {
  if (typeof document === 'undefined' || !showpiece31()) return;
  whenChanged(
    () => document.querySelector(named(ids[0] ?? '')) !== null,
    () => {
      if (!showpiece31()) return;
      const rows = seen(ids);
      const pictures = picturesOf(rows);
      if (pictures.length === 0) return;
      // Pressable from the first frame; only its paint waits for the grains.
      const waits = rows.map(({ line }) =>
        line.animate({ opacity: [0, 0] }, { duration: GATHER_MS31 + 400 }),
      );
      play(pictures, true, () => {
        for (const wait of waits) wait.cancel();
      });
    },
  );
}
