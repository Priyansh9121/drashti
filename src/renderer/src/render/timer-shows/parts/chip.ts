import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { capabilityNow } from '../../warm-up/capability';
import { drawsWithoutChip } from '../../lower-third/chipless';
import type { Box } from '../frame';
import { isLater, ours, waitFor } from '../store';

/*
 * The graphics chip for the animated timers whose light is worked out for every point in every frame (alpha.31: Mercury,
 * Crystal). A page has one WebGL2 context for all of them, whatever their sizes, on a canvas nobody sees: a show draws
 * its places on it, and the whole is laid on the timer's own canvas in the same turn. It is let go with the other
 * drawings (store.ts) a minute after the last such timer went. Where there is none (no chip, only one played by the
 * processor, a driver that fails), a show draws its plain way.
 */

/** Over a place of the picture, in its pixels, from the top left. */
const PLACES = `#version 300 es
uniform vec2 uView;
uniform vec4 uPlace;
out vec2 vAt;
void main() {
  vAt = uPlace.xy + uPlace.zw * vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(vAt / uView * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`;
const HEAD = `#version 300 es
precision highp float;
uniform vec2 uView;
in vec2 vAt;
out vec4 color;
`;

/** What a point is worked out from: numbers by their names, up to four together, or a list of so many each. */
export interface Paint {
  set: (name: string, ...values: number[]) => void;
  list: (name: string, each: 3 | 4, values: Float32Array) => void;
  over: (place: Box) => void;
}
export interface Chip {
  canvas: HTMLCanvasElement;
  /** Draws with this program from now on; `name` stands for what is written in it. */
  with: (name: string, points: string) => Paint;
  /** Numbers as a picture, four to a point, made once; read by the program's `at`th picture from now on. */
  picture: (at: number, name: string, make: () => { w: number; at: Float32Array }) => void;
}
interface Own extends Chip {
  start: (w: number, h: number) => void;
  lost: () => boolean;
  letGo: () => void;
}

function program(gl: WebGL2RenderingContext, points: string): WebGLProgram {
  const made = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, PLACES],
    [gl.FRAGMENT_SHADER, HEAD + points],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) throw new Error('no shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  return made;
}

/** Pictures kept on the chip: every character of a few fonts. */
const PICTURES = 48;

function make(): Own | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2;
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
    powerPreference: MAX_EFFECT_POWER_PREFERENCE,
  });
  if (!gl) return null;
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  // Pictures of numbers with parts of one can be made smaller by the chip itself with the first; the second says when a
  // program is ready without waiting for it.
  const small = gl.getExtension('EXT_color_buffer_float') !== null;
  const tells = gl.getExtension('KHR_parallel_shader_compile');
  const programs = new Map<
    string,
    {
      on: WebGLProgram;
      places: Map<string, WebGLUniformLocation | null>;
      ready: boolean;
      drew: boolean;
      paint: Paint;
    }
  >();
  const pictures = new Map<string, WebGLTexture>();
  const view = [2, 2] as [number, number];
  // A program's first drawing is put together by the chip only then, and may take it a tenth of a second: until that is
  // over the page asks the chip nothing, or it would stand still as long.
  let first: WebGLSync | null = null;
  const caughtUp = (): boolean => {
    if (first === null) return true;
    if (gl.getSyncParameter(first, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    gl.deleteSync(first);
    first = null;
    return true;
  };
  return {
    canvas,
    start: (w, h) => {
      // Never smaller: small pictures and the hall's take turns on it.
      if (canvas.width < w) canvas.width = w;
      if (canvas.height < h) canvas.height = h;
      view[0] = w;
      view[1] = h;
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    with: (name, points) => {
      let own = programs.get(name);
      if (!own) {
        const on = program(gl, points);
        const places = new Map<string, WebGLUniformLocation | null>();
        const place = (of: string): WebGLUniformLocation | null => places.get(of) ?? null;
        const set: Paint['set'] = (of, ...values) => {
          const [a = 0, b = 0, c = 0, d = 0] = values;
          if (values.length === 1) gl.uniform1f(place(of), a);
          else if (values.length === 2) gl.uniform2f(place(of), a, b);
          else if (values.length === 3) gl.uniform3f(place(of), a, b, c);
          else gl.uniform4f(place(of), a, b, c, d);
        };
        const paint: Paint = {
          set,
          list: (of, each, values) => {
            if (each === 3) gl.uniform3fv(place(of), values);
            else gl.uniform4fv(place(of), values);
          },
          over: ({ x, y, w, h }) => {
            set('uPlace', x, y, w, h);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            if (own?.drew !== false) return;
            own.drew = true;
            first ??= gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            gl.flush();
          },
        };
        programs.set(name, (own = { on, places, ready: false, drew: false, paint }));
      }
      const { on } = own;
      if (!own.ready) {
        waitFor(caughtUp);
        if (tells) waitFor(() => gl.getProgramParameter(on, tells.COMPLETION_STATUS_KHR) === true);
        if (gl.getProgramParameter(on, gl.LINK_STATUS) !== true)
          throw new Error(
            [on, ...(gl.getAttachedShaders(on) ?? [])]
              .map((of, i) => (i === 0 ? gl.getProgramInfoLog(on) : gl.getShaderInfoLog(of)))
              .join(' '),
          );
        own.ready = true;
        gl.useProgram(on);
        const many = gl.getProgramParameter(on, gl.ACTIVE_UNIFORMS) as number;
        for (let i = 0; i < many; i++) {
          const { name: of = '' } = gl.getActiveUniform(on, i) ?? {};
          own.places.set(of, gl.getUniformLocation(on, of));
        }
        for (let i = 0; i < 4; i++) gl.uniform1i(own.places.get(`uPicture${String(i)}`) ?? null, i);
      }
      gl.useProgram(on);
      own.paint.set('uView', ...view);
      return own.paint;
    },
    picture: (at, name, make) => {
      gl.activeTexture(gl.TEXTURE0 + at);
      const have = pictures.get(name);
      if (have) {
        pictures.delete(name);
        pictures.set(name, have);
        gl.bindTexture(gl.TEXTURE_2D, have);
        return;
      }
      const { w, at: numbers } = make();
      const made = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, made);
      const h = numbers.length / 4 / w;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, numbers);
      if (small) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      pictures.set(name, made);
      const [old] = pictures;
      if (pictures.size > PICTURES && old) {
        gl.deleteTexture(old[1]);
        pictures.delete(old[0]);
      }
    },
    lost: () => gl.isContextLost(),
    letGo: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

const chips = new Map<string, Own>();
/** As often as a context may be lost on a page before it is left alone; one that a drawing fails on is so at once. */
let tries = 3;
function chipHere(): Own | null {
  if (tries <= 0 || drawsWithoutChip()) return null;
  let own = chips.get('') ?? null;
  if (!own) {
    own = capabilityNow().profile === 'minimal' ? null : make();
    if (!own) {
      tries = 0;
      return null;
    }
    chips.set('', own);
  }
  return ours(chips, own, (gone) => {
    if ((gone as Own).lost()) tries--;
    (gone as Own).letGo();
  });
}

/** Draws on the graphics chip and lays that on the timer's canvas; false: there is none, and nothing was drawn. */
export function onChip(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  draw: (on: Chip) => void,
): boolean {
  const chip = chipHere();
  if (!chip) return false;
  try {
    chip.start(w, h);
    draw(chip);
    if (chip.lost()) throw new Error('its context is lost');
  } catch (error) {
    if (isLater(error)) throw error;
    tries = chip.lost() ? tries - 1 : 0;
    chips.delete('');
    chip.letGo();
    return false;
  }
  const { canvas } = chip;
  ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
  return true;
}
