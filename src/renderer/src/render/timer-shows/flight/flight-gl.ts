import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { LAMPS } from './lamps';
import { LAMP_INK, LAMP_NET, LONG, MOST, SKY_INK, THING_INK, THING_NET, VEIL_INK } from './flight-shaders';
import { banksAt, cranesAt, firsAt, hillsAt, rangeAt, type Things, things, TOPS } from './flight-things';
import { nearOf, type Way } from './flight-way';

type Rgb = readonly [number, number, number];
/** One of the pictures of things: which one, its most light in red and green, and how it stands (THING_INK's uKind and uFold). */
interface Kind {
  picture: number;
  kind: readonly [number, number, number, number];
  fold: readonly [number, number];
}
/** The pictures, in the order in which they are given. */
const NAMES = ['uFloor', 'uMap', 'uNoise', 'uHigh', 'hills', 'far', 'cranes', 'firs', 'sea'] as const;
const HILLS: Kind = { picture: 4, kind: [0.1, 0.12, 1, 0], fold: [0.42, 0.48] };
const FAR: Kind = { picture: 5, kind: [0.2, 0.2, 1, 1], fold: [0, 0] };
const CRANES: Kind = { picture: 6, kind: [0.45, 0.45, 0, 0], fold: [0, 0] };
const FIRS: Kind = { picture: 7, kind: [0.035, 0.035, 0, 0], fold: [0, 0] };
const SEA: Kind = { picture: 8, kind: [0.62, 1.25, -1, 0], fold: [0, 0] };
const NIGHT_SHADE: Rgb = [0.085, 0.13, 0.245];
const DAY_SHADE: Rgb = [0.34, 0.42, 0.82];
const SUNLIGHT: Rgb = [4.3, 2.1, 0.74];

type Name = 'sky' | 'thing' | 'lamp' | 'veil';
/** A program and where its numbers go. */
interface Made {
  program: WebGLProgram;
  at: (name: string) => WebGLUniformLocation | null;
}

/** Draws the flight with the graphics chip: sky and floor, then what stands before them, far to near. */
export class Flight implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: Readonly<Record<Name, Made>> | null = null;
  private readonly all: Things = things(MOST);

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const programs = await programsOf(gl, {
      sky: [ALL_NET, SKY_INK],
      thing: [THING_NET, THING_INK],
      lamp: [LAMP_NET, LAMP_INK],
      veil: [ALL_NET, VEIL_INK],
    });
    if (pictures.length < NAMES.length || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    const placed = (program: WebGLProgram): Made => {
      const known = new Map<string, WebGLUniformLocation | null>();
      const at = (name: string): WebGLUniformLocation | null => {
        const has = known.get(name);
        if (has !== undefined) return has;
        const found = gl.getUniformLocation(program, name);
        known.set(name, found);
        return found;
      };
      return { program, at };
    };
    const made = {
      sky: placed(programs.sky),
      thing: placed(programs.thing),
      lamp: placed(programs.lamp),
      veil: placed(programs.veil),
    };
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [i, name] of NAMES.entries()) {
      const picture = pictures[i];
      if (!picture) continue;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const across =
        name === 'far' || name === 'uHigh'
          ? gl.MIRRORED_REPEAT
          : name === 'uNoise' || name === 'sea'
            ? gl.REPEAT
            : gl.CLAMP_TO_EDGE;
      const down = name === 'uFloor' || name === 'uMap' || name === 'uNoise' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, across);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, down);
      // The floor is seen very flat.
      if (sharp && i < 2) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    gl.useProgram(made.sky.program);
    for (let i = 0; i < 4; i++) gl.uniform1i(made.sky.at(NAMES[i] ?? ''), i);
    gl.useProgram(made.veil.program);
    gl.uniform1i(made.veil.at('uNoise'), 2);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(LAMPS), gl.STATIC_DRAW);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = made;
  }

  /** `t`: ms of what moves all the time; `time`: where the time stands, and how far the dusk about it reaches. */
  draw(w: number, h: number, way: Way, t: number, time: readonly [number, number, number, number]): boolean {
    const { gl, canvas, made, all } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const near = nearOf(w, h);
    const half = w / 2 / near;
    const seconds = (t / 1000) % 10_000;
    const over = way.land ? way.up : TOPS + way.over;
    const begin = ({ program, at }: Made): void => {
      gl.useProgram(program);
      gl.uniform4f(at('uHour'), way.day, way.glow, way.sun, way.moon);
      gl.uniform4f(at('uWay'), over, ((way.along % LONG) + LONG) % LONG, way.line, way.flood);
      gl.uniform4f(at('uSeen'), w / 2, h * (1 - way.horizon), near, way.lean);
      gl.uniform4f(at('uTime'), time[0], h - time[1], time[2], time[3]);
      gl.uniform2f(at('uSize'), w, h);
    };
    const { sky, thing, lamp, veil } = made;
    gl.disable(gl.BLEND);
    // Deep in the cloud nothing else is seen, and nothing else is drawn.
    const clear = way.grey < 0.92;
    if (clear) {
      begin(sky);
      gl.uniform4f(sky.at('uMoon'), 0.42, 0.27 - 0.12 * (1 - way.moon), seconds, way.land ? 1 : 0);
      gl.uniform1f(sky.at('uGold'), way.gold);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);

      if (way.land) {
        begin(thing);
        rangeAt(all, way, half);
        this.stand(thing, FAR, all, way, 1);
        begin(lamp);
        gl.uniform4f(lamp.at('uLamps'), way.lamps, way.out, seconds, 0);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.drawArraysInstanced(gl.POINTS, 0, LAMPS.length / 2, 5);
        gl.disableVertexAttribArray(0);
        begin(thing);
        hillsAt(all, way, half);
        this.stand(thing, HILLS, all, way, 2.2);
        cranesAt(all, way, t, half);
        this.stand(thing, CRANES, all, way, 0.5);
        firsAt(all, way, half, (h * (1 - way.horizon)) / near);
        this.stand(thing, FIRS, all, way, 2.6);
      } else {
        begin(thing);
        banksAt(all, way, half, MOST);
        this.stand(thing, SEA, all, way, 0);
      }
    }

    if (way.grey > 0 || way.glow > 0) {
      begin(veil);
      gl.uniform4f(veil.at('uVeil'), way.grey, way.deep, way.sun, seconds);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return true;
  }

  /** Draws things of one kind; `own`: how much of the sun's own light falls on them. */
  private stand({ at }: Made, { picture, kind, fold }: Kind, all: Things, way: Way, own: number): void {
    if (all.many === 0) return;
    const { gl } = this;
    gl.uniform1i(at('uPicture'), picture);
    gl.uniform4f(at('uKind'), ...kind);
    gl.uniform2f(at('uFold'), ...fold);
    // What the sky gives, by the hour; and the moon on the clouds, or the sun.
    const lift = picture === CRANES.picture ? 0.62 : picture === FIRS.picture ? 1.7 : 1;
    const shade = (i: 0 | 1 | 2): number =>
      lift * (NIGHT_SHADE[i] * (0.6 + way.moon) + (DAY_SHADE[i] - NIGHT_SHADE[i]) * way.day);
    gl.uniform3f(at('uShade'), shade(0), shade(1), shade(2));
    if (picture === SEA.picture) gl.uniform3f(at('uLit'), 0.15, 0.2, 0.31);
    else {
      const lit = own * way.glow ** 2 * (0.65 + 0.5 * way.sun);
      gl.uniform3f(at('uLit'), SUNLIGHT[0] * lit, SUNLIGHT[1] * lit, SUNLIGHT[2] * lit);
    }
    gl.uniform4fv(at('uPlace'), all.place);
    gl.uniform4fv(at('uPart'), all.part);
    gl.uniform4fv(at('uMore'), all.more);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, all.many);
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
