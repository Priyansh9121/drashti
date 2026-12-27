import { memo, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { BIG_MOMENTS_30 } from '../../../../shared/wallpapers/big-moments';
import {
  HALL_DEPTHS,
  HALL_MOVES,
  HALL_MOVES_NAME,
  type HallMove,
} from '../../../../shared/slides/hall-moves';
import { PHASE2_TRANSITIONS } from '../../../../shared/decks/phase2-transition-registry';
import {
  isAddedTransition,
  TRANSITION_NAMES,
  type TransitionKind,
} from '../../../../shared/slides/transition-registry';
import { getCurrentEngineState } from '../../engine/engine-store';
import { somethingLive } from '../../engine/something-live';
import { effectsChip } from '../../render/warm-up/capability';
import { catalogueFrame, paintCatalogueLayers } from '../../render/transition/catalogue-paint';
import { EASE } from '../../render/transition/easing';
import { createGoldDustBackend30 } from '../../render/transition/big-moments/gold-dust';
import { createHallMoveScene, type HallMoveScene } from '../../render/transition/hall-moves';
import doorLeaf from '../../render/transition/rendered-pictures/door-leaf.webp';
import { createLetterPortalBackend30 } from '../../render/transition/big-moments/letter-portal';
import { createLineDrawingBackend30 } from '../../render/transition/big-moments/line-drawing';
import type { OutputEffectBackend } from '../../render/transition/big-moments/output-effect-session';
import { createPhotoTunnelBackend30 } from '../../render/transition/big-moments/photo-tunnel';
import { transitionFrame, wordsFrame, wordsMove } from '../../render/transition/transition-frame';
import type { ReworkCommand } from '../../render/transition/rework/transition-rework-types';
import { hallClock } from '../../render/transition/transitions-phase2';
import { throughUniverses } from '../../render/transition/big-moments/through-universes-way';
import type { Place } from '../../render/timer-shows/universes/universes-gl';
import {
  WHIRLWIND_PIECES31,
  WHIRLWIND_POSE31,
  WHIRLWIND_SPARK31,
  WHIRLWIND_SPARKS31,
  whirlwindLight31,
  whirlwindPieces31,
  whirlwindPose31,
  whirlwindSharp31,
  whirlwindSparks31,
} from '../../render/transition/big-moments/whirlwind';
import { choiceCard, ChosenMark } from '../../ui/buttons/choice';
import { cx } from '../../ui/drawing/cx';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Sparkles } from '../../ui/drawing/icons';
import { watching31, type Watching31 } from '../../ui/lists/in-sight';
import { motionOff } from '../../ui/movement/motion';
import { whenFree } from '../../ui/panels/when-free';
import { transitionNote31 } from '../../ui/movement/TransitionOptions';
import './transition-gallery.css';

/*
 * The slide changes as a gallery (alpha.31, the owner's 23 Dec "not much has been used": the Big moments were words at
 * the foot of a list). Each tile shows its change stopped where it is told best, and plays it as the mouse or the
 * keyboard comes to it: one at a time, and nothing runs otherwise. What moves is worked out by the very functions the
 * screens draw with; only the shaders' (and the whirlwind's) are drawn here with a plain pen. "Water, glass and light"
 * alone asks for the graphics chip, one small canvas for all its tiles, given back as they rest. The two slides are
 * pictures of its own: nothing here knows the show, or reaches a screen.
 */

/** alpha.28's changes have no group of their own in the registry: each in the one it belongs to. */
const EARLIER: Record<string, readonly TransitionKind[]> = {
  Fade: ['dissolve', 'fade-black', 'focus-pull'],
  Move: [
    'slide',
    'push',
    'zoom',
    'zoom-dissolve',
    'push-in',
    'pull-out',
    'crane-up',
    'parallax-truck',
    'whip-pan',
    'crash-zoom',
    'impact-cut',
  ],
  Reveal: ['wipe', 'iris', 'doors', 'speed-line-wipe'],
  Light: ['light-sweep'],
  Depth: ['orbit', 'dolly-zoom'],
  'Text-led': ['lines', 'words', 'line-cascade', 'word-rise', 'refrain-hold'],
};
/** The registry's names for two of its groups, as a volunteer would say them. */
const PLAINLY: Record<string, string> = { 'Text-led': 'Words', WebGL: 'Special' };
/** The gallery's groups, the two that change the whole slide first (.tg31-big). */
export const TRANSITION_GROUPS31: readonly { name: string; kinds: readonly TransitionKind[] }[] = [
  { name: HALL_MOVES_NAME, kinds: HALL_MOVES.map((item) => item.kind) },
  { name: 'Big moments', kinds: BIG_MOMENTS_30.map((item) => item.kind) },
  ...['Fade', 'Move', 'Reveal', 'Light', 'Depth', 'Text-led', 'WebGL'].map((family) => ({
    name: PLAINLY[family] ?? family,
    kinds: [
      ...(EARLIER[family] ?? []),
      ...PHASE2_TRANSITIONS.filter((item) => item.family === family).map((item) => item.kind),
    ],
  })),
];

/** How long a newer change takes as it is chosen; an earlier one takes the seconds set for the slide. */
const ownLength = (kind: string): number | undefined =>
  PHASE2_TRANSITIONS.find((item) => item.kind === kind)?.durationMs;
/** How long its sample takes: a slow zoom is still going long after. */
const lengthOf = (kind: TransitionKind): number => ownLength(kind) ?? (kind === 'zoom' ? 2600 : 800);

/* ---- The two slides of a sample ---- */

/** A sample's picture: about twice as large as a tile, sharp on a sharp screen. */
const W = 352;
const H = 198;
type Lines = readonly [string, string];
const WORDS: readonly [Lines, Lines] = [
  ['One', 'this slide'],
  ['Two', 'next slide'],
];
/** Refrain hold is told by a line that both slides have. */
const REFRAIN: readonly [Lines, Lines] = [
  ['A verse', 'the refrain'],
  ['the refrain', 'a new verse'],
];
const GOLD = '#f0cd6e';

interface Slide {
  /** Its picture, its words, and both. */
  ground: HTMLCanvasElement;
  ink: HTMLCanvasElement;
  whole: HTMLCanvasElement;
}
type Pen = CanvasRenderingContext2D;

function penOf(width = W, height = H): Pen {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d', { willReadFrequently: width < W });
  if (!pen) throw new Error('No picture can be drawn here.');
  return pen;
}

/** The same scatter each time: no sample ever looks different from the last. */
function chances(count: number): Float32Array<ArrayBuffer> {
  let seed = 734713;
  return Float32Array.from({ length: count }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
}

/** Night with its moon, or dawn with its sun, over the same hills. */
function slideOf(dawn: boolean, font: string): Slide {
  const ground = penOf();
  const sky = ground.createLinearGradient(0, 0, 0, H);
  (dawn ? ['#a8630a', '#f2a62a', '#ffe08e'] : ['#060b22', '#122a63', '#34599f']).forEach((colour, i) => {
    sky.addColorStop(i * 0.45, colour);
  });
  ground.fillStyle = sky;
  ground.fillRect(0, 0, W, H);
  if (!dawn) {
    ground.fillStyle = '#ffffffb0';
    const at = chances(60);
    for (let i = 0; i < 30; i++)
      ground.fillRect(
        (at[i * 2] ?? 0) * W,
        (at[i * 2 + 1] ?? 0) * H * 0.55,
        i % 5 ? 1.2 : 2,
        i % 5 ? 1.2 : 2,
      );
  }
  const [x, y, r] = dawn ? [W * 0.5, H * 0.8, H * 0.24] : [W * 0.82, H * 0.24, H * 0.11];
  const glow = ground.createRadialGradient(x, y, r * 0.8, x, y, r * 3.4);
  glow.addColorStop(0, dawn ? '#fff2c4d0' : '#cfe0ff70');
  glow.addColorStop(1, dawn ? '#ffd27a00' : '#cfe0ff00');
  ground.fillStyle = glow;
  ground.fillRect(0, 0, W, H);
  ground.fillStyle = dawn ? '#fff4cf' : '#f3f0df';
  ground.beginPath();
  ground.arc(x, y, r, 0, Math.PI * 2);
  ground.fill();
  for (const [colour, left, top, right] of dawn
    ? ([
        ['#a4500f', 0.8, 0.7, 0.86],
        ['#4d2106', 0.93, 0.76, 0.8],
      ] as const)
    : ([
        ['#1a3569', 0.8, 0.7, 0.86],
        ['#080f28', 0.93, 0.76, 0.8],
      ] as const)) {
    ground.fillStyle = colour;
    ground.beginPath();
    ground.moveTo(0, H);
    ground.lineTo(0, H * left);
    ground.bezierCurveTo(W * 0.3, H * top, W * 0.55, H * (top + 0.32), W, H * right);
    ground.lineTo(W, H);
    ground.fill();
  }
  const ink = penOf();
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillStyle = '#ffffff';
  WORDS[dawn ? 1 : 0].forEach((line, i) => {
    ink.font = `${i ? '600' : '800'} ${String(H * (i ? 0.11 : 0.34))}px ${font}`;
    ink.fillText(line, W / 2, H * (i ? 0.67 : 0.38));
  });
  ink.fillStyle = GOLD;
  ink.fillRect(W * 0.41, H * 0.565, W * 0.18, H * 0.014);
  const whole = penOf();
  whole.drawImage(ground.canvas, 0, 0);
  whole.drawImage(ink.canvas, 0, 0);
  return { ground: ground.canvas, ink: ink.canvas, whole: whole.canvas };
}
let made: { font: string; slides: readonly [Slide, Slide]; css: readonly [string, string] } | null = null;
/** Drawn once a window, in its own letters. */
function slides(): NonNullable<typeof made> {
  const font = getComputedStyle(document.body).fontFamily;
  if (made?.font !== font) {
    const both = [slideOf(false, font), slideOf(true, font)] as const;
    const url = (slide: Slide) => `url(${slide.ground.toDataURL('image/webp', 0.9)})`;
    made = { font, slides: both, css: [url(both[0]), url(both[1])] };
  }
  return made;
}

/* ---- Changes the screens draw with the graphics chip, or on a picture of the whole slide ---- */

type Draw = (progress: number) => void;
type Make = (pen: Pen, a: Slide, b: Slide) => Draw;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => EASE.smooth(clamp(x));

/** One of the app's own Big moments, on this small picture. */
const own =
  (kind: string, make: (canvas: HTMLCanvasElement) => OutputEffectBackend): Make =>
  (pen, a, b) => {
    const backend = make(pen.canvas);
    return (progress) =>
      void backend.draw(kind, {
        progress,
        size: { width: W, height: H },
        outgoing: a.whole,
        incoming: b.whole,
        shape: a.ink,
        outgoingBackground: a.ground,
        incomingBackground: b.ground,
      });
  };

/** The one graphics canvas of "Water, glass and light", while any of its tiles is drawn: null where there can be none. */
let scene: HallMoveScene | null | undefined;
let rests = 0;
function hallScene(): HallMoveScene | null {
  window.clearTimeout(rests);
  if (scene === undefined)
    try {
      scene = effectsChip() ? createHallMoveScene(document, W, H, doorLeaf) : null;
    } catch {
      scene = null;
    }
  if (scene)
    rests = window.setTimeout(() => {
      scene?.dispose();
      scene = undefined;
    }, 600);
  return scene;
}
/** The hall's own drawing of it; a Fade, as the hall's too, on a computer that cannot draw it. */
const hallMove =
  (kind: HallMove): Make =>
  (pen, a, b) =>
  (p) => {
    const drawn = hallScene()?.draw(kind, hallClock(p, lengthOf(kind)), a.whole, b.whole, W, H);
    pen.drawImage(drawn ?? a.whole, 0, 0);
    if (drawn) return;
    pen.globalAlpha = smooth(p);
    pen.drawImage(b.whole, 0, 0);
    pen.globalAlpha = 1;
  };

/** Both slides cut to a circle about the middle, turned and grown, the next one as strong as `next`. */
function disc(pen: Pen, a: Slide, b: Slide, next: number, radius: number, turn: number, grow = 1): void {
  pen.save();
  pen.beginPath();
  pen.arc(W / 2, H / 2, radius, 0, Math.PI * 2);
  pen.clip();
  pen.translate(W / 2, H / 2);
  pen.rotate(turn);
  pen.scale(grow, grow);
  if (next < 1) pen.drawImage(a.whole, -W / 2, -H / 2);
  pen.globalAlpha = next;
  if (next > 0) pen.drawImage(b.whole, -W / 2, -H / 2);
  pen.restore();
}

/** The whirlwind's own pieces and flight (render/transition/big-moments/whirlwind.ts), each piece laid down flat, the far ones first. */
const whirlwind: Make = (pen, a, b) => {
  const pieces = whirlwindPieces31(W / H);
  const { vertices } = pieces;
  const face = (slide: Slide) => pen.createPattern(slide.whole, 'no-repeat') ?? '';
  const faces = [face(a), face(b)] as const;
  // Each side of a piece is twelve corners of nine numbers: its middle, then the side's two ends.
  const outline = Array.from({ length: WHIRLWIND_PIECES31 }, () => new Path2D());
  for (let at = 0; at < vertices.length; at += 12 * 9) {
    const x = (i: number) => W / 2 + (vertices[at + i] ?? 0) * H;
    const y = (i: number) => H / 2 - (vertices[at + i + 1] ?? 0) * H;
    const path = outline[vertices[at + 7] ?? 0];
    path?.moveTo(x(0), y(0));
    path?.lineTo(x(9), y(9));
    path?.lineTo(x(18), y(18));
    path?.closePath();
  }
  const poses = Array.from({ length: WHIRLWIND_PIECES31 }, () => new Float32Array(WHIRLWIND_POSE31));
  const order = poses.map((_, i) => i);
  const chance = chances(WHIRLWIND_SPARKS31 * 4);
  const sparks = new Float32Array(WHIRLWIND_SPARKS31 * WHIRLWIND_SPARK31);
  const light = new Float32Array(7);
  const near = (z: number) => (1.7 / Math.max(0.3, 1.7 - z)) * H;
  return (p) => {
    whirlwindLight31(p, light);
    whirlwindSparks31(chance, p, sparks);
    poses.forEach((pose, i) => whirlwindPose31(pieces, i, p, pose));
    order.sort((i, j) => (poses[i]?.[2] ?? 0) - (poses[j]?.[2] ?? 0));
    pen.drawImage(a.ground, 0, 0);
    pen.globalAlpha = light[1] ?? 0;
    pen.drawImage(b.ground, 0, 0);
    pen.globalAlpha = 0.62 * (light[5] ?? 0);
    pen.fillStyle = '#0a0602';
    pen.fillRect(0, 0, W, H);
    pen.globalAlpha = 1;
    for (const i of order) {
      const [ox = 0, oy = 0, oz = 0, away = 0, qx = 0, qy = 0, qz = 0, qw = 1, next = 0, hot = 0] =
        poses[i] ?? [];
      const [hx = 0, hy = 0] = poses[i]?.subarray(12) ?? [];
      const s = near(oz) / H;
      // The piece's own two edges, turned; its back shows the other slide.
      const ax = (1 - 2 * (qy * qy + qz * qz)) * s;
      const ay = 2 * (qx * qy + qz * qw) * s;
      const bx = 2 * (qx * qy - qz * qw) * s;
      const by = (1 - 2 * (qx * qx + qz * qz)) * s;
      const back = ax * by - ay * bx < 0;
      const midX = W / 2 + hx * H;
      const midY = H / 2 - hy * H;
      pen.setTransform(
        ax,
        -ay,
        -bx,
        by,
        W / 2 + (hx + ox) * s * H - ax * midX + bx * midY,
        H / 2 - (hy + oy) * s * H + ay * midX - by * midY,
      );
      const path = outline[i];
      if (!path) continue;
      pen.fillStyle = faces[back || next ? 1 : 0];
      pen.fill(path);
      const dark = away * (1 - Math.abs(1 - 2 * (qx * qx + qy * qy))) * 0.6;
      if (dark > 0.03) {
        pen.fillStyle = `rgb(20 10 2 / ${String(dark)})`;
        pen.fill(path);
      }
      if (hot > 0.05 && p < 0.6) {
        pen.fillStyle = `rgb(255 214 120 / ${String(hot * 0.4)})`;
        pen.fill(path);
      }
    }
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalCompositeOperation = 'lighter';
    pen.fillStyle = GOLD;
    for (let i = 0; i < sparks.length; i += WHIRLWIND_SPARK31 * 3) {
      const [, , , , x = 0, y = 0, z = 0, bright = 0] = sparks.subarray(i, i + WHIRLWIND_SPARK31);
      if (bright < 0.05) continue;
      pen.globalAlpha = Math.min(1, bright);
      const s = near(z);
      pen.fillRect(W / 2 + x * s, H / 2 - y * s, 1.6, 1.6);
    }
    pen.globalCompositeOperation = 'source-over';
    pen.globalAlpha = whirlwindSharp31(p);
    pen.drawImage(p < 0.5 ? a.whole : b.whole, 0, 0);
    pen.globalAlpha = 1;
  };
};

/** The worlds of Through the universes, in a few colours: space over the Earth, a land rolled up, mountains, the deep. */
function worldsOf(): Record<string, HTMLCanvasElement> {
  const at = chances(240);
  const night = (pen: Pen, colours: readonly string[]) => {
    const sky = pen.createLinearGradient(0, 0, W, H);
    colours.forEach((colour, i) => {
      sky.addColorStop(i / (colours.length - 1), colour);
    });
    pen.fillStyle = sky;
    pen.fillRect(0, 0, W, H);
    pen.fillStyle = '#e8f0ffc0';
    for (let i = 0; i < 120; i++)
      pen.fillRect((at[i * 2] ?? 0) * W, (at[i * 2 + 1] ?? 0) * H, i % 7 ? 1 : 2, i % 7 ? 1 : 2);
  };
  const glow = (pen: Pen, x: number, y: number, r: number, colours: readonly string[]) => {
    const light = pen.createRadialGradient(x, y, 0, x, y, r);
    colours.forEach((colour, i) => {
      light.addColorStop(i / (colours.length - 1), colour);
    });
    pen.fillStyle = light;
    pen.fillRect(0, 0, W, H);
  };
  const [earth, land, folded, drop] = [penOf(), penOf(), penOf(), penOf()];
  night(earth, ['#03060f', '#0b1838', '#050a18']);
  glow(earth, W * 0.76, H * 1.15, H * 0.82, ['#4da3ff', '#4da3ff', '#4da3ff', '#2a6fd000']);
  glow(earth, W * 0.76, H * 1.15, H * 0.62, ['#e9f1fb', '#3f7fc4', '#1d4f94', '#123a76', '#123a7600']);
  // The land, furrow within furrow round the sun at the far end.
  land.fillStyle = '#0d1c38';
  land.fillRect(0, 0, W, H);
  const soils = ['#d6a050', '#a8702f', '#7a5226', '#4a3a22', '#22314f', '#14264a'];
  for (let ring = 34; ring > 0; ring--) {
    const r = (ring / 34) ** 1.7 * W * 0.62;
    land.fillStyle = soils[Math.floor((ring / 35) * 4 + (at[ring] ?? 0) * 2)] ?? '';
    land.beginPath();
    for (let i = 0; i < 40; i++) {
      const turn = (i / 40) * Math.PI * 2;
      const rough = r * (1 + 0.1 * Math.sin(turn * 3 + ring * 0.4) + 0.06 * Math.sin(turn * 8 - ring));
      land.lineTo(W * 0.48 + rough * Math.cos(turn), H * 0.48 + rough * Math.sin(turn));
    }
    land.fill();
  }
  glow(land, W * 0.48, H * 0.48, H * 0.3, ['#ffe7b0', '#e0b26aa0', '#e0b26a00']);
  night(folded, ['#0c2350', '#2a5fae', '#0c2350']);
  for (const [colour, high] of [
    ['#7d5a3e', 0.34],
    ['#3a2a22', 0.2],
  ] as const) {
    folded.fillStyle = colour;
    folded.beginPath();
    for (const side of [0, 1]) {
      folded.moveTo(0, side * H);
      for (let i = 0; i <= 14; i++) {
        const up = H * high * (0.55 + 0.75 * (at[i + 40] ?? 0)) * (i % 2 ? 1 : 0.62);
        folded.lineTo((i / 14) * W, side ? H - up : up);
      }
      folded.lineTo(W, side * H);
    }
    folded.fill();
  }
  night(drop, ['#071233', '#02040c', '#0a1a44']);
  glow(drop, W / 2, H / 2, H * 0.7, ['#d9953f70', '#3f6fc450', '#2a4f9a00']);
  for (let i = 0; i < 1400; i++) {
    const out = (i / 1400) ** 0.8;
    const turn = out * 5.5 + (i % 2) * Math.PI + ((at[i % 240] ?? 0) - 0.5) * 0.9;
    const r = (0.04 + out * 0.72 + ((at[(i * 7) % 240] ?? 0) - 0.5) * 0.07) * H;
    drop.fillStyle = out < 0.35 ? '#ffd58a90' : i % 5 ? '#6fa4ff70' : '#ffffffb0';
    drop.fillRect(W / 2 + r * 1.25 * Math.cos(turn), H / 2 + r * 0.8 * Math.sin(turn), 2, 2);
  }
  glow(drop, W / 2, H / 2, H * 0.13, ['#fff3d2', '#f0b45cb0', '#f0b45c00']);
  return { earth: earth.canvas, land: land.canvas, folded: folded.canvas, drop: drop.canvas };
}

/** Through the universes, where all of it is at each moment as the screens have it (render/transition/big-moments/through-universes-way.ts). */
const universes: Make = (pen, a, b) => {
  const worlds = worldsOf();
  const put = (picture: CanvasImageSource, x: number, y: number, size: number, lean: number) => {
    pen.setTransform(size, 0, 0, size, W / 2 + x * H, H / 2 - y * H);
    pen.rotate(lean);
    pen.drawImage(picture, -W / 2, -H / 2, W, H);
    pen.resetTransform();
  };
  /** A world as it is flung: half as large again as the picture, so that no edge of it shows. */
  const world = ({ world: name, roll, go, sheet }: Place, [x, y]: readonly number[]) => {
    const flung = (by = 0) => Math.max(-0.24, Math.min(0.24, by * -0.4));
    const picture = worlds[name];
    if (picture) put(picture, flung(x), flung(y), 1.5 + 0.02 * go, -roll * 0.5);
    if (sheet && sheet.show > 0) put(a.whole, sheet.x, sheet.y, 1 / (1 + sheet.away), sheet.lean * 0.3);
  };
  return (p) => {
    const { view, slide, sharp, size, at, lean } = throughUniverses(p, lengthOf('universes'), W / H);
    pen.globalAlpha = 1;
    if (view) {
      world(view.from, view.through?.before ?? []);
      const { to, through } = view;
      if (to && through && through.open > 0) {
        pen.save();
        pen.beginPath();
        for (let i = 0; i < 48; i++) {
          const turn = (i / 48) * Math.PI * 2;
          const r = H * through.open * (1 + 0.12 * Math.sin(turn * 3) + 0.06 * Math.sin(turn * 7));
          pen.lineTo(W / 2 + r * Math.cos(turn), H / 2 + r * Math.sin(turn));
        }
        pen.closePath();
        pen.strokeStyle = '#eaf3ff';
        pen.lineWidth = 3;
        pen.stroke();
        pen.clip();
        world(to, through.after);
        pen.restore();
      }
    }
    pen.globalAlpha = sharp;
    if (sharp > 0) put(slide === 'old' ? a.whole : b.whole, at[0], at[1], size, lean);
    pen.globalAlpha = 1;
  };
};

const DRAWN: Partial<Record<TransitionKind, Make>> = {
  ...Object.fromEntries([...HALL_MOVES, ...HALL_DEPTHS].map((item) => [item.kind, hallMove(item.kind)])),
  'gold-dust': own('gold-dust', createGoldDustBackend30),
  'photo-tunnel': own('photo-tunnel', createPhotoTunnelBackend30),
  'letter-portal': own('letter-portal', createLetterPortalBackend30),
  'line-drawing': own('line-drawing', createLineDrawingBackend30),
  whirlwind,
  universes,
  'gl-ripple': (pen, a, b) => (p) => {
    const front = p * 1.25 * H;
    pen.drawImage(a.whole, 0, 0);
    for (let r = front + 0.24 * H; r > 0; r -= H * 0.02) {
      const crest =
        Math.sin((r / H) * 48 - p * 30) * Math.max(0, 1 - Math.abs(r - front) / (0.24 * H)) * (1 - p);
      disc(pen, a, b, r < front ? 1 : 0, r, 0, 1 - (crest * 0.05 * H) / Math.max(r, H * 0.1));
      pen.strokeStyle = `rgb(255 255 255 / ${String(Math.max(0, crest) * 0.3)})`;
      pen.stroke();
      if (r < front - 0.24 * H) break;
    }
  },
  'gl-noise': (pen, a, b) => {
    const small = penOf(88, 50);
    const veil = penOf();
    // Two sizes of cloud, from a few chances drawn large.
    const chance = chances(12 * 8 + 44 * 25);
    [
      [12, 8, 1],
      [44, 25, 0.3],
    ].forEach(([w = 1, h = 1, strength], i) => {
      const grain = penOf(w, h);
      const pixels = grain.createImageData(w, h);
      for (let at = 0; at < w * h; at++)
        pixels.data.set([(chance[at + i * 96] ?? 0) * 255, 0, 0, 255], at * 4);
      grain.putImageData(pixels, 0, 0);
      small.globalAlpha = strength ?? 1;
      small.drawImage(grain.canvas, 0, 0, 88, 50);
    });
    small.globalAlpha = 1;
    const cloud = small.getImageData(0, 0, 88, 50).data.filter((_, i) => i % 4 === 0);
    const cut = small.createImageData(88, 50);
    const lay = (colour: readonly number[], strength: (away: number) => number, p: number) => {
      cloud.forEach((n, i) => {
        cut.data.set([...colour, 255 * clamp(strength(n / 255 - (p * 1.3 - 0.15)))], i * 4);
      });
      small.putImageData(cut, 0, 0);
    };
    return (p) => {
      lay([0, 0, 0], (away) => 0.5 - away * 10, p);
      veil.globalCompositeOperation = 'copy';
      veil.drawImage(b.whole, 0, 0);
      veil.globalCompositeOperation = 'destination-in';
      veil.drawImage(small.canvas, 0, 0, W, H);
      pen.drawImage(a.whole, 0, 0);
      pen.drawImage(veil.canvas, 0, 0);
      if (p <= 0 || p >= 1) return;
      lay([240, 205, 110], (away) => 0.9 - Math.abs(away) * 16, p);
      pen.drawImage(small.canvas, 0, 0, W, H);
    };
  },
  'gl-curtain': (pen, a, b) => (p) => {
    pen.drawImage(b.whole, 0, 0);
    const wide = W / 12;
    for (let i = 0; i < 12; i++) {
      const q = clamp((p - (((i * 7) % 12) / 12) * 0.4) / 0.6) ** 2;
      const top = q * 1.05 * H;
      pen.drawImage(a.whole, i * wide, 0, wide, H, i * wide, top, wide, H);
      pen.fillStyle = `rgb(0 0 0 / ${String(q * 0.35)})`;
      pen.fillRect(i * wide, top, wide, H);
    }
  },
  'gl-page': (pen, a, b) => (p) => {
    // The fold leans across the slide; left of it the page still lies, and its turned edge is its own mirror picture.
    const fold = 1.35 - p * 1.75;
    const lean = (from: number, to: number) => {
      pen.beginPath();
      pen.moveTo((fold + from - 0.35) * W, 0);
      pen.lineTo((fold + to - 0.35) * W, 0);
      pen.lineTo((fold + to) * W, H);
      pen.lineTo((fold + from) * W, H);
      pen.closePath();
    };
    pen.drawImage(b.whole, 0, 0);
    lean(0, 0.1);
    pen.fillStyle = '#00000059';
    pen.fill();
    pen.save();
    lean(-3, 0);
    pen.clip();
    pen.drawImage(a.whole, 0, 0);
    lean(-0.14, 0);
    pen.clip();
    const k = 2 / 1.1225;
    // Mirrored in the fold: (u, v) goes back by twice its way past it, along (1, 0.35), v counted from the foot.
    pen.transform(
      1 - k,
      (0.35 * k * H) / W,
      (0.35 * k * W) / H,
      1 - 0.1225 * k,
      k * (fold - 0.35) * W,
      -0.35 * k * (fold - 0.35) * H,
    );
    pen.drawImage(a.whole, 0, 0);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = '#ede5d699';
    pen.fillRect(0, 0, W, H);
    pen.restore();
  },
  'gl-particles': (pen, a, b) => {
    const chance = chances(48 * 27 * 2);
    const cell = W / 48;
    const tall = H / 27;
    return (p) => {
      const k = smooth(p < 0.5 ? p * 2 : 2 - p * 2);
      pen.fillStyle = '#0d0904';
      pen.fillRect(0, 0, W, H);
      for (let i = 0; i < 48 * 27; i++) {
        const x = (i % 48) * cell;
        const y = Math.floor(i / 48) * tall;
        const size = 1 - 0.42 * k;
        pen.drawImage(
          (p < 0.5 ? a : b).whole,
          x,
          y,
          cell,
          tall,
          x + ((chance[i * 2] ?? 0) - 0.5) * k * 0.4 * W,
          y + ((chance[i * 2 + 1] ?? 0) - 0.5) * k * 0.4 * H,
          cell * size,
          tall * size,
        );
      }
    };
  },
  'gl-swirl': (pen, a, b) => (p) => {
    const next = smooth((p - 0.35) / 0.3);
    disc(pen, a, b, next, W, 0);
    for (let r = 0.74; r > 0; r -= 0.015)
      disc(pen, a, b, next, r * H, Math.sin(p * Math.PI) * 5 * (1 - smooth(r / 0.75)));
  },
  'gl-pixel': (pen, a, b) => {
    const small = penOf();
    return (p) => {
      const rows = Math.max(9, Math.round(H * (1 - Math.sin(p * Math.PI)) ** 2));
      const cols = Math.round((rows * W) / H);
      small.globalAlpha = 1;
      small.drawImage(a.whole, 0, 0, cols, rows);
      small.globalAlpha = smooth((p - 0.4) / 0.2);
      small.drawImage(b.whole, 0, 0, cols, rows);
      pen.imageSmoothingEnabled = false;
      pen.drawImage(small.canvas, 0, 0, cols, rows, 0, 0, W, H);
      pen.imageSmoothingEnabled = true;
    };
  },
};

/* ---- Changes the screens draw with the page's own layers ---- */

/** Line by line and Word by word come as their newer cousins do: at this size nobody can tell them apart. */
const COUSINS: Partial<Record<TransitionKind, TransitionKind>> = {
  lines: 'line-cascade',
  words: 'word-rise',
};

/** A reworked change's shapes (render/transition/rework/transition-rework-surface.ts). */
function paintShapes(svg: SVGElement, commands: readonly ReworkCommand[]): void {
  commands.forEach((command, i) => {
    const a = command.attributes;
    const n = (name: string) => Number(a[name] ?? 0);
    const shape =
      svg.children[i] ??
      svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', command.primitive));
    const set = (name: string, value: string | number) => {
      shape.setAttribute(name, String(value));
    };
    for (const name of ['x', 'y', 'width', 'height', 'cx', 'cy', 'rx', 'ry', 'd'])
      if (a[name] !== undefined) set(name, String(a[name]));
    if (typeof a['points'] === 'object') set('points', a['points'].map((at) => at.join()).join(' '));
    const line = a['fill'] === 'none';
    set('fill', line ? 'none' : 'currentColor');
    set('stroke', line ? 'currentColor' : 'none');
    set('stroke-width', n('strokeWidth'));
    set('opacity', command.opacity);
    if (a['rotate'] !== undefined)
      set(
        'transform',
        `rotate(${String(n('rotate'))} ${String(n('cx') || n('x'))} ${String(n('cy') || n('y'))})`,
      );
  });
}

interface Look {
  opacity: number;
  transform: string;
  clip?: string;
}
const put = (part: HTMLElement | null, look: Look) => {
  if (!part) return;
  part.style.opacity = String(look.opacity);
  part.style.transform = look.transform;
  part.style.clipPath = look.clip ?? '';
};

/** What paints a sample at a moment of its change, as the screens would in this many points. */
function layersOf(root: HTMLElement, asked: TransitionKind): Draw {
  const kind = COUSINS[asked] ?? asked;
  const part = (name: string) => root.querySelector<HTMLDivElement>(`[data-part="${name}"]`);
  const size = { width: root.clientWidth, height: root.clientHeight };
  const [next, before, black, svg] = [part('in'), part('out'), part('black'), root.querySelector('svg')];
  const words = { in: part('words-in'), out: part('words-out') };
  const lines = { in: part('rule-in'), out: part('rule-out') };
  if (isAddedTransition(kind)) {
    const layers = {
      in: next,
      // The slide before lies whole under the next one: the same picture as the two adding up. A sheet moves both.
      out: catalogueFrame(kind, 0.5, size).sheet ? before : null,
      wordsIn: words.in,
      wordsOut: words.out,
      ornamentsIn: lines.in,
      ornamentsOut: lines.out,
      effects: part('effects'),
    };
    return (p) => {
      paintCatalogueLayers(layers, kind, p, size, lengthOf(kind));
      // Dots open by the window's size on a screen: by this picture's here.
      for (const layer of [words.in, lines.in])
        if (layer?.style.mask.includes('vmax'))
          layer.style.mask = layer.style.mask.replace(
            /([\d.]+)vmax/gu,
            (_, share: string) => `${String((Number(share) * size.width) / 100)}px`,
          );
      if (svg) paintShapes(svg, catalogueFrame(kind, p, size, lengthOf(kind)).rework?.commands ?? []);
    };
  }
  return (p) => {
    const slow = kind === 'zoom';
    const frame = transitionFrame(slow ? 'dissolve' : kind, slow ? p * 3 : p, 'bold');
    if (slow) frame.in.transform = `scale(${String(1 + 0.16 * p)})`;
    const move = wordsMove(kind, 'bold');
    const moved = move ? wordsFrame(move, p, size) : frame;
    put(next, frame.in);
    put(before, frame.add ? { opacity: 1, transform: '' } : frame.out);
    put(black, { opacity: frame.black, transform: '' });
    for (const layer of [words, lines]) {
      put(layer.in, moved.in);
      put(layer.out, moved.out);
    }
  };
}

function Words({ lines }: { lines: readonly string[] }) {
  return lines.map((line) => (
    <p key={line} data-reveal-line="">
      {line.split(' ').map((word) => (
        <span key={word} data-reveal-word="" data-rework-word="">
          {Array.from(word).map((letter, i) => (
            <span key={i} data-reveal-grapheme="">
              {letter}
            </span>
          ))}
        </span>
      ))}
    </p>
  ));
}

/** Where a change is told best with nothing moving, where that is not two fifths of the way. */
const STILL: Partial<Record<TransitionKind, number>> = {
  liquid: 0.3,
  'fluted-glass': 0.28,
  'ink-in-water': 0.24,
  lens: 0.3,
  'silk-curtain': 0.28,
  dawn: 0.26,
  'mandir-doors': 0.2,
  'photo-tunnel': 0.3,
  'letter-portal': 0.34,
  'line-drawing': 0.3,
  whirlwind: 0.35,
  universes: 0.15,
  dissolve: 0.5,
  'fade-black': 0.32,
  'light-first': 0.3,
  slide: 0.48,
  push: 0.45,
  zoom: 0.12,
  'crane-up': 0.3,
  'parallax-truck': 0.3,
  'whip-pan': 0.32,
  'crash-zoom': 0.24,
  'impact-cut': 0.06,
  'cover-below': 0.12,
  stack: 0.1,
  'swing-in': 0.12,
  wipe: 0.48,
  'circle-corner': 0.18,
  'slide-up': 0.28,
  'diagonal-wipe': 0.3,
  'clock-wipe': 0.36,
  'dots-open': 0.46,
  diamond: 0.24,
  'corner-wipe': 0.3,
  'curved-reveal': 0.28,
  'light-sweep': 0.5,
  'lamp-bloom': 0.32,
  'soft-flare': 0.3,
  orbit: 0.3,
  'barn-doors-v': 0.2,
  fold: 0.2,
  'card-flip': 0.26,
  lines: 0.32,
  'line-cascade': 0.32,
  words: 0.34,
  'word-rise': 0.34,
  'refrain-hold': 0.3,
  'lines-settle': 0.32,
  'letters-rise': 0.12,
  typewriter: 0.3,
  'verse-by-verse': 0.3,
  'gl-ripple': 0.34,
  'gl-page': 0.42,
  'gl-particles': 0.14,
  'gl-swirl': 0.14,
  'gl-pixel': 0.22,
};

/** The picture of one change: still, or playing it again and again (once while anything is live). */
const Sample = memo(function Sample({
  kind,
  playing,
  watching,
}: {
  kind: TransitionKind;
  playing: boolean;
  watching: Watching31;
}) {
  const box = useRef<HTMLDivElement>(null);
  const draw = useRef<Draw | null>(null);
  // Only what is in sight is drawn at all: seventy pictures would hold up a slow computer as the gallery opens.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = box.current;
    if (!node || seen) return;
    let cancel: (() => void) | undefined;
    const leave = watching(node, (inSight) => {
      cancel?.();
      cancel = inSight ? whenFree(() => flushSync(() => setSeen(true))) : undefined;
    });
    return () => {
      cancel?.();
      leave();
    };
  }, [seen, watching]);
  useEffect(() => {
    const node = box.current;
    if (!node || !seen) return;
    const still = STILL[kind] ?? 0.4;
    if (!draw.current) {
      const pen = node.querySelector('canvas')?.getContext('2d');
      const { slides: both } = slides();
      draw.current = pen ? (DRAWN[kind]?.(pen, ...both) ?? null) : layersOf(node, kind);
    }
    const paint = draw.current;
    paint?.(still);
    if (!playing || !paint) return;
    const length = lengthOf(kind);
    let start = 0;
    let frame = requestAnimationFrame(function step(now) {
      start ||= now;
      // The slide before for a moment, the change at its own pace, and the next slide for a while.
      const at = now - start - 220;
      paint(clamp(at / length));
      if (at > length + 800) {
        start = now;
        // Beside a live show it moves once and rests.
        const state = getCurrentEngineState();
        if (!state || somethingLive(state.layers)) {
          paint(still);
          return;
        }
      }
      frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [kind, playing, seen]);
  const middle = seen && !DRAWN[kind] ? catalogueFrame(kind, 0.5, { width: W, height: H }) : null;
  const both = seen ? slides() : null;
  const share = (part: number, whole: number) => `${String((part / whole) * 100)}%`;
  const lines = kind === 'refrain-hold' ? REFRAIN : WORDS;
  return (
    <div ref={box} className="tg-sample" data-sample={kind} aria-hidden="true">
      {seen && !middle && <canvas width={W} height={H} />}
      {middle && (
        <>
          <i data-part="out" style={{ backgroundImage: both?.css[0] }} />
          <i data-part="in" style={{ backgroundImage: both?.css[1] }} />
          <div data-part="effects">
            {middle.outgoingCopies?.map((_, i) => (
              <div key={i} data-transition-door={i}>
                <Words lines={lines[0]} />
                <hr />
              </div>
            ))}
            {(['out', 'in'] as const).map((side) => (
              <div key={side} data-part={`rule-${side}`}>
                <hr />
              </div>
            ))}
            {middle.rework && <svg viewBox="0 0 1280 720" preserveAspectRatio="none" />}
            {(['out', 'in'] as const).map((side, i) => (
              <div key={side} data-part={`words-${side}`}>
                <Words lines={lines[i] ?? []} />
              </div>
            ))}
            {middle.lines.map((line) => (
              <i
                key={line.id}
                data-transition-line={line.id}
                style={{ top: share(line.y, H), width: share(line.width, W), height: line.height / 2 }}
              />
            ))}
            {middle.sweep && <i data-transition-sweep="" />}
            {middle.light && <i data-transition-light="" />}
            <i data-transition-flash="" />
          </div>
          <i data-part="black" />
        </>
      )}
    </div>
  );
});

/* ---- The gallery ---- */

/** The tile an arrow (or a letter) goes to, from the one that has the keyboard. */
function tileFor(e: KeyboardEvent, tiles: readonly HTMLElement[], typed: string): HTMLElement | undefined {
  const at = tiles.findIndex((tile) => tile === document.activeElement);
  if (typed)
    return [...tiles.slice(at + (typed.length > 1 ? 0 : 1)), ...tiles].find((tile) =>
      (tile.getAttribute('aria-label') ?? '').toLowerCase().startsWith(typed),
    );
  if (e.key === 'Home') return tiles[0];
  if (e.key === 'End') return tiles.at(-1);
  if (e.key === 'ArrowRight') return tiles[at + 1];
  if (e.key === 'ArrowLeft') return tiles[at - 1];
  const down = e.key === 'ArrowDown';
  if (!down && e.key !== 'ArrowUp') return undefined;
  // The next row up or down, and the tile in it that is straight above or below.
  const from = tiles[at]?.getBoundingClientRect();
  if (!from) return tiles[0];
  const others = (down ? tiles.slice(at + 1) : tiles.slice(0, Math.max(0, at)).reverse()).map((tile) => ({
    tile,
    box: tile.getBoundingClientRect(),
  }));
  const row = others.find(({ box }) => (down ? box.top >= from.bottom : box.bottom <= from.top))?.box.top;
  const aside = (box: DOMRect) => Math.abs(box.left + box.width / 2 - from.left - from.width / 2);
  return others.filter(({ box }) => box.top === row).sort((a, b) => aside(a.box) - aside(b.box))[0]?.tile;
}

export function TransitionGallery31({
  label,
  value,
  plain,
  whom,
  foot,
  onChoose,
  onClose,
}: {
  /** What the change is for: the list's own name. */
  label: string;
  /** Whose change it is, in a line of its own words; left out, the control it came from says it. */
  whom?: string;
  /** Under the list: whose it is to be instead. */
  foot?: ReactNode;
  value: string;
  /** The choices that are no movement: the presentation's own, a cut. */
  plain: readonly (readonly [value: string, name: string])[];
  onChoose: (value: string) => void;
  onClose: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ words: '', at: 0 });
  /** Where the mouse was last: a tile the keyboard brings under a resting mouse does not take the turn. */
  const mouse = useRef('');
  /** The one that moves, and the one the words under the gallery are about: that stays between two tiles. */
  const [pointed, setPointed] = useState<string | null>(null);
  // A row ahead of the scrolling, so a sample comes into sight drawn.
  const [watching] = useState(() => watching31('.tg31-scroll', 160));
  const [last, setTold] = useState<string | null>(null);
  const told = last ?? value;
  const [at, setStop] = useState<string | null>(null);
  const stop = at ?? value;
  const still = motionOff();
  const names = new Map<string, string>([...Object.entries(TRANSITION_NAMES), ...plain]);
  const note = transitionNote31(told);
  const length = ownLength(told);

  const point = (kind: string) => {
    setPointed(kind);
    setTold(kind);
  };
  const leave = () => {
    setPointed(null);
    setTold(null);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    let words = '';
    if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const now = Date.now();
      words = (now - typed.current.at < 700 ? typed.current.words : '') + e.key.toLowerCase();
      typed.current = { words, at: now };
    }
    const tile = tileFor(
      e,
      [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])],
      words,
    );
    if (!tile) return;
    e.preventDefault();
    e.stopPropagation();
    tile.focus();
    const kind = tile.dataset['kind'] ?? value;
    setStop(kind);
    point(kind);
  };
  const tile = (kind: string) => ({
    type: 'button' as const,
    role: 'option',
    'aria-selected': kind === value,
    'aria-label': names.get(kind),
    'aria-description': transitionNote31(kind) ?? undefined,
    tabIndex: kind === stop ? 0 : -1,
    'data-autofocus': kind === value ? '' : undefined,
    'data-testid': 'transition-tile',
    'data-kind': kind,
    'data-key31': '',
    onFocus: () => {
      // The keyboard's, as it opens: not the focus a gallery opened with the mouse gives the chosen one. The window's own
      // word for the last hand (ui/buttons/use-console-motion.ts): :focus-visible says yes there too after any typing.
      if (document.body.hasAttribute('data-by-key')) point(kind);
    },
    onPointerMove: (e: PointerEvent) => {
      const at = `${String(e.clientX)} ${String(e.clientY)}`;
      if (e.pointerType !== 'touch' && at !== mouse.current) point(kind);
      mouse.current = at;
    },
    onPointerLeave: () => {
      // Its own turn alone: the keyboard's tile scrolls others out from under a resting mouse.
      setPointed((now) => (now === kind ? null : now));
    },
    onClick: () => {
      onChoose(kind);
      onClose();
    },
  });
  return (
    <Dialog
      title="Slide changes"
      subtitle={`${whom ? `${whom}. ` : ''}${still ? 'Movement is off, so these keep still.' : 'Point at one to see it move.'}`}
      size="lg"
      className="h-[min(46rem,100%)]"
      bodyClassName="flex flex-col overflow-hidden! p-0!"
      onClose={onClose}
      testId="transition-gallery"
    >
      <div
        ref={list}
        role="listbox"
        aria-label={label}
        className="flex min-h-0 flex-1 flex-col"
        onKeyDown={onKeyDown}
        onPointerLeave={leave}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) leave();
        }}
      >
        <div
          role="group"
          aria-label="No movement"
          className="flex shrink-0 flex-wrap gap-2 border-b border-line px-5 py-3"
        >
          {plain.map(([kind, name]) => (
            <button key={kind} {...tile(kind)} {...choiceCard(kind === value, 'tg-plain', 'chip')}>
              {name}
              <ChosenMark chosen={kind === value} />
            </button>
          ))}
        </div>
        <div className="tg31-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {TRANSITION_GROUPS31.map((group, i) => (
            <div
              key={group.name}
              role="group"
              aria-label={group.name}
              className={cx('tg-group', i < 2 && 'tg-big')}
            >
              <h3 aria-hidden="true">
                {i < 2 && <Sparkles size={16} />}
                {group.name}
              </h3>
              <div className="tg-tiles">
                {group.kinds.map((kind) => (
                  <button key={kind} {...tile(kind)} {...choiceCard(kind === value, 'tg-tile')}>
                    <Sample kind={kind} playing={kind === pointed && !still} watching={watching} />
                    <span className="tg-name">
                      <span>{names.get(kind)}</span>
                      <ChosenMark chosen={kind === value} />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      {foot}
      <div className="tg-note" data-testid="transition-gallery-note">
        <b>{names.get(told)}</b>
        {length && <span className="tabular-nums">{length / 1000} s</span>}
        <span>{note}</span>
      </div>
    </Dialog>
  );
}
