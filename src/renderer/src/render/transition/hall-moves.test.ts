import { describe, expect, it, vi } from 'vitest';
import {
  drawsWholeSlides,
  HALL_DEPTHS,
  HALL_MOVES,
  HALL_MOVES_NAME,
  HALL_MOVES_WAIT,
} from '../../../../shared/slides/hall-moves';
import {
  PHASE2_PACES,
  PHASE2_TRANSITIONS,
  phase2TransitionPace,
} from '../../../../shared/decks/phase2-transition-registry';
import { drawnSlideTransition, resolveTransitionKind } from './catalogue-motion';
import { HALL_MOVE_SHADERS, HALL_MOVE_VERTEX } from './hall-move-shaders';
import { createHallMoveBackend, createHallMoveScene, hallMoveAt, hallSharp } from './hall-moves';
import { hallClock, transitionPhase2Frame } from './transitions-phase2';
import { WHIRLWIND_PIXELS31 } from './big-moments/whirlwind';

/*
 * "Water, glass and light" (alpha.31, the owner's list of motion of 25 Dec): seven changes of the whole slide, and the
 * two under Depth that are drawn in the same way. What they look like is measured on the built app
 * (tests/e2e/transitions/hall-moves.spec.ts); here their rules, their clock and what they ask of a graphics chip.
 */
const OWN = HALL_MOVES.map((item) => item.kind);
const KINDS = [...HALL_MOVES, ...HALL_DEPTHS].map((item) => item.kind);
const size = { width: 1920, height: 1080 };

describe('the changes', () => {
  it('come after every change there was, calm, each about a second long as it is made', () => {
    expect(PHASE2_TRANSITIONS.slice(-7).map((item) => item.kind)).toEqual(OWN);
    expect(HALL_MOVES.map((item) => item.name)).toEqual([
      'Liquid',
      'Fluted glass',
      'Ink in water',
      'Lens',
      'Silk curtain',
      'Dawn',
      'The mandir’s doors',
    ]);
    for (const item of HALL_MOVES) {
      expect(item).toMatchObject({ family: HALL_MOVES_NAME, tier: 'max', calmSafe: true });
      expect(item.durationMs).toBeGreaterThanOrEqual(900);
      expect(item.durationMs).toBeLessThanOrEqual(1200);
      for (const pace of PHASE2_PACES) {
        expect(phase2TransitionPace(item.kind, pace)).toBeGreaterThanOrEqual(500);
        expect(phase2TransitionPace(item.kind, pace)).toBeLessThanOrEqual(1500);
      }
    }
  });

  it('keep the doors and the passage under Depth, with the names, places and lengths they had', () => {
    expect(HALL_DEPTHS).toMatchObject([
      { kind: 'barn-doors-v', name: 'Depth shutters', family: 'Depth', tier: 'max', durationMs: 1200 },
      { kind: 'zoom-through', name: 'Nested frame passage', family: 'Depth', tier: 'max', durationMs: 1200 },
    ]);
    const places = PHASE2_TRANSITIONS.map((item) => item.kind as string);
    expect(HALL_DEPTHS.map((item) => places.indexOf(item.kind))).toEqual([14, 24]);
    expect(KINDS.every((kind) => drawsWholeSlides(kind))).toBe(true);
  });

  it('play in the hall as chosen, and are the Fade in LIVE, with reduced motion and where one could not be drawn', () => {
    const asked = { fading: true, requestedMs: 1200, native: false, kirtan: true } as const;
    for (const kind of KINDS) {
      const at = (policy: Parameters<typeof drawnSlideTransition>[0]['policy']) =>
        drawnSlideTransition({ ...asked, requested: kind, policy });
      const hall = { movement: 'calm', prefersReducedMotion: false, gpuAvailable: true } as const;
      expect(at(hall)).toEqual({ kind, ms: 1200 });
      for (const other of [
        { gpuAvailable: false },
        { prefersReducedMotion: true },
        { fullSlide: false },
        { failedKinds: [kind] },
      ])
        expect(at({ ...hall, ...other })).toEqual({ kind: 'dissolve', ms: 500 });
      expect(resolveTransitionKind(kind, { movement: 'bold', gpuAvailable: true })).toBe(kind);
    }
  });
});

describe('their clock', () => {
  it('has the words to be read by 600 ms at any pace, and never goes back', () => {
    for (const ms of [300, 700, 1000, 1200, 1500]) {
      expect(hallClock(0, ms)).toBe(0);
      expect(hallClock(Math.min(0.75, 600 / ms), ms)).toBeCloseTo(1, 9);
      expect(hallClock(1, ms)).toBe(2);
      let last = -1;
      for (let p = 0; p <= 1; p += 0.005) {
        const clock = hallClock(p, ms);
        expect(clock).toBeGreaterThan(last);
        last = clock;
      }
      for (const kind of KINDS)
        expect(transitionPhase2Frame(kind, 0.3, size, ms)).toMatchObject({
          gpu: kind,
          gpuProgress: hallClock(0.3, ms),
        });
    }
  });

  it('holds the old slide whole a moment, then brings the next one in and never takes it back', () => {
    const at = (kind: (typeof KINDS)[number], clock: number, aspect = 16 / 9) =>
      [...hallMoveAt(kind, clock, aspect, new Float32Array(4))] as [number, number, number, number];
    for (const kind of KINDS) {
      const start = at(kind, 0);
      expect(at(kind, HALL_MOVES_WAIT)[0]).toBe(start[0]);
      expect(at(kind, HALL_MOVES_WAIT)[2]).toBe(0);
      let last = start[0];
      for (let clock = HALL_MOVES_WAIT; clock <= 2; clock += 0.01) {
        const [come, , strong] = at(kind, clock);
        expect(come).toBeGreaterThanOrEqual(last);
        expect(strong).toBeGreaterThanOrEqual(0);
        expect(strong).toBeLessThanOrEqual(1);
        last = come;
      }
      // Its glass, water or cloth is gone before the end, on a wide screen as on a tall one.
      expect(at(kind, 2)[2]).toBe(0);
    }
    for (const kind of ['lens', 'silk-curtain'] as const)
      expect(at(kind, 2, 21 / 9)[0] - at(kind, 2)[0]).toBeCloseTo(21 / 9 - 16 / 9, 5);
  });

  it('shows the slide itself, sharp, at both ends of a change drawn in fewer points than the screen has', () => {
    expect([0, HALL_MOVES_WAIT, 0.6, 1, 1.9, 2].map(hallSharp)).toEqual([1, 1, 0, 0, 1, 1]);
  });
});

describe('their shaders', () => {
  it('are one program each, with nothing in them that differs from screen to screen', () => {
    expect(Object.keys(HALL_MOVE_SHADERS).sort()).toEqual([...KINDS].sort());
    for (const [kind, shader] of Object.entries(HALL_MOVE_SHADERS)) {
      expect(shader.startsWith('#version 300 es\n'), kind).toBe(true);
      expect(shader, kind).toMatch(/uMove\.x/u);
      expect(shader, kind).not.toMatch(/uTime|random|fract\(sin|43758/iu);
      expect(shader.match(/void main\(\)/gu), kind).toHaveLength(1);
    }
    expect(HALL_MOVE_VERTEX).toContain('gl_Position');
  });
});

/** A page whose WebGL2 and 2D contexts only count what is asked of them. */
function surfaces(webgl = true) {
  const calls: Record<string, number> = {};
  const lost: { gl: boolean; pen: boolean; at?: string } = { gl: false, pen: false };
  const lose = vi.fn();
  const gl = new Proxy(
    {},
    {
      get(_target, name) {
        if (typeof name !== 'string') return undefined;
        if (/^[A-Z0-9_]+$/u.test(name)) return name;
        return () => {
          calls[name] = (calls[name] ?? 0) + 1;
          if (name === lost.at) lost.gl = true;
          if (name === 'isContextLost') return lost.gl;
          if (name === 'getExtension') return { loseContext: lose };
          return name === 'getProgramParameter' ? true : {};
        };
      },
    },
  );
  const drawn: unknown[][] = [];
  const made: { width: number; height: number }[] = [];
  const surface = (screen: boolean) => {
    const pen = {
      globalAlpha: 1,
      globalCompositeOperation: '',
      isContextLost: () => lost.pen,
      drawImage: (...args: unknown[]) => {
        if (screen) drawn.push([args[0], pen.globalAlpha, pen.globalCompositeOperation]);
      },
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: (name: string) => (name === '2d' ? pen : webgl ? gl : null),
    };
    if (!screen) made.push(canvas);
    return canvas;
  };
  const files: { src?: string; onload?: () => void }[] = [];
  const file = () => {
    files.push({});
    return files.at(-1);
  };
  const doc = {
    createElement: (tag: string) => (tag === 'img' ? file() : surface(false)),
  } as unknown as Document;
  const canvas = Object.assign(surface(true), { ownerDocument: doc }) as unknown as HTMLCanvasElement;
  return { canvas, doc, made, files, calls, drawn, lost, lose };
}
const slides = () => ({
  outgoing: { name: 'old' } as unknown as CanvasImageSource,
  incoming: { name: 'next' } as unknown as CanvasImageSource,
});

describe('the drawing', () => {
  it('keeps one small budget: one triangle a frame, each slide sent once, one program for each change', () => {
    const x = surfaces(),
      images = slides();
    const backend = createHallMoveBackend(x.canvas, 'door-leaf.webp');
    for (const clock of [0.2, 0.5, 1, 1.5, 2])
      expect(backend.draw('liquid', { progress: clock / 2, clock, size, ...images })).toBe(true);
    // The two slides and the scatter.
    expect(x.calls['texImage2D']).toBe(3);
    expect(x.calls['drawArrays']).toBe(5);
    expect(x.calls['linkProgram']).toBe(1);
    // The same moment again draws nothing; a new next slide is sent alone.
    expect(backend.draw('liquid', { progress: 1, clock: 2, size, ...images, reuseSnapshot: true })).toBe(
      true,
    );
    expect(x.calls['drawArrays']).toBe(5);
    backend.draw('liquid', { progress: 1, clock: 2, size, ...images, incoming: {} as CanvasImageSource });
    expect(x.calls['texImage2D']).toBe(4);
  });

  it('is drawn in 1080p at most, the slides themselves over it at both ends, added so neither dips', () => {
    const x = surfaces(),
      images = slides(),
      large = { width: 3840, height: 2160 };
    const backend = createHallMoveBackend(x.canvas, 'door-leaf.webp');
    for (const clock of [0.1, 0.8, 2])
      backend.draw('dawn', { progress: clock / 2, clock, size: large, ...images });
    const scene = x.made[0];
    expect((scene?.width ?? 0) * (scene?.height ?? 0)).toBe(WHIRLWIND_PIXELS31);
    expect([x.canvas.width, x.canvas.height]).toEqual([3840, 2160]);
    expect(x.drawn).toEqual([
      [scene, 0, 'copy'],
      [images.outgoing, 1, 'lighter'],
      [scene, 1, 'copy'],
      [scene, 0, 'copy'],
      [images.incoming, 1, 'lighter'],
    ]);
  });

  it('says no when a surface is lost or a picture is missing, and gives its context back once', () => {
    vi.useFakeTimers();
    try {
      const x = surfaces(),
        images = slides(),
        frame = { progress: 0.4, clock: 0.8, size, ...images };
      const backend = createHallMoveBackend(x.canvas, 'door-leaf.webp');
      expect(backend.draw('whirlwind', frame)).toBe(false);
      expect(backend.draw('lens', { progress: 0.4, clock: 0.8, size, outgoing: images.outgoing })).toBe(
        false,
      );
      for (const surface of ['gl', 'pen'] as const) {
        x.lost[surface] = true;
        expect(backend.draw('lens', frame)).toBe(false);
        x.lost[surface] = false;
      }
      expect(backend.draw('lens', frame)).toBe(true);
      // Lost as it draws: said at once, with nothing of it shown.
      const shown = x.drawn.length;
      x.lost.at = 'drawArrays';
      expect(backend.draw('lens', { ...frame, clock: 0.9 })).toBe(false);
      expect(x.drawn).toHaveLength(shown);
      backend.dispose();
      backend.dispose();
      vi.runAllTimers();
      expect(x.lose).toHaveBeenCalledTimes(1);
      expect(backend.draw('lens', frame)).toBe(false);
      expect(() => createHallMoveBackend(surfaces(false).canvas, 'door-leaf.webp')).toThrow('No surface');
    } finally {
      vi.useRealTimers();
    }
  });

  it('has one graphics canvas for every change a page draws at once, let go with the last of them', () => {
    vi.useFakeTimers();
    try {
      const x = surfaces(),
        frame = { progress: 0.4, clock: 0.8, size, ...slides() };
      // A hall's warm-up draws all eight; a page that had a canvas for each lost the oldest it had.
      const warm = KINDS.map((kind) => ({
        kind,
        backend: createHallMoveBackend(x.canvas, 'door-leaf.webp'),
      }));
      for (const { kind, backend } of warm) expect(backend.draw(kind, frame), kind).toBe(true);
      expect(x.made).toHaveLength(2);
      expect(x.calls['linkProgram']).toBe(KINDS.length);
      for (const { backend } of warm.slice(1)) backend.dispose();
      vi.runAllTimers();
      expect(x.lose).not.toHaveBeenCalled();
      expect(warm[0]?.backend.draw(KINDS[0] ?? 'liquid', frame)).toBe(true);
      warm[0]?.backend.dispose();
      vi.runAllTimers();
      expect(x.lose).toHaveBeenCalledTimes(1);
      // One that the chip gave up is not taken by the next change, which has its own.
      const first = createHallMoveBackend(x.canvas, 'door-leaf.webp');
      expect(x.made).toHaveLength(4);
      x.lost.gl = true;
      expect(first.draw('lens', frame)).toBe(false);
      createHallMoveBackend(x.canvas, 'door-leaf.webp');
      expect(x.made).toHaveLength(6);
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws two at once in turn, each its own slides; the one that is left draws on', () => {
    const x = surfaces(),
      frame = { progress: 0.4, clock: 0.8, size };
    const [one, two] = [
      createHallMoveBackend(x.canvas, 'door-leaf.webp'),
      createHallMoveBackend(x.canvas, 'door-leaf.webp'),
    ];
    const sent: unknown[] = [];
    const small = x.made[1] as unknown as HTMLCanvasElement;
    const pen = small.getContext('2d');
    if (!pen) throw new Error('No pen');
    pen.drawImage = (image: unknown) => sent.push(image);
    const [first, second] = [slides(), slides()];
    one.draw('liquid', { ...frame, ...first });
    two.draw('lens', { ...frame, ...second });
    one.draw('liquid', { ...frame, ...first });
    expect(sent).toEqual([first, second, first].flatMap((of) => [of.outgoing, of.incoming]));
    one.dispose();
    expect(two.draw('lens', { ...frame, ...second })).toBe(true);
    expect(sent.slice(-2)).toEqual([second.outgoing, second.incoming]);
    two.dispose();
  });

  it('draws every change of the gallery on one canvas, sending the two slides again only at a new size', () => {
    const x = surfaces(),
      { outgoing, incoming } = slides();
    const scene = createHallMoveScene(x.doc, 352, 198, 'door-leaf.webp');
    for (const kind of KINDS) expect(scene.draw(kind, 0.6, outgoing, incoming, 352, 198)).toBe(x.made[0]);
    expect(x.calls['linkProgram']).toBe(KINDS.length);
    // The two slides, the scatter and the plain teak of the mandir's doors.
    expect(x.calls['texImage2D']).toBe(4);
    scene.draw('lens', 0.6, outgoing, incoming, 704, 396);
    expect(x.calls['texImage2D']).toBe(6);
  });

  it('hangs the mandir’s doors in plain teak until their carving has come from its file, which is read once', () => {
    const x = surfaces(),
      { outgoing, incoming } = slides();
    const scene = createHallMoveScene(x.doc, 352, 198, 'door-leaf.webp');
    const draw = () => scene.draw('mandir-doors', 0.6, outgoing, incoming, 352, 198);
    scene.draw('barn-doors-v', 0.6, outgoing, incoming, 352, 198);
    expect(x.files).toEqual([]);
    expect(draw()).toBe(x.made[0]);
    expect(x.files.map(({ src }) => src)).toEqual(['door-leaf.webp']);
    const before = x.calls['texImage2D'] ?? 0;
    x.files[0]?.onload?.();
    expect(x.calls['texImage2D']).toBe(before + 1);
    expect(draw()).toBe(x.made[0]);
    expect([x.files.length, x.calls['texImage2D']]).toEqual([1, before + 1]);
  });
});
