import { WHIRLWIND_WAITS31 } from '../../../../../shared/wallpapers/big-moments';
import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { leaveThenRelease, sizeCanvas } from '../../lower-third/max/gpu-release';
import type { OutputEffectBackend } from './output-effect-session';
import { WHIRLWIND_SHADERS31 } from './whirlwind-shaders';

/*
 * Whirlwind (alpha.31): the slide cracks along gold seams, its pieces burst at the hall and are swept up into a turning
 * whirlwind, the old slide on their fronts and the next on their backs, then fly home and lock together as the next
 * slide. Lengths are in slide heights, the middle of the slide at 0, up and towards the hall positive.
 *
 * The picture is one WebGL2 drawing on a canvas of its own, copied to the slide's 2D canvas: a real depth buffer and
 * smooth edges for the price of three draw calls. Everything that moves is worked out here from the progress alone,
 * into storage made once.
 */

/** Fixed budgets: the same on every computer, whatever the slide. */
export const WHIRLWIND_PIECES31 = 240;
export const WHIRLWIND_SPARKS31 = 1200;
/** Drawn at most this large (1080p) and shown at the screen's size; the slide itself is sharp again before it ends. */
export const WHIRLWIND_PIXELS31 = 1920 * 1080;
/** Floats of each piece's pose: offset + away, turn (a quaternion), next/heat/landed/blur, home centre. */
export const WHIRLWIND_POSE31 = 16;
/** Floats of each spark: where it was, how wide, where it is, how bright. */
export const WHIRLWIND_SPARK31 = 8;
const VERTEX = 9;
const FATE = 8;
/** The viewer's distance; what is on the slide itself (depth 0) is exactly the slide's size. */
const EYE = 1.7;
const THICK = 0.0075;
const TILT = 0.58;
const LEAN = -0.09;
const SPREAD = 0.13;
const TAU = Math.PI * 2;

const clamp = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);
const smooth = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const smoother = (x: number) => {
  const t = clamp(x);
  return t * t * t * (t * (6 * t - 15) + 10);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function chances(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface WhirlwindPieces31 {
  aspect: number;
  /** Each piece's own fate, set once: home x/y, distance from the first crack, place in the whirlwind, and chances. */
  fate: Float32Array;
  /** Every piece as a thin tile: home x/y/z, normal, distance to its edge, which piece, which side (0, 1 or 2). */
  vertices: Float32Array;
}

/** Work done a part at a time, for a page that has a while for it. */
export type Parts<T> = Generator<undefined, T, undefined>;
function atOnce<T>(work: Parts<T>): T {
  for (;;) {
    const part = work.next();
    if (part.done === true) return part.value;
  }
}

/** The pieces of a slide of this shape. */
export const whirlwindPieces31 = (aspect: number): WhirlwindPieces31 => atOnce(cutPieces(aspect));
/**
 * The cracks: a sunflower's own order, close at the middle and wide at the corners, each seed's nearest ground one
 * piece (Voronoi). The pieces fill the slide exactly, neighbours sharing the very same corners.
 */
function* cutPieces(aspect: number): Parts<WhirlwindPieces31> {
  const random = chances(734713);
  const halfW = aspect / 2,
    halfH = 0.5,
    reach = Math.hypot(halfW, halfH);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const wide = Array.from({ length: WHIRLWIND_PIECES31 * 8 }, () => (random() - 0.5) * 0.5);
  let seeds: number[] = [];
  for (let total = WHIRLWIND_PIECES31; seeds.length < WHIRLWIND_PIECES31 * 2; total++) {
    if (total % 40 === 0) yield;
    seeds = [];
    for (let i = 0; i < total && seeds.length < WHIRLWIND_PIECES31 * 2; i++) {
      const r = reach * Math.pow((i + 0.5 + (wide[i * 2] ?? 0)) / total, 0.6);
      const a = i * golden + ((wide[i * 2 + 1] ?? 0) * 1.1) / Math.sqrt(i + 1);
      const x = r * Math.cos(a),
        y = r * Math.sin(a);
      if (Math.abs(x) < halfW * 0.985 && Math.abs(y) < halfH * 0.985) seeds.push(x, y);
    }
  }
  const corners: number[] = [];
  /** Neighbours meet at one corner, not two that differ in their last digit: no hairline between them at rest. */
  const corner = (x: number, y: number): number => {
    for (let i = 0; i < corners.length; i += 2)
      if (Math.abs((corners[i] ?? 0) - x) < 1e-5 && Math.abs((corners[i + 1] ?? 0) - y) < 1e-5) return i;
    corners.push(x, y);
    return corners.length - 2;
  };
  const fate = new Float32Array(WHIRLWIND_PIECES31 * FATE);
  const out: number[] = [];
  const put = (
    x: number,
    y: number,
    z: number,
    n: readonly number[],
    edge: number,
    i: number,
    side: number,
  ) => out.push(x, y, z, n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, edge, i, side);
  for (let i = 0; i < WHIRLWIND_PIECES31; i++) {
    if (i % 40 === 0) yield;
    const sx = seeds[i * 2] ?? 0,
      sy = seeds[i * 2 + 1] ?? 0;
    let ring = [-halfW, -halfH, halfW, -halfH, halfW, halfH, -halfW, halfH];
    for (let j = 0; j < WHIRLWIND_PIECES31; j++) {
      const dx = (seeds[j * 2] ?? 0) - sx,
        dy = (seeds[j * 2 + 1] ?? 0) - sy;
      if (j === i || dx * dx + dy * dy > 0.16) continue;
      const limit = (dx * (sx + sx + dx) + dy * (sy + sy + dy)) / 2;
      const kept: number[] = [];
      for (let k = 0; k < ring.length; k += 2) {
        const ax = ring[k] ?? 0,
          ay = ring[k + 1] ?? 0,
          bx = ring[(k + 2) % ring.length] ?? 0,
          by = ring[(k + 3) % ring.length] ?? 0;
        const a = ax * dx + ay * dy - limit,
          b = bx * dx + by * dy - limit;
        if (a <= 0) kept.push(ax, ay);
        if (a < 0 !== b < 0 && a !== b) {
          const t = a / (a - b);
          kept.push(ax + (bx - ax) * t, ay + (by - ay) * t);
        }
      }
      ring = kept;
    }
    const at = [
      ...new Set(
        Array.from({ length: ring.length / 2 }, (_, k) => corner(ring[k * 2] ?? 0, ring[k * 2 + 1] ?? 0)),
      ),
    ];
    let cx = 0,
      cy = 0;
    for (const c of at) {
      cx += (corners[c] ?? 0) / at.length;
      cy += (corners[c + 1] ?? 0) / at.length;
    }
    for (const [k, a] of at.entries()) {
      const b = at[(k + 1) % at.length] ?? 0;
      const ax = corners[a] ?? 0,
        ay = corners[a + 1] ?? 0,
        bx = corners[b] ?? 0,
        by = corners[b + 1] ?? 0;
      const long = Math.hypot(bx - ax, by - ay);
      const n = [(by - ay) / long, (ax - bx) / long, 0];
      const middle = Math.abs((cx - ax) * (n[0] ?? 0) + (cy - ay) * (n[1] ?? 0));
      for (const [z, nz, side] of [
        [0, 1, 0],
        [-THICK, -1, 1],
      ] as const) {
        put(cx, cy, z, [0, 0, nz], middle, i, side);
        put(ax, ay, z, [0, 0, nz], 0, i, side);
        put(bx, by, z, [0, 0, nz], 0, i, side);
      }
      put(ax, ay, 0, n, 0, i, 2);
      put(ax, ay, -THICK, n, 0, i, 2);
      put(bx, by, 0, n, 0, i, 2);
      put(bx, by, 0, n, 0, i, 2);
      put(ax, ay, -THICK, n, 0, i, 2);
      put(bx, by, -THICK, n, 0, i, 2);
    }
    // Three arms of the whirlwind, the middle's pieces at its foot and the corners' at its mouth.
    const height = i / (WHIRLWIND_PIECES31 - 1);
    const turn = (i % 3) / 3 + height * 1.15 + (random() - 0.5) * 0.12;
    fate.set(
      [
        cx,
        cy,
        Math.hypot(cx, cy) / reach,
        clamp(height + (random() - 0.5) * 0.12),
        (turn - Math.round(turn)) * TAU,
        random(),
        random(),
        random() < 0.34 ? 1 : 0,
      ],
      i * FATE,
    );
  }
  return { aspect, fate, vertices: new Float32Array(out) };
}

/** How far the whole whirlwind has turned, in radians: still at the crack, fastest as it tightens. */
const turned = (p: number) => {
  const t = clamp((p - 0.1) / 0.82);
  return TAU * 1.38 * mix(t, smoother(t), 0.6);
};
/** One place in the whirlwind. `out`: x, y, z. */
function swept(p: number, height: number, angle: number, wide: number, out: Float32Array, at: number): void {
  const tight = smooth((p - 0.42) / 0.3);
  const radius = (0.2 + 0.86 * Math.pow(height, 1.15)) * mix(1, 0.52, tight) * wide;
  const up = (height - 0.5) * mix(1.1, 1.28, tight);
  const x = radius * Math.sin(angle),
    z = radius * Math.cos(angle);
  const c = Math.cos(TILT),
    s = Math.sin(TILT);
  const y = up * c - z * s;
  out[at] = x * Math.cos(LEAN) - y * Math.sin(LEAN);
  out[at + 1] = x * Math.sin(LEAN) + y * Math.cos(LEAN);
  out[at + 2] = up * s + z * c - 0.2;
}

/** A narrow slide's whirlwind is narrower, or half its pieces would pass beside the screen (portrait: 0.63). */
export const whirlwindReach31 = (aspect: number) => Math.min(1, 0.35 + aspect * 0.5);

const place = new Float32Array(3);
/**
 * One piece at a moment: a pure seek into the caller's own floats. At 0 and 1 it is home, straight and still (every
 * offset exactly 0); at 0 its front is the old slide, at 1 the next.
 */
export function whirlwindPose31(
  pieces: WhirlwindPieces31,
  index: number,
  progress: number,
  out: Float32Array,
  at = 0,
): Float32Array {
  const { fate } = pieces,
    f = index * FATE,
    p = clamp(progress);
  const hx = fate[f] ?? 0,
    hy = fate[f + 1] ?? 0,
    far = fate[f + 2] ?? 0,
    height = fate[f + 3] ?? 0,
    phase = fate[f + 4] ?? 0,
    chance = fate[f + 5] ?? 0,
    other = fate[f + 6] ?? 0,
    spins = fate[f + 7] ?? 0;
  // The crack runs out from the middle and lets them go; they come home from the middle out, the corners last.
  const leaves = 0.095 + SPREAD * far + 0.02 * chance;
  const lands = 0.79 + 0.1 * far + 0.015 * other;
  const goes = smoother((p - leaves) / 0.27);
  const comes = 1 - Math.pow(1 - smooth((p - (lands - 0.27)) / 0.27), 1.8);
  const carried = goes * (1 - comes);
  const burstAt = clamp((p - leaves) / 0.3);
  const burst = 6.75 * burstAt * (1 - burstAt) * (1 - burstAt);
  const pace = 1.12 - 0.2 * height,
    round = phase + turned(p) * pace;
  swept(p, height, round, (0.92 + 0.2 * other) * whirlwindReach31(pieces.aspect), place, 0);
  const push = burst * (0.1 + 0.16 * chance);
  out[at] = ((place[0] ?? 0) - hx) * carried + hx * push * 1.5;
  out[at + 1] = ((place[1] ?? 0) - hy) * carried + hy * push * 1.5;
  out[at + 2] = (place[2] ?? 0) * carried + burst * (0.12 + 0.95 * other * other);
  out[at + 3] = smooth(carried * 5 + burst * 3);

  // It faces out from the whirlwind's middle, so the near side shows the old slide and the far side the next; a third
  // of them turn once more on their own axis. Home is whole turns on, its front changed while it faced away.
  const facing = (round + spins * TAU * smooth((p - 0.22) / 0.46)) * goes;
  const whole = TAU * Math.max(1, Math.floor((phase + turned(lands - 0.12) * pace) / TAU + spins + 0.8));
  const yaw = facing + (whole - facing) * comes;
  const free = clamp(carried + burst);
  const pitch = free * (0.55 * Math.sin(TAU * (chance + p * 1.3)) + 0.05);
  const roll = free * (0.7 * (other - 0.5) + 0.3 * Math.sin(TAU * (other + p * 0.9)));
  const tilt = (TILT * carried + pitch) / 2,
    y2 = yaw / 2,
    r2 = (LEAN * carried + roll) / 2;
  // roll, then tilt, then yaw: three half-angle turns multiplied out (z · x · y).
  const cx = Math.cos(tilt),
    sx = Math.sin(tilt),
    cy = Math.cos(y2),
    sy = Math.sin(y2),
    cz = Math.cos(r2),
    sz = Math.sin(r2);
  const home = goes <= 0 || comes >= 1;
  out[at + 4] = home ? 0 : cz * sx * cy - sz * cx * sy;
  out[at + 5] = home ? 0 : cz * cx * sy + sz * sx * cy;
  out[at + 6] = home ? 0 : cz * sx * sy + sz * cx * cy;
  out[at + 7] = home ? 1 : cz * cx * cy - sz * sx * sy;
  out[at + 8] = yaw > Math.PI ? 1 : 0;
  out[at + 9] = goes > 0 ? Math.exp(-(p - leaves) * 7) : 0;
  out[at + 10] = p > lands ? Math.exp(-(p - lands) * 34) : comes * comes * comes;
  out[at + 11] = clamp(((out[at + 2] ?? 0) - 0.35) / 0.6);
  out[at + 12] = hx;
  out[at + 13] = hy;
  out[at + 14] = out[at + 15] = 0;
  return out;
}

/** Gold sparks: some thrown out by the crack, the rest streaming along the whirlwind's three arms. A pure seek. */
export function whirlwindSparks31(
  chance: Float32Array,
  progress: number,
  out: Float32Array,
  reach = 1,
): Float32Array {
  const p = clamp(progress);
  const thrown = Math.floor(WHIRLWIND_SPARKS31 * 0.2);
  const live = smooth((p - 0.2) / 0.16) * (1 - smooth((p - 0.74) / 0.16));
  for (let i = 0; i < WHIRLWIND_SPARKS31; i++) {
    const at = i * WHIRLWIND_SPARK31,
      a = chance[i * 4] ?? 0,
      b = chance[i * 4 + 1] ?? 0,
      c = chance[i * 4 + 2] ?? 0,
      d = chance[i * 4 + 3] ?? 0;
    if (i < thrown) {
      const start = 0.09 + 0.12 * b,
        t = clamp((p - start) / (0.2 + 0.2 * c));
      for (let end = 0; end < 2; end++) {
        const u = 1 - Math.pow(1 - clamp(t - (end ? 0 : 0.045)), 3),
          r = b * 0.85 + u * (0.35 + 0.7 * d);
        out[at + end * 4] = Math.cos(a * TAU) * r;
        out[at + end * 4 + 1] = Math.sin(a * TAU) * r * 0.7 - 0.12 * u * u;
        out[at + end * 4 + 2] = u * (d * 1.5 - 0.15);
      }
      out[at + 3] = 0.0012 + 0.0034 * c * c;
      out[at + 7] = t > 0 && t < 1 ? Math.pow(1 - t, 1.5) * Math.min(1, t * 12) * 0.9 : 0;
    } else {
      // Climbs its arm as it goes round, thinner the further it strays from it.
      const climbed = (a + p * (0.7 + 0.5 * d)) % 1,
        stray = (c - 0.5) * (i % 5 === 0 ? 2.6 : 0.5);
      for (let end = 0; end < 2; end++) {
        const q = end ? p : p - 0.004 - 0.008 * d;
        const height = clamp(climbed - (end ? 0 : 0.005));
        const angle = ((i % 3) / 3 + height * 1.15) * TAU + stray + turned(q) * 1.12;
        swept(q, height, angle, (0.98 + 0.34 * b) * reach, out, at + end * 4);
        if (!end) out[at + 3] = 0;
      }
      out[at + 3] = i % 6 ? 0.001 + 0.0012 * d : 0.003 + 0.0028 * d;
      out[at + 7] = live * Math.sin(Math.PI * climbed) * (0.35 + 0.65 * b);
    }
  }
  return out;
}

/**
 * The light that belongs to the whole scene at a moment. Caller-owned: crack, next ground, glow, flash, glint, shade,
 * and how wide the whirlwind's light reaches.
 */
export function whirlwindLight31(progress: number, out: Float32Array): Float32Array {
  const p = clamp(progress);
  out[0] = 1.3 * (1 - Math.pow(1 - clamp((p - 0.012) / 0.17), 2));
  out[1] = smooth((p - 0.2) / 0.55);
  out[2] = smooth((p - 0.2) / 0.3) * (1 - smooth((p - 0.7) / 0.2));
  const flash = clamp((p - 0.085) / 0.2);
  out[3] = flash > 0 && flash < 1 ? Math.min(1, flash * 7) * (1 - flash) * (1 - flash) : 0;
  out[4] = mix(-1.25, 1.25, smooth((p - 0.845) / 0.145));
  out[5] = smooth((p - 0.12) / 0.2) * (1 - smooth((p - 0.72) / 0.22));
  out[6] = mix(1.05, 0.62, smooth((p - 0.42) / 0.3));
  return out;
}

/** How much of the slide itself, sharp at the screen's own size, is drawn over the scene: all of it at both ends. */
export function whirlwindSharp31(progress: number): number {
  const p = clamp(progress);
  return p < 0.5 ? 1 - smooth(p / 0.045) : smooth((p - 0.955) / 0.04);
}

const kept = new Map<number, WhirlwindPieces31>();
/** The cracks depend on the slide's shape alone, so each shape's are worked out once a page. */
export function* whirlwindPiecesFor31(aspect: number): Parts<WhirlwindPieces31> {
  const key = Math.round(aspect * 1000) / 1000;
  let pieces = kept.get(key);
  if (!pieces) {
    pieces = yield* cutPieces(key);
    if (kept.size >= 4) kept.clear();
    kept.set(key, pieces);
  }
  return pieces;
}

/** One program of a slide change's own drawing, on its way: the chip makes it beside the page (changes-ahead.ts). */
export function askProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const made = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) throw new Error('Slide change shader unavailable');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(made);
  return made;
}
/** The same, there. */
export function glProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const made = askProgram(gl, vertex, fragment);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost())
    throw new Error(`Slide change drawing unavailable: ${gl.getProgramInfoLog(made) ?? ''}`);
  return made;
}

/** How large a canvas of this size is drawn, in points, and how much smaller that is. */
export function whirlwindSize31(width: number, height: number): { w: number; h: number; scale: number } {
  const scale = Math.min(1, Math.sqrt(WHIRLWIND_PIXELS31 / (width * height)));
  return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)), scale };
}

export const WHIRLWIND_PROGRAMS31 = {
  ground: [WHIRLWIND_SHADERS31.full, WHIRLWIND_SHADERS31.ground],
  piece: [WHIRLWIND_SHADERS31.pieceVertex, WHIRLWIND_SHADERS31.piece],
  spark: [WHIRLWIND_SHADERS31.sparkVertex, WHIRLWIND_SHADERS31.spark],
} as const;

/** Made only through the existing Max admission session, as the other Big moments are. */
export function createWhirlwindBackend31(canvas: HTMLCanvasElement): OutputEffectBackend {
  const doc = canvas.ownerDocument;
  const context = canvas.getContext('2d', { alpha: true });
  const scene = doc.createElement('canvas'),
    small = doc.createElement('canvas'),
    smallPen = small.getContext('2d');
  const first = whirlwindSize31(canvas.width, canvas.height);
  sizeCanvas(scene, first.w, first.h);
  const gl = scene.getContext('webgl2', {
    alpha: true,
    antialias: true,
    depth: true,
    premultipliedAlpha: true,
    powerPreference: MAX_EFFECT_POWER_PREFERENCE,
  });
  if (!context || !smallPen || !gl) throw new Error('Whirlwind surface unavailable');
  const release = () => {
    leaveThenRelease(null, () => gl.getExtension('WEBGL_lose_context')?.loseContext());
  };
  const poses = new Float32Array(WHIRLWIND_PIECES31 * WHIRLWIND_POSE31),
    sparks = new Float32Array(WHIRLWIND_SPARKS31 * WHIRLWIND_SPARK31),
    light = new Float32Array(7);
  const random = chances(8675309);
  const chance = Float32Array.from({ length: WHIRLWIND_SPARKS31 * 4 }, random);
  const made = () => {
    const programs = {
      ground: glProgram(gl, ...WHIRLWIND_PROGRAMS31.ground),
      piece: glProgram(gl, ...WHIRLWIND_PROGRAMS31.piece),
      spark: glProgram(gl, ...WHIRLWIND_PROGRAMS31.spark),
    };
    const places = new Map<WebGLProgram, Record<string, WebGLUniformLocation | null>>();
    for (const one of Object.values(programs)) {
      const names: Record<string, WebGLUniformLocation | null> = {};
      const count = gl.getProgramParameter(one, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < count; i++) {
        const name = gl.getActiveUniform(one, i)?.name;
        if (name) names[name] = gl.getUniformLocation(one, name);
      }
      places.set(one, names);
      gl.useProgram(one);
      for (const [unit, name] of ['uOld', 'uNext', 'uOldGround', 'uNextGround', 'uPose'].entries())
        gl.uniform1i(names[name] ?? null, unit);
    }
    const texture = (unit: number, filter: number, small: number) => {
      const value = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, value);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return value;
    };
    for (const unit of [0, 1]) texture(unit, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR);
    for (const unit of [2, 3]) texture(unit, gl.LINEAR, gl.LINEAR);
    texture(4, gl.NEAREST, gl.NEAREST);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, WHIRLWIND_POSE31 / 4, WHIRLWIND_PIECES31);
    const tiles = gl.createVertexArray(),
      tileFloats = gl.createBuffer();
    gl.bindVertexArray(tiles);
    gl.bindBuffer(gl.ARRAY_BUFFER, tileFloats);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, VERTEX * 4, i * 12);
    }
    const dust = gl.createVertexArray(),
      dustFloats = gl.createBuffer();
    gl.bindVertexArray(dust);
    gl.bindBuffer(gl.ARRAY_BUFFER, dustFloats);
    gl.bufferData(gl.ARRAY_BUFFER, sparks.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, WHIRLWIND_SPARK31 * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return { ...programs, places, tiles, tileFloats, dust, dustFloats };
  };
  let parts: ReturnType<typeof made>;
  try {
    parts = made();
  } catch (error) {
    release();
    throw error;
  }
  const uniform = (one: WebGLProgram, name: string) => parts.places.get(one)?.[name] ?? null;
  const choose = (one: WebGLProgram, aspect: number, high: number, p: number) => {
    gl.useProgram(one);
    gl.uniform3f(uniform(one, 'uView'), aspect, EYE, 1 / high);
    gl.uniform1fv(uniform(one, 'uLight[0]'), light);
    gl.uniform1f(uniform(one, 'uTurn'), turned(p) * 1.12);
  };
  const shown: (CanvasImageSource | undefined)[] = [undefined, undefined, undefined, undefined];
  let pieces: WhirlwindPieces31 | null = null,
    vertices = 0,
    disposed = false;
  /** A slide's picture as the scene draws it: no larger than the scene, smaller for a soft ground. */
  const upload = (unit: number, image: CanvasImageSource, width: number, height: number) => {
    shown[unit] = image;
    small.width = width;
    small.height = height;
    smallPen.drawImage(image, 0, 0, width, height);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, small);
    if (unit < 2) gl.generateMipmap(gl.TEXTURE_2D);
  };
  return {
    draw(kind, frame) {
      const { incoming, outgoing, incomingBackground, outgoingBackground } = frame;
      if (
        disposed ||
        kind !== 'whirlwind' ||
        !incoming ||
        !outgoing ||
        !incomingBackground ||
        !outgoingBackground ||
        context.isContextLost() ||
        gl.isContextLost()
      )
        return false;
      if (frame.reuseSnapshot) return true;
      const { width, height } = frame.size;
      sizeCanvas(canvas, width, height);
      const p = clamp((frame.progress - WHIRLWIND_WAITS31) / (1 - WHIRLWIND_WAITS31)),
        sharp = whirlwindSharp31(p);
      const { w, h } = whirlwindSize31(width, height);
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1;
      context.clearRect(0, 0, width, height);
      if (p < 1) {
        if (scene.width !== w || scene.height !== h || !pieces) {
          sizeCanvas(scene, w, h);
          shown.fill(undefined);
          pieces = atOnce(whirlwindPiecesFor31(w / h));
          vertices = pieces.vertices.length / VERTEX;
          gl.bindBuffer(gl.ARRAY_BUFFER, parts.tileFloats);
          gl.bufferData(gl.ARRAY_BUFFER, pieces.vertices, gl.STATIC_DRAW);
        }
        if (shown[0] !== outgoing) upload(0, outgoing, w, h);
        if (shown[1] !== incoming) upload(1, incoming, w, h);
        const softH = Math.min(h, 360),
          softW = Math.max(1, Math.round((softH * w) / h));
        if (shown[2] !== outgoingBackground) upload(2, outgoingBackground, softW, softH);
        if (shown[3] !== incomingBackground) upload(3, incomingBackground, softW, softH);
      }
      if (sharp < 1 && pieces) {
        for (let i = 0; i < WHIRLWIND_PIECES31; i++)
          whirlwindPose31(pieces, i, p, poses, i * WHIRLWIND_POSE31);
        whirlwindSparks31(chance, p, sparks, whirlwindReach31(pieces.aspect));
        whirlwindLight31(p, light);
        light[6] = (light[6] ?? 1) * whirlwindReach31(pieces.aspect);
        gl.activeTexture(gl.TEXTURE4);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          0,
          WHIRLWIND_POSE31 / 4,
          WHIRLWIND_PIECES31,
          gl.RGBA,
          gl.FLOAT,
          poses,
        );
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.viewport(0, 0, w, h);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.disable(gl.BLEND);
        gl.depthMask(false);
        choose(parts.ground, pieces.aspect, h, p);
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.depthMask(true);
        choose(parts.piece, pieces.aspect, h, p);
        gl.bindVertexArray(parts.tiles);
        gl.drawArrays(gl.TRIANGLES, 0, vertices);
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        choose(parts.spark, pieces.aspect, h, p);
        gl.bindVertexArray(parts.dust);
        gl.bindBuffer(gl.ARRAY_BUFFER, parts.dustFloats);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparks);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, WHIRLWIND_SPARKS31);
        // The next frame clears the depth, which a mask left off would leave as it is.
        gl.depthMask(true);
        // Lost while it drew: say so now, for the Fade, rather than show one frame of nothing.
        if (gl.isContextLost()) return false;
        context.globalAlpha = 1 - sharp;
        context.drawImage(scene, 0, 0, width, height);
        context.globalCompositeOperation = 'lighter';
      }
      if (sharp > 0) {
        // Added, not laid over: a slide with no ground of its own never dips in the middle of the change.
        context.globalAlpha = sharp;
        context.drawImage(p < 0.5 ? outgoing : incoming, 0, 0, width, height);
      }
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1;
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      pieces = null;
      shown.fill(undefined);
      canvas.width = canvas.height = small.width = small.height = 0;
      release();
    },
  };
}
