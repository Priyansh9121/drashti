import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { maxEffectsAllowed } from '../../warm-up/capability';
import { leaveThenRelease } from '../max/gpu-release';
import {
  mix,
  smooth,
  type Film,
  type FilmDrawing,
  type FilmFrame,
  type FilmKit,
  type FilmPlace,
  type FilmWords,
} from './film';

/*
 * The one drawing context a page's films share, whatever is up on it (a hall's one, a gallery's many): made when the
 * first needs it, given back once the last has left. Each picture is copied to its own canvas.
 */

/** The most pixels one is drawn with; more (a 4K screen) and the picture is drawn a little softer. Never the words. */
export const FILM_PIXELS = 1_300_000;

/** 'waiting': it is still made ready, a little each frame, so ask again at the next; 'card': it cannot be, ever. */
export type FilmDrawn = 'drawn' | 'waiting' | 'card';

export interface FilmStage {
  /** Draws `film`'s moment and puts it on `to`, `scale` screen pixels to a unit. */
  draw(
    film: Film,
    frame: FilmFrame,
    size: { w: number; h: number },
    scale: number,
    to: HTMLCanvasElement,
  ): FilmDrawn;
}

/** The longest a page is let wait for the chip to say that it is ready, before it is asked so that it must answer. */
const READY_MS = 1000;

/** So long at most a frame spends on making things ready (ms), but for the one step that goes past it. */
const STEP_MS = 5;
// eslint-disable-next-line no-restricted-properties -- how long making ready takes: never a moment anything is drawn at
const pageNow = (): number => performance.now();

/** Four smooth repeating noises, made once a page, one a step: the same on every computer, from one seed. */
function* makeNoise(size: number): Generator<undefined, Uint8Array> {
  const data = new Uint8Array(size * size * 4);
  let s = 20261225;
  const chance = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const sum = new Float32Array(size * size);
  const lines = new Float32Array(size * 128);
  for (let c = 0; c < 4; c++) {
    sum.fill(0);
    let most = 0;
    // Broad shapes to fine grain: each octave a grid of its own, joined smoothly and round the edges, across and then
    // down, so that all of it takes a few milliseconds.
    for (let grid = 8 * 2 ** (c % 2), strong = 1; grid <= 128; grid *= 2, strong *= 0.5) {
      const at = Float32Array.from({ length: grid * grid }, chance);
      const step = size / grid;
      for (let i = 0; i < size; i++) {
        const g = Math.floor(i / step);
        const share = smooth(i / step - g);
        for (let y = 0; y < grid; y++)
          lines[y * size + i] = mix(at[y * grid + g] ?? 0, at[y * grid + ((g + 1) % grid)] ?? 0, share);
      }
      for (let y = 0; y < size; y++) {
        const g = Math.floor(y / step);
        const share = smooth(y / step - g);
        const [upper, lower, row] = [g * size, ((g + 1) % grid) * size, y * size];
        for (let x = 0; x < size; x++)
          sum[row + x] =
            (sum[row + x] ?? 0) + strong * (mix(lines[upper + x] ?? 0, lines[lower + x] ?? 0, share) - 0.5);
      }
    }
    for (const v of sum) most = Math.max(most, Math.abs(v));
    for (let i = 0; i < sum.length; i++) data[i * 4 + c] = Math.round(127.5 + (127.5 * (sum[i] ?? 0)) / most);
    yield;
  }
  return data;
}

const noiseSteps = makeNoise(256);
let noise: Uint8Array | null = null;
/** One step more of the noise; whether it is there. */
function noiseStep(): boolean {
  if (!noise) {
    const step = noiseSteps.next();
    if (step.done) noise = step.value;
  }
  return noise !== null;
}
function noiseTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}

/** The rows of words on a canvas of the plate's size, as the page writes them. */
function writeWords(canvas: HTMLCanvasElement, words: FilmWords, pixels: number): void {
  canvas.width = Math.max(1, Math.round(words.w * pixels));
  canvas.height = Math.max(1, Math.round(words.h * pixels));
  const pen = canvas.getContext('2d');
  if (!pen) return;
  pen.scale(pixels, pixels);
  pen.fillStyle = '#ffffff';
  pen.textAlign = 'left';
  for (const row of words.rows) {
    pen.direction = row.direction;
    pen.font = `${String(row.weight)} ${String(row.size)}px ${row.family}`;
    pen.letterSpacing = `${String(row.spacing * row.size)}px`;
    pen.fillText(row.text, row.x, row.baseline);
  }
}

interface Stage {
  /** As a FilmStage's, making ready until `due` (the page's clock) at the most. */
  draw(due: number, ...what: Parameters<FilmStage['draw']>): FilmDrawn;
  users: number;
  lost(): boolean;
  free(): void;
}

/** How large a picture of this size is drawn, in pixels. */
function drawnSize(size: { w: number; h: number }, scale: number) {
  const pixels = Math.min(scale, Math.sqrt(FILM_PIXELS / (size.w * size.h)));
  return { w: Math.max(1, Math.round(size.w * pixels)), h: Math.max(1, Math.round(size.h * pixels)) };
}

/**
 * `w` and `h`: of the picture it is made for. The canvas has them before its context: a change of either later has the
 * page wait for the chip, up to 27 ms while that makes a program (measured), and with bad luck longer.
 */
function makeStage({ w, h }: { w: number; h: number }): Stage | null {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    powerPreference: MAX_EFFECT_POWER_PREFERENCE,
  });
  if (!gl) return null;
  let lost = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
  });
  const shader = (kind: number, source: string): WebGLShader => {
    const made = gl.createShader(kind);
    if (!made) throw new Error('No shader');
    gl.shaderSource(made, source);
    gl.compileShader(made);
    return made;
  };
  /** The last few pictures of words, newest first: one leaving and one coming are drawn turn by turn. */
  const written: { words: FilmWords; pixels: number; ink: WebGLTexture }[] = [];
  const paper = document.createElement('canvas');
  /** Compiled beside the page where the chip can (most can), which would else stand still for up to a third of a second. */
  const beside = gl.getExtension('KHR_parallel_shader_compile');
  let asked: { program: WebGLProgram; parts: WebGLShader[] }[] = [];
  let grain: WebGLTexture | null = null;
  const kit: FilmKit = {
    get noise() {
      return (grain ??= noiseTexture(gl));
    },
    program(vertex, fragment) {
      const program = gl.createProgram();
      const parts = [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, fragment)];
      for (const one of parts) gl.attachShader(program, one);
      gl.linkProgram(program);
      asked.push({ program, parts });
      return program;
    },
    fill() {
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    words({ words }, pixels) {
      const there = written.find((one) => one.words === words && one.pixels === pixels);
      if (there) return there.ink;
      const ink = (written.length === 3 ? written.pop()?.ink : undefined) ?? gl.createTexture();
      written.unshift({ words, pixels, ink });
      writeWords(paper, words, pixels);
      gl.bindTexture(gl.TEXTURE_2D, ink);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, paper);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      return ink;
    },
  };
  /** null: one that cannot be drawn here. It shows its card; the others draw on. */
  const drawings = new Map<
    Film,
    { drawing: FilmDrawing; asked: typeof asked; at: number; seen: boolean } | null
  >();
  /** Told when the chip is through with a drawing it had never drawn: it makes the last of it then, in one piece. */
  let making: WebGLSync | null = null;
  const madeAll = (): boolean => {
    if (making && gl.getSyncParameter(making, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    gl.deleteSync(making);
    making = null;
    return true;
  };
  return {
    users: 0,
    lost: () => lost,
    draw(due, film, frame, size, scale, to) {
      if (lost) return 'card';
      if (!grain) {
        grain = noiseTexture(gl);
        if (pageNow() >= due) return 'waiting';
      }
      const { w, h } = drawnSize(size, scale);
      try {
        let mine = drawings.get(film);
        if (mine === null) return 'card';
        if (!mine) {
          asked = [];
          mine = { drawing: film.make(gl, kit), asked, at: pageNow(), seen: false };
          drawings.set(film, mine);
        }
        if (mine.asked.length > 0) {
          const ready = (one: (typeof asked)[number]) =>
            gl.getProgramParameter(one.program, beside?.COMPLETION_STATUS_KHR ?? 0) === true;
          if (beside && pageNow() - mine.at < READY_MS && !mine.asked.every(ready)) return 'waiting';
          for (const { program, parts } of mine.asked) {
            if (!gl.getProgramParameter(program, gl.LINK_STATUS))
              throw new Error(parts.map((one) => gl.getShaderInfoLog(one)).join('\n') || 'No program');
            for (const one of parts) gl.deleteShader(one);
          }
          mine.asked = [];
        }
        // Grown to the largest so far: a gallery's many would make it anew at each of their pictures.
        if (canvas.width < w) canvas.width = w;
        if (canvas.height < h) canvas.height = h;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.CULL_FACE);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.viewport(0, 0, w, h);
        const place: FilmPlace = { ...size, pixels: w / size.w };
        if (mine.seen) mine.drawing.paint(frame, place);
        else {
          // One at a time: every window waits while the chip makes it.
          if (!madeAll()) return 'waiting';
          mine.seen = mine.drawing.ready?.(frame, place) ?? true;
          if (mine.seen) mine.drawing.paint(frame, place);
          making = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          if (!mine.seen) return 'waiting';
        }
        if (gl.isContextLost()) lost = true;
        if (lost) return 'card';
      } catch (error) {
        if (gl.isContextLost()) lost = true;
        else {
          drawings.set(film, null);
          console.error('Lower third drawing failed', error);
        }
        return 'card';
      }
      if (to.width !== w || to.height !== h) {
        to.width = w;
        to.height = h;
      }
      const pen = to.getContext('2d');
      if (!pen) return 'card';
      pen.globalCompositeOperation = 'copy';
      pen.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
      return 'drawn';
    },
    free() {
      paper.width = paper.height = 0;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

let stage: Stage | null = null;

/** The page's stage for one more film, and how to leave it; null where the graphics chip may not draw one. */
export function takeFilmStage(): (FilmStage & { leave(): void }) | null {
  if (typeof document === 'undefined' || !maxEffectsAllowed()) return null;
  let mine: Stage | null = null;
  let over = false;
  return {
    draw(...what) {
      if (over) return 'card';
      const due = pageNow() + STEP_MS;
      while (!noiseStep()) if (pageNow() >= due) return 'waiting';
      if (!mine) {
        stage ??= makeStage(drawnSize(what[2], what[3]));
        if (!stage) {
          over = true;
          return 'card';
        }
        mine = stage;
        mine.users++;
        if (pageNow() >= due) return 'waiting';
      }
      const drawn = mine.draw(due, ...what);
      // A lost one is never asked again: the next film to come makes its own.
      if (mine.lost() && stage === mine) stage = null;
      return drawn;
    },
    leave() {
      over = true;
      const was = mine;
      mine = null;
      if (!was) return;
      was.users--;
      leaveThenRelease(null, () => {
        if (was.users > 0) return;
        if (stage === was) stage = null;
        was.free();
      });
    },
  };
}
