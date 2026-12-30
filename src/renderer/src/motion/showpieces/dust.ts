import { CONSOLE_GLIDE30 } from '../console/console-motion';
import { trackConsoleAnimation30 } from '../console/console-transition';
import { besideLive31 } from './beside-live';
import { paced31 } from './brisk';
import { showpiece31 } from './showpiece';
import { gapOf31, slideFrames31, slides31, type SlidingRow31 } from '../cards/slide-beside';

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
/** The rows below glide up into the place of the one that went. */
const GLIDE_MS31 = 360;
/** How long the glow takes to run along the row, as a share of the whole, and how long one grain lives. */
const FRONT = 0.5;
const LIFE = 0.46;
/** The room the grains have to fly in, round the row. */
const ROOM = { left: 24, top: 84, right: 190, bottom: 46 } as const;
const MOST_ROWS = 6;
const MOST_GRAINS = 12_000;
/** The most picture points all of it may take, so rows far apart on a large screen are drawn as quickly as one. */
const MOST_POINTS = 1_600_000;
/** A row with less of it in sight than this is not there to be seen. */
const IN_SIGHT = 0.75;
/** Reading the rows' pictures may keep the window this long, and no longer: the rest go without theirs. */
const MOST_MS = 8;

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
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) return null;
  const draw = (pictures: boolean): void => {
    // A new canvas each time: one that has taken a picture from elsewhere is not to be read back until its size is set.
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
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
    if (canvas.width === 0 || canvas.height === 0) return null;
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
 * Nothing is made anew for a frame, and any moment can be asked for. On a pale window every grain is at full strength.
 */
export function drawDust31(
  out: ImageData,
  rows: readonly Leaving[],
  at: number,
  scale: number,
  metal: Rgb,
  light: Rgb,
  pale = false,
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
        const seen =
          Math.max(solid, 150) * fly.seen * (spark || pale ? 1 : 0.82) * (bare ? smooth(t / 0.3) : 1);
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

/** What lies between the lists and the window's foot: the grains stay above it. */
const SHOW_BAR = ':is([data-testid="layer-bar"], [data-testid="simple-buttons"])';
/** Kept while it stands: it is after every list, and each look for it went through all of a long one (alpha.33). */
let showBar: Element | null = null;

/** Where the grains may fly round these rows. */
function roomRound(boxes: readonly DOMRect[]): { left: number; top: number; right: number; bottom: number } {
  if (!showBar?.isConnected) showBar = document.querySelector(SHOW_BAR);
  const floor = showBar?.getBoundingClientRect().top ?? innerHeight;
  const left = Math.min(...boxes.map((b) => b.left));
  const top = Math.min(...boxes.map((b) => b.top));
  const right = Math.max(...boxes.map((b) => b.right));
  const bottom = Math.max(...boxes.map((b) => b.bottom));
  const room = besideLive31({ left, top, right, bottom });
  return {
    left: Math.max(room.left, left - ROOM.left),
    top: Math.max(room.top, top - ROOM.top),
    right: Math.min(room.right, right + ROOM.right),
    bottom: Math.min(room.bottom, floor, bottom + ROOM.bottom),
  };
}

/** How finely it is drawn: one row as sharp as the screen, several at one point to a point, never more points than MOST_POINTS. */
export const dustScale31 = (rows: number, width: number, height: number, screen: number): number =>
  Math.min(rows > 1 ? 1 : 2, screen, Math.sqrt(MOST_POINTS / Math.max(1, width * height)));

/** The whole pixel of the screen at or before this place (at 125, 150 or 175 % the window's own are fractions of one). */
export const onPixel31 = (at: number, screen: number): number => Math.floor(at * screen + 1e-4) / screen;

interface Drawn {
  picture: ImageData;
  box: DOMRect;
  /** How finely it is drawn (dustScale31): the picture's own width is rounded, so it cannot say. */
  scale: number;
}

/** The rows' pictures over the window, played from whole to gone, or from gone to whole. Gives how to end it at once. */
function play(rows: readonly Drawn[], back: boolean, done?: () => void): (() => void) | null {
  const [first] = rows;
  const pen = document.createElement('canvas').getContext('2d');
  if (!first || !pen) {
    done?.();
    return null;
  }
  const { scale } = first;
  const { right, bottom, ...from } = roomRound(rows.map((r) => r.box));
  // On the screen's own pixels, or the whole row looks soft until it is gone.
  const left = onPixel31(from.left, devicePixelRatio || 1);
  const top = onPixel31(from.top, devicePixelRatio || 1);
  const { canvas } = pen;
  canvas.width = Math.ceil((right - left) * scale);
  canvas.height = Math.ceil((bottom - top) * scale);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset['showpiece'] = back ? 'gather' : 'dust';
  canvas.style.cssText = `position:fixed;left:${String(left)}px;top:${String(top)}px;width:${String(canvas.width / scale)}px;height:${String(canvas.height / scale)}px;pointer-events:none;z-index:60`;
  const placed = rows.map(({ picture, box }) => ({
    picture,
    x: Math.round((box.left - left) * scale),
    y: Math.round((box.top - top) * scale),
  }));
  const out = pen.createImageData(canvas.width, canvas.height);
  const pale = getComputedStyle(document.documentElement).colorScheme === 'light';
  const [metal, light] = GOLD[pale ? 'light' : 'dark'];
  const length = paced31(back ? GATHER_MS31 : DUST_MS31);
  let start = 0;
  let next = 0;
  const end = (): void => {
    cancelAnimationFrame(next);
    canvas.remove();
    done?.();
  };
  const frame = (now: number): void => {
    start ||= now;
    const at = Math.min(1, (now - start) / length);
    // The show moved on: the operator's eye belongs to it.
    if (at >= 1 || !showpiece31()) {
      end();
      return;
    }
    drawDust31(out, placed, back ? 1 - smooth(at) : at, scale, metal, light, pale);
    pen.putImageData(out, 0, 0);
    next = requestAnimationFrame(frame);
  };
  drawDust31(out, placed, back ? 1 : 0, scale, metal, light, pale);
  pen.putImageData(out, 0, 0);
  document.body.append(canvas);
  next = requestAnimationFrame(frame);
  return end;
}

const named = (id: string): string =>
  `:is([data-select-id="${CSS.escape(id)}"],[data-structure-row="${CSS.escape(id)}"])`;
const ROW = ':is([data-select-id],[data-structure-row])';
const idOf = (row: Element): string =>
  row.getAttribute('data-select-id') ?? row.getAttribute('data-structure-row') ?? '';
/** The rows of these ids, all in one look through the page: to look for each in turn held a list of 500 up. */
function rowsOf(root: ParentNode, ids: { has(id: string): boolean }): Map<string, HTMLElement> {
  const found = new Map<string, HTMLElement>();
  for (const row of root.querySelectorAll<HTMLElement>(ROW)) {
    const id = idOf(row);
    if (ids.has(id) && !found.has(id)) found.set(id, row);
  }
  return found;
}

/** The part of the window a row's list shows of itself: a list that scrolls hides the rows above and below. */
function shownIn(row: HTMLElement): { top: number; bottom: number } {
  const shown = { top: 0, bottom: innerHeight };
  for (let el = row.parentElement; el && el !== document.body; el = el.parentElement) {
    if (getComputedStyle(el).overflowY === 'visible') continue;
    const { top, bottom } = el.getBoundingClientRect();
    shown.top = Math.max(shown.top, top - 1);
    shown.bottom = Math.min(shown.bottom, bottom + 1);
  }
  return shown;
}

/**
 * The rows of these ids that can be seen now, a card by its own line, never the slides under it. One its list hides a
 * little of is there too, as far as it is seen: an audio playlist put back 2 px under its list's edge had no dust.
 */
function seen(ids: readonly string[]): { id: string; row: HTMLElement; line: HTMLElement; box: DOMRect }[] {
  const found = [];
  const all = rowsOf(document, new Set(ids));
  for (const id of ids) {
    const row = all.get(id);
    const line = row?.querySelector<HTMLElement>('[data-testid="playlist-item"]') ?? row;
    if (!row || !line) continue;
    const box = line.getBoundingClientRect();
    if (box.width < 1 || box.height > 160) continue;
    const shown = shownIn(row);
    const top = Math.max(box.top, shown.top);
    const high = Math.min(box.bottom, shown.bottom) - top;
    if (high < box.height * IN_SIGHT) continue;
    const cut = high < box.height ? new DOMRect(box.left, top, box.width, high) : box;
    found.push({ id, row, line, box: cut });
    if (found.length === MOST_ROWS) break;
  }
  return found;
}
function picturesOf(rows: ReturnType<typeof seen>): Drawn[] {
  if (rows.length === 0) return [];
  const room = roomRound(rows.map(({ box }) => box));
  const scale = dustScale31(
    rows.length,
    room.right - room.left,
    room.bottom - room.top,
    devicePixelRatio || 1,
  );
  const began = performance.now();
  const pictures = [];
  for (const { line, box } of rows) {
    const picture = pictureOf(line, box, scale);
    if (picture) pictures.push({ picture, box, scale });
    if (performance.now() - began > MOST_MS) break;
  }
  return pictures;
}

/**
 * Whenever the page changes, in the same turn and before it is drawn, until `now` says it is done; at most a moment.
 * Gives how to stop sooner.
 */
function asChanged(now: () => boolean): () => void {
  const stop = (): void => {
    watch.disconnect();
    clearTimeout(late);
  };
  const watch = new MutationObserver(() => {
    try {
      if (now()) stop();
    } catch {
      stop();
    }
  });
  const late = setTimeout(stop, 1500);
  watch.observe(document.body, { childList: true, subtree: true });
  return stop;
}

/** What the rows under the dust are doing: one glide a row, so that a second delete takes each up from where it is. */
const glides = new Map<string, Animation>();
function dropGlides(): void {
  for (const glide of glides.values()) glide.cancel();
  glides.clear();
}
/**
 * The rows still there close the gap once the dust has cleared them, `since` ms after it began. One that stays, but has
 * grown under it (the library's first, chosen as another goes), shows its new line when the dust has passed that: given
 * back apart, as a second delete drops the glides and that line has still to wait.
 */
export function closeUp31(
  rows: readonly (SlidingRow31 & { id: string; el: Element; box: DOMRect })[],
  dust: readonly { readonly top: number }[],
  since: number,
): Animation | undefined {
  const timing = { duration: paced31(GLIDE_MS31), easing: CONSOLE_GLIDE30, fill: 'backwards' } as const;
  let line: Animation | undefined;
  for (const slide of slides31(rows)) {
    const { id, el, by, foot, start, height } = slide;
    if (Math.abs(by) >= 1 || foot > 0) {
      const delay = Math.max(0, 240 - since);
      glides.set(id, trackConsoleAnimation30(el.animate(slideFrames31(slide), { ...timing, delay })));
    } else if (dust.some(({ top }) => top > start && top < start + height - 1)) {
      const delay = Math.max(0, paced31(DUST_MS31) * (1 - LIFE) - since);
      line = el
        .querySelector('[data-testid="add-to-playlist"]')
        ?.animate([{ opacity: 0 }, { opacity: 1 }], { ...timing, duration: paced31(GLIDE_MS31) / 2, delay });
      if (line) trackConsoleAnimation30(line);
    }
  }
  return line;
}
/**
 * Where the rows that stay are drawn, as `gone` are about to leave `list`: those in the window, and those that may come
 * into it, so no farther off than all that goes is high, and a window more for a list that moves or a line that is added.
 * The rest of a long list is not asked. The rows stand one under the other in the page's own order.
 */
export function topsNear31(
  list: readonly Element[],
  first: Element,
  gone: ReadonlySet<string>,
): Map<string, number> {
  const going = list.filter((el) => gone.has(idOf(el)));
  const high =
    (going.at(-1)?.getBoundingClientRect().bottom ?? 0) - (going[0]?.getBoundingClientRect().top ?? 0);
  const reach = innerHeight + Math.max(0, high);
  let from = Math.max(0, list.indexOf(first));
  while (from > 0 && (list[from - 1]?.getBoundingClientRect().bottom ?? 0) >= -reach) from -= 1;
  const tops = new Map<string, number>();
  for (const el of list.slice(from)) {
    const { top } = el.getBoundingClientRect();
    if (top > innerHeight + reach) break;
    if (!gone.has(idOf(el))) tops.set(idOf(el), top);
  }
  return tops;
}

/** The dust that flies now, by what it was: Undo ends it as it brings those rows back. */
const flying = new Set<{ ids: ReadonlySet<string>; end: () => void }>();
let endGathering: (() => void) | null = null;

/**
 * Call it as the rows of these ids are deleted, in the same turn: as they leave the page they go as dust. It is only
 * their picture, so nothing that goes wrong in it is any matter of the delete's.
 */
export function dustAway31(ids: readonly string[]): void {
  try {
    if (typeof document !== 'undefined' && showpiece31()) goAsDust(ids);
  } catch {
    // The rows go, as they were asked to.
  }
}
function goAsDust(ids: readonly string[]): void {
  // Deleted while Undo still gathers them: they are the rows again, and go from there.
  endGathering?.();
  const rows = seen(ids);
  const pictures = picturesOf(rows);
  const first = rows[0]?.row;
  const list = first?.parentElement;
  if (pictures.length === 0 || !first || !list) return;
  const gone = new Set(ids);
  // By their ids: the list may be drawn anew without the rows that go.
  const tops = topsNear31([...list.querySelectorAll(ROW)], first, gone);
  let left = rows.length;
  let began = 0;
  let line: Animation | undefined;
  let endDust: (() => void) | null = null;
  const dust = {
    ids: gone,
    end: () => {
      stop();
      endDust?.();
      dropGlides();
      line?.cancel();
    },
  };
  const stop = asChanged(() => {
    const still = rows.filter(
      ({ id, row }) => (row.isConnected && idOf(row) === id) || document.querySelector(named(id)) !== null,
    ).length;
    if (still === left) return false;
    left = still;
    if (!showpiece31()) return true;
    // Several may go one by one: all of them are dust from the first, and the rows under them wait for the last.
    if (began === 0) {
      began = performance.now();
      flying.add(dust);
      endDust = play(pictures, false, () => {
        flying.delete(dust);
        // Something is live now: nothing goes on gliding under it.
        if (showpiece31()) return;
        dropGlides();
        line?.cancel();
      });
    }
    dropGlides();
    line?.cancel();
    // All are measured before any moves; one out of the window where it was and where it is stays as it is.
    const there = rowsOf(list.isConnected ? list : document, tops);
    const now = [...tops].flatMap(([id, start]) => {
      const el = there.get(id);
      if (!el) return [];
      const box = el.getBoundingClientRect();
      if (Math.max(start, box.top) + box.height < 0 || Math.min(start, box.top) > innerHeight) return [];
      return [{ id, el, box, start, top: box.top, height: box.height, gap: gapOf31(el) }];
    });
    line = closeUp31(
      now,
      pictures.map(({ box }) => box),
      performance.now() - began,
    );
    return left === 0;
  });
}

/** Call it just before Undo brings the rows of these ids back: their dust flies in and is the rows again. */
export function gatherBack31(ids: readonly string[]): void {
  try {
    if (typeof document !== 'undefined' && showpiece31()) gather(ids);
  } catch {
    // The rows come back, as they were asked to.
  }
}
function gather(ids: readonly string[]): void {
  asChanged(() => {
    if (document.querySelector(named(ids[0] ?? '')) === null) return false;
    if (!showpiece31()) return true;
    endGathering?.();
    // Undone while their dust still flies: it has nothing to be the dust of, and there is no gap to close.
    for (const dust of flying) if (ids.some((id) => dust.ids.has(id))) dust.end();
    const rows = seen(ids);
    const pictures = picturesOf(rows);
    if (pictures.length === 0) return true;
    // Pressable from the first frame; only its paint waits for the grains.
    const formed = new Set(pictures.map(({ box }) => box));
    const waits = rows
      .filter(({ box }) => formed.has(box))
      .map(({ line }) => line.animate({ opacity: [0, 0] }, { duration: paced31(GATHER_MS31) + 400 }));
    endGathering = play(pictures, true, () => {
      endGathering = null;
      for (const wait of waits) wait.cancel();
    });
    return true;
  });
}
