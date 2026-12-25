import { describe, expect, it, vi } from 'vitest';
import { bigMomentRepeatSeconds30, WHIRLWIND_WAITS31 } from '../../../../../shared/wallpapers/big-moments';
import { luminance, saturatedRedW3c } from '../../../../../shared/stream/flash';
import {
  PHASE2_TRANSITIONS,
  phase2TransitionPace,
} from '../../../../../shared/decks/phase2-transition-registry';
import { resolveTransitionKind } from '../catalogue-motion';
import { transitionPhase2Frame } from '../transitions-phase2';
import {
  createWhirlwindBackend31,
  WHIRLWIND_PIECES31,
  WHIRLWIND_PIXELS31,
  WHIRLWIND_POSE31,
  WHIRLWIND_SPARK31,
  WHIRLWIND_SPARKS31,
  whirlwindLight31,
  whirlwindPieces31,
  whirlwindPose31,
  whirlwindReach31,
  whirlwindSharp31,
  whirlwindSparks31,
} from './whirlwind';
import { WHIRLWIND_SHADERS31 } from './whirlwind-shaders';

const pieces = whirlwindPieces31(16 / 9);
const all = (progress: number) => {
  const out = new Float32Array(WHIRLWIND_PIECES31 * WHIRLWIND_POSE31);
  for (let i = 0; i < WHIRLWIND_PIECES31; i++)
    whirlwindPose31(pieces, i, progress, out, i * WHIRLWIND_POSE31);
  return out;
};
/** Where a piece's front faces, from its turn. */
const facing = (pose: Float32Array, i: number) => {
  const at = i * WHIRLWIND_POSE31,
    [x = 0, y = 0, z = 0, w = 0] = pose.subarray(at + 4, at + 8);
  return [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)] as const;
};

it('adds Whirlwind as the fifth Big moment without changing the default or a previous slot', () => {
  expect(PHASE2_TRANSITIONS[44]).toMatchObject({
    kind: 'whirlwind',
    name: 'Whirlwind',
    family: 'Big moments',
    durationMs: 2000,
    tier: 'max',
  });
  expect(phase2TransitionPace('whirlwind', 'steady')).toBe(2000);
  expect(phase2TransitionPace('whirlwind', 'slow')).toBe(3000);
  expect(PHASE2_TRANSITIONS[43].kind).toBe('line-drawing');
  expect(bigMomentRepeatSeconds30('whirlwind', 1, 2000)).toBe(4);
});

describe('the pieces', () => {
  it('cover the whole slide once, on any shape of slide, neighbours sharing the very same corners', () => {
    for (const aspect of [16 / 9, 4 / 3, 9 / 16, 21 / 9]) {
      const { vertices } = whirlwindPieces31(aspect);
      let area = 0;
      const seams = new Map<string, number>();
      const seen = new Set<number>();
      for (let at = 0; at < vertices.length; at += 27) {
        if (vertices[at + 8] !== 0) continue;
        const [ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0] = [0, 1, 9, 10, 18, 19].map(
          (k) => vertices[at + k],
        );
        area += Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2;
        seen.add(vertices[at + 7] ?? -1);
        // Its outer edge, by exact values: another piece's, or the slide's own.
        const key = [`${String(bx)},${String(by)}`, `${String(cx)},${String(cy)}`].sort().join(' ');
        seams.set(key, (seams.get(key) ?? 0) + 1);
        for (const [x, y] of [
          [bx, by],
          [cx, cy],
        ]) {
          expect(Math.abs(x ?? 9)).toBeLessThanOrEqual(aspect / 2 + 1e-5);
          expect(Math.abs(y ?? 9)).toBeLessThanOrEqual(0.5 + 1e-5);
        }
      }
      expect(seen.size).toBe(WHIRLWIND_PIECES31);
      expect(area).toBeCloseTo(aspect, 3);
      for (const [key, count] of seams) {
        if (count === 2) continue;
        const [a = '', b = ''] = key.split(' ');
        const [ax = 0, ay = 0] = a.split(',').map(Number),
          [bx = 0, by = 0] = b.split(',').map(Number);
        const side =
          (ax === bx && Math.abs(Math.abs(ax) - aspect / 2) < 1e-5) || (ay === by && Math.abs(ay) === 0.5);
        expect({ key, count, side }).toEqual({ key, count: 1, side: true });
      }
    }
  });

  it('start as the old slide and end as the next, every one exactly home, straight and still', () => {
    for (const [progress, next] of [
      [0, 0],
      [0.09, 0],
      [0.91, 1],
      [1, 1],
    ] as const) {
      const pose = all(progress);
      for (let i = 0; i < WHIRLWIND_PIECES31; i++) {
        const at = i * WHIRLWIND_POSE31;
        // + 0 makes a minus zero plain: the drawing adds these to a home corner.
        expect([...pose.subarray(at, at + 9)].map((v) => v + 0)).toEqual([0, 0, 0, 0, 0, 0, 0, 1, next]);
      }
    }
  });

  it('make one real whirlwind: near and far, all the way round, narrow at its foot', () => {
    const pose = all(0.5);
    let near = -9,
      far = 9,
      left = 9,
      right = -9;
    for (let i = 0; i < WHIRLWIND_PIECES31; i++) {
      const at = i * WHIRLWIND_POSE31,
        x = (pose[at] ?? 0) + (pose[at + 12] ?? 0),
        z = pose[at + 2] ?? 0;
      near = Math.max(near, z);
      far = Math.min(far, z);
      left = Math.min(left, x);
      right = Math.max(right, x);
      expect(pose[at + 3]).toBeGreaterThan(0.9);
    }
    expect(near - far).toBeGreaterThan(1);
    expect(right - left).toBeGreaterThan(1.2);
    // Tighter before they fly home.
    const spread = (progress: number) => {
      const p = all(progress);
      let sum = 0;
      for (let i = 0; i < WHIRLWIND_PIECES31; i++)
        sum += Math.abs((p[i * WHIRLWIND_POSE31] ?? 0) + (p[i * WHIRLWIND_POSE31 + 12] ?? 0));
      return sum;
    };
    expect(spread(0.62)).toBeLessThan(spread(0.4) * 0.8);
  });

  it('is on the screen whatever its shape: a portrait one keeps most of the storm too', () => {
    const seen = (aspect: number, progress: number) => {
      const own = whirlwindPieces31(aspect),
        pose = new Float32Array(WHIRLWIND_POSE31);
      let inside = 0;
      for (let i = 0; i < WHIRLWIND_PIECES31; i++) {
        whirlwindPose31(own, i, progress, pose);
        const nearer = 1.7 / (1.7 - (pose[2] ?? 0));
        const x = ((pose[0] ?? 0) + (pose[12] ?? 0)) * nearer,
          y = ((pose[1] ?? 0) + (pose[13] ?? 0)) * nearer;
        if (Math.abs(x) < aspect / 2 && Math.abs(y) < 0.5) inside++;
      }
      return inside / WHIRLWIND_PIECES31;
    };
    for (const progress of [0.4, 0.5]) {
      expect(seen(16 / 9, progress)).toBeGreaterThan(0.8);
      expect(seen(4 / 3, progress)).toBeGreaterThan(0.7);
      expect(seen(9 / 16, progress)).toBeGreaterThan(0.6);
    }
    expect([whirlwindReach31(16 / 9), whirlwindReach31(4 / 3)]).toEqual([1, 1]);
  });

  it('change the slide on their fronts only while those face away, and never come through the viewer', () => {
    let before = all(0);
    let changed = 0;
    for (let step = 1; step <= 2000; step++) {
      const pose = all(step / 2000);
      for (let i = 0; i < WHIRLWIND_PIECES31; i++) {
        const at = i * WHIRLWIND_POSE31;
        const z = pose[at + 2] ?? 0;
        expect(z).toBeLessThan(1.5);
        if (pose[at + 8] === before[at + 8]) continue;
        changed++;
        expect(pose[at + 8]).toBe(1);
        const [nx, ny, nz] = facing(pose, i);
        const x = (pose[at] ?? 0) + (pose[at + 12] ?? 0),
          y = (pose[at + 1] ?? 0) + (pose[at + 13] ?? 0);
        expect(nx * -x + ny * -y + nz * (1.7 - z)).toBeLessThan(0);
      }
      before = pose;
    }
    expect(changed).toBe(WHIRLWIND_PIECES31);
  });
});

it('is a pure seek into the caller’s own fixed storage, with nothing kept between moments', () => {
  const pose = new Float32Array(WHIRLWIND_POSE31),
    sparks = new Float32Array(WHIRLWIND_SPARKS31 * WHIRLWIND_SPARK31),
    light = new Float32Array(7);
  const chance = Float32Array.from({ length: WHIRLWIND_SPARKS31 * 4 }, (_, i) => (i * 0.618) % 1);
  expect(whirlwindPose31(pieces, 7, 0.45, pose)).toBe(pose);
  expect(whirlwindSparks31(chance, 0.45, sparks)).toBe(sparks);
  expect(whirlwindLight31(0.45, light)).toBe(light);
  const kept = [[...pose], [...sparks], [...light]];
  for (const progress of [1, 0, 0.8, 0.45]) {
    whirlwindPose31(pieces, 7, progress, pose);
    whirlwindSparks31(chance, progress, sparks);
    whirlwindLight31(progress, light);
    for (const list of [pose, sparks, light]) expect(list.every(Number.isFinite)).toBe(true);
  }
  expect([[...pose], [...sparks], [...light]]).toEqual(kept);
  // No spark, glow or shade at either end.
  for (const progress of [0, 1]) {
    whirlwindSparks31(chance, progress, sparks);
    for (let i = 7; i < sparks.length; i += WHIRLWIND_SPARK31) expect(sparks[i]).toBeCloseTo(0, 12);
    whirlwindLight31(progress, light);
    expect([light[2], light[3], light[5]]).toEqual([0, 0, 0]);
  }
});

it('takes the four’s own Fade: reduced motion, no graphics chip, a failed drawing', () => {
  for (const policy of [
    { gpuAvailable: false },
    { prefersReducedMotion: true },
    { fullSlide: false },
    { failedKinds: ['whirlwind'] as const },
  ])
    expect(resolveTransitionKind('whirlwind', { movement: 'calm', ...policy })).toBe('dissolve');
  for (const movement of ['calm', 'bold'] as const)
    expect(resolveTransitionKind('whirlwind', { movement, gpuAvailable: true })).toBe('whirlwind');
  const size = { width: 1920, height: 1080 };
  expect(transitionPhase2Frame('whirlwind', 0, size, 2000)).toMatchObject({ gpu: 'whirlwind' });
  expect(transitionPhase2Frame('whirlwind', 1, size, 2000)?.pictures).toEqual({ in: 1, out: 0 });
});

/** A canvas whose WebGL2 and 2D contexts only count what is asked of them. */
function surfaces(webgl = true) {
  const calls: Record<string, number> = {};
  const count = (name: string) => (calls[name] = (calls[name] ?? 0) + 1);
  const lost: { gl: boolean; pen: boolean; at?: string } = { gl: false, pen: false };
  const lose = vi.fn();
  const gl = new Proxy(
    {},
    {
      get(_target, name) {
        if (typeof name !== 'string') return undefined;
        if (/^[A-Z0-9_]+$/u.test(name)) return name;
        return (...args: unknown[]) => {
          count(name);
          if (name === lost.at) lost.gl = true;
          if (name === 'isContextLost') return lost.gl;
          if (name === 'getExtension') return { loseContext: lose };
          if (name === 'getProgramParameter') return args[1] === 'LINK_STATUS' ? true : 2;
          if (name === 'getActiveUniform') return { name: args[1] === 0 ? 'uView' : 'uLight[0]' };
          return name.startsWith('create') || name === 'getUniformLocation' ? {} : undefined;
        };
      },
    },
  );
  const drawn: unknown[][] = [];
  const surface = (kind: 'screen' | 'scene') => {
    const pen = {
      globalAlpha: 1,
      globalCompositeOperation: '',
      isContextLost: () => lost.pen,
      clearRect: vi.fn(),
      drawImage: (...args: unknown[]) => {
        if (kind === 'screen') drawn.push([args[0], pen.globalAlpha, pen.globalCompositeOperation]);
      },
    };
    return {
      width: 0,
      height: 0,
      getContext: (name: string) => (name === '2d' ? pen : webgl ? gl : null),
    };
  };
  const made: ReturnType<typeof surface>[] = [];
  const canvas = Object.assign(surface('screen'), {
    ownerDocument: {
      createElement: () => {
        const next = surface('scene');
        made.push(next);
        return next;
      },
    },
  });
  return { canvas: canvas as unknown as HTMLCanvasElement, made, calls, drawn, lost, lose };
}
const slides = () => ({
  outgoing: { name: 'old' } as unknown as CanvasImageSource,
  incoming: { name: 'next' } as unknown as CanvasImageSource,
  outgoingBackground: { name: 'old ground' } as unknown as CanvasImageSource,
  incomingBackground: { name: 'next ground' } as unknown as CanvasImageSource,
});

describe('the drawing', () => {
  it('is the slide itself, whole and alone, at both ends', () => {
    const x = surfaces(),
      images = slides(),
      size = { width: 1920, height: 1080 };
    const backend = createWhirlwindBackend31(x.canvas);
    expect(backend.draw('whirlwind', { progress: 0, size, ...images })).toBe(true);
    expect(backend.draw('whirlwind', { progress: 1999 / 2000, size, ...images })).toBe(true);
    expect(backend.draw('whirlwind', { progress: 1, size, ...images })).toBe(true);
    expect(x.drawn.map(([image, alpha]) => [image, alpha])).toEqual([
      [images.outgoing, 1],
      [images.incoming, 1],
      [images.incoming, 1],
    ]);
    expect(x.calls['drawArrays']).toBeUndefined();
    for (let p = 0; p <= 1; p += 0.01) expect(whirlwindSharp31(p)).toBeGreaterThanOrEqual(0);
    expect(whirlwindSharp31(0.5)).toBe(0);
  });

  it('holds the old slide whole a moment, by the clock on every page alike, its pictures sent meanwhile', () => {
    const x = surfaces(),
      images = slides();
    const backend = createWhirlwindBackend31(x.canvas);
    for (const progress of [0, 0.05, WHIRLWIND_WAITS31])
      backend.draw('whirlwind', { progress, size: { width: 1920, height: 1080 }, ...images });
    expect(x.drawn.map(([image, alpha]) => [image, alpha])).toEqual(
      [0, 1, 2].map(() => [images.outgoing, 1]),
    );
    expect(x.calls['texImage2D']).toBe(4);
    expect(x.calls['drawArrays']).toBeUndefined();
  });

  it('keeps one budget on any screen: three draws a frame, pictures sent once, 1080p at most', () => {
    const x = surfaces(),
      images = slides(),
      size = { width: 3840, height: 2160 };
    const backend = createWhirlwindBackend31(x.canvas);
    for (const progress of [0.2, 0.4, 0.6, 0.8]) backend.draw('whirlwind', { progress, size, ...images });
    expect(x.calls['drawArrays']).toBe(8);
    expect(x.calls['drawArraysInstanced']).toBe(4);
    expect(x.calls['texImage2D']).toBe(4);
    expect(x.calls['bufferSubData']).toBe(4);
    const scene = x.made[0];
    expect((scene?.width ?? 0) * (scene?.height ?? 0)).toBe(WHIRLWIND_PIXELS31);
    expect([x.canvas.width, x.canvas.height]).toEqual([3840, 2160]);
    // The same moment again draws nothing; a new next slide is sent alone.
    expect(backend.draw('whirlwind', { progress: 0.8, size, ...images, reuseSnapshot: true })).toBe(true);
    expect(x.calls['drawArraysInstanced']).toBe(4);
    backend.draw('whirlwind', { progress: 0.8, size, ...images, incoming: {} as CanvasImageSource });
    expect(x.calls['texImage2D']).toBe(5);
  });

  it('says no when either surface is lost or a picture is missing, and gives its context back once', () => {
    vi.useFakeTimers();
    try {
      const x = surfaces(),
        images = slides(),
        frame = { progress: 0.5, size: { width: 1280, height: 720 }, ...images };
      const backend = createWhirlwindBackend31(x.canvas);
      expect(backend.draw('gold-dust', frame)).toBe(false);
      expect(backend.draw('whirlwind', { progress: 0.5, size: frame.size, outgoing: images.outgoing })).toBe(
        false,
      );
      x.lost.gl = true;
      expect(backend.draw('whirlwind', { ...frame, reuseSnapshot: true })).toBe(false);
      x.lost.gl = false;
      x.lost.pen = true;
      expect(backend.draw('whirlwind', frame)).toBe(false);
      x.lost.pen = false;
      expect(backend.draw('whirlwind', frame)).toBe(true);
      // Lost as it draws: said at once, with nothing of it shown.
      const shown = x.drawn.length;
      x.lost.at = 'drawArraysInstanced';
      expect(backend.draw('whirlwind', { ...frame, progress: 0.6 })).toBe(false);
      expect(x.drawn).toHaveLength(shown);
      backend.dispose();
      backend.dispose();
      vi.runAllTimers();
      expect(x.lose).toHaveBeenCalledTimes(1);
      expect(backend.draw('whirlwind', frame)).toBe(false);
      expect(() => createWhirlwindBackend31(surfaces(false).canvas)).toThrow('Whirlwind surface unavailable');
    } finally {
      vi.useRealTimers();
    }
  });

  it('flies no saturated red, by W3C’s rule, only an ember as light, and leaves every other colour as it is', () => {
    // ember()'s own sums with its own numbers, read out of the shader.
    const wrong: string[] = [];
    for (const shader of [WHIRLWIND_SHADERS31.ground, WHIRLWIND_SHADERS31.piece]) {
      const found = /light\.gb \+= vec2\(([\d.]+), ([\d.]+)\) \* max\(0\., ([\d.]+) \* light\.r/u.exec(
        shader,
      );
      const [toGreen = 0, toBlue = 0, most = 0] = (found ?? []).slice(1).map(Number);
      expect(shader.match(/ember\(/gu)).toHaveLength(2);
      expect(shader).toContain('light * dot(was, SEEN) / max(dot(light, SEEN), 1e-5)');
      for (let r = 31; r <= 255; r += 8)
        for (let g = 0; g <= 255; g += 15)
          for (let b = 0; b <= 255; b += 15) {
            const light = [r, g, b].map((c) => (c / 255) ** 2.2);
            const [red = 0, green = 0, blue = 0] = light;
            const more = Math.max(0, most * red - green - blue);
            const seen = (one: number, two: number, three: number) =>
              0.2126 * one + 0.7152 * two + 0.0722 * three;
            const flies = [red, green + toGreen * more, blue + toBlue * more] as const;
            const out = flies.map((c) =>
              Math.round(255 * ((c * seen(red, green, blue)) / seen(...flies)) ** (1 / 2.2)),
            );
            const [x = 0, y = 0, z = 0] = out;
            if (saturatedRedW3c(x, y, z))
              wrong.push(`${String([r, g, b])} flies as ${String(out)}, still red`);
            if (Math.abs(luminance(x, y, z) - luminance(r, g, b)) > 0.01)
              wrong.push(`${String([r, g, b])} flies as ${String(out)}, not as light`);
            if (green + blue >= most * red && String(out) !== String([r, g, b]))
              wrong.push(`${String([r, g, b])} is changed to ${String(out)}`);
          }
    }
    expect(wrong).toEqual([]);
  });
});
