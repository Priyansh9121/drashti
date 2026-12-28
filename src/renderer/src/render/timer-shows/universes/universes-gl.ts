import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { EARTH } from '../../earth/earth';
import { leaveThenRelease } from '../../lower-third/max/gpu-release';
import { reportAnimation } from '../../../ui/panels/render-errors';
import clouds from '../../transition/rendered-pictures/universes/clouds.webp';
import galaxy from '../../transition/rendered-pictures/universes/galaxy.webp';
import giant from '../../transition/rendered-pictures/universes/giant.webp';
import land from '../../transition/rendered-pictures/universes/land.webp';
import mountains from '../../transition/rendered-pictures/universes/mountains.webp';
import rest from '../../transition/rendered-pictures/universes/rest.webp';
import under from '../../transition/rendered-pictures/universes/under.webp';
import {
  CLOUD_CARDS,
  CLOUD_INK,
  DROP,
  EARTH_AWAY,
  FOLDED,
  GIANT,
  LENS,
  REST,
  ROLLED_LAND,
  ROLLED_NET,
  SHEET_INK,
  SHEET_NET,
  SKY,
  TUNNEL,
  WHOLE,
} from './universes-shaders';

/*
 * Draws the worlds of the journey (alpha.31) for the timer and for the Big moment: one WebGL2 context on a page however
 * many draw from it, made ready ahead (its pictures, its programs, one drawing of each) and given back with the last
 * that holds it. What is drawn is copied to the caller's own canvas in the same turn, so nothing is ever shown late.
 */

export const WORLDS = ['clouds', 'earth', 'tunnel', 'land', 'giant', 'folded', 'drop', 'rest'] as const;
export type World = (typeof WORLDS)[number];
/** One world at a moment: how far we have come in it, how much of our time there is over, and how we lean. */
export interface Place {
  world: World;
  seed: number;
  go: number;
  at: number;
  roll: number;
  sheet?: Sheet;
}
/** The slide that leaves, like a sheet: where it is, how far away (0: exactly the screen's size), how much it bends. */
export interface Sheet {
  x: number;
  y: number;
  away: number;
  lean: number;
  bend: number;
  show: number;
}
type Flung = readonly [number, number, number];
/** The skin of light between two worlds, and how both are flung. */
export interface Throw {
  press: number;
  open: number;
  shine: number;
  /** Which way we fly against it. */
  push: readonly [number, number];
  /** Where each world is looked at while it is flung: how far to a side, in heights, and how much smaller it is. */
  before: Flung;
  after: Flung;
  /** How far both have moved while a frame stands: before x and y, after x and y. */
  drag: readonly [number, number, number, number];
}
/** The glass the time stands in: lengths in heights of the picture. */
export interface Glass {
  halfWide: number;
  round: number;
  up: number;
  share: number;
  here: number;
  ink: readonly [number, number, number];
}
export interface View {
  from: Place;
  to: Place | null;
  through: Throw | null;
  glass: Glass | null;
  /** How far great brightness is held back, 0 to 1: where worlds change fast, so that nothing flashes. */
  calm: number;
  /** How far the dark is filled with light, 0 to 1: a slide change's worlds are no darker than a dark slide. */
  bright: number;
  /** The light of the whole picture, 1 as it is. */
  dim: number;
  /** Which grain. */
  grain: number;
}

const PICTURES = { day: EARTH.day, more: EARTH.more, clouds, galaxy, giant, land, mountains, rest, under };
type Picture = keyof typeof PICTURES;
/** A grey picture needs a quarter of the room. */
const GREY: readonly Picture[] = ['more', 'under'];
/** Those that come again from side to side, or from top to bottom. */
const ROUND: readonly Picture[] = ['day', 'more', 'giant', 'land', 'under'];

const PROGRAMS = {
  clouds: [WHOLE, SKY],
  earth: [WHOLE, EARTH_AWAY],
  tunnel: [WHOLE, TUNNEL],
  giant: [WHOLE, GIANT],
  folded: [WHOLE, FOLDED],
  drop: [WHOLE, DROP],
  rest: [WHOLE, REST],
  land: [ROLLED_NET, ROLLED_LAND],
  cards: [CLOUD_CARDS, CLOUD_INK],
  sheet: [SHEET_NET, SHEET_INK],
  lens: [WHOLE, LENS],
} as const;
type Name = keyof typeof PROGRAMS;

/** The worlds are drawn at most this large; the last pass is as large as the canvas. */
const WORLD_PIXELS = 1600 * 900;
/** One that flies by is a blur anyway, and is drawn smaller: two worlds for the price of one. So far a frame, in heights. */
const FLIES = 0.008;
const FLYING = 0.62;
/** Sizes kept ready at once: LIVE's, a small screen's and the output's, each with its smaller one. */
const SIZES = 6;
/** The net of the rolled-up land, round and along, and how long it is; and the net of a sheet. */
const LAND_NET = [208, 204] as const;
const LAND_LONG = 9;
const SLIDE_NET = [36, 20] as const;
/** So many points of a picture go to the chip at once. */
const STRIP = 1024 * 512;

/** Where the light comes from. */
const SUN_ON_EARTH = [-0.72, 0.36, 0.59] as const;
const SUN_ON_GIANT = [-0.6, 0.38, 0.7] as const;
const UNMOVED = [0, 0, 1] as const;
const NO_DRAG = [0, 0, 0, 0] as const;

type Look = Place & { flung: Flung };
interface Program {
  program: WebGLProgram;
  at: (name: string) => WebGLUniformLocation | null;
}
interface Drawn {
  frame: WebGLFramebuffer;
  colour: WebGLTexture;
}
interface Target {
  frames: readonly [Drawn, Drawn];
  depth: WebGLRenderbuffer;
}
interface Net {
  array: WebGLVertexArrayObject;
  many: number;
}

async function decoded(file: string): Promise<ImageBitmap> {
  const how: ImageBitmapOptions = { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' };
  if (!file.startsWith('data:')) return createImageBitmap(await (await fetch(file)).blob(), how);
  const image = new Image();
  image.src = file;
  await image.decode();
  return createImageBitmap(image, how);
}
/** The next turn of the page: what is long is done in parts, so that a press is never kept waiting. */
const turn = (): Promise<void> =>
  new Promise((done) => {
    // eslint-disable-next-line no-restricted-syntax -- between two parts of what is made ahead: it decides no frame
    setTimeout(done, 4);
  });

class Engine {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly programs = new Map<Name, Program>();
  private readonly pictures = new Map<Picture, WebGLTexture>();
  private readonly targets = new Map<string, Target>();
  private readonly deep: boolean;
  private landNet: Net | null = null;
  private slideNet: Net | null = null;
  private plain: WebGLVertexArrayObject | null = null;
  private slide: WebGLTexture | null = null;
  lost = false;

  constructor() {
    this.canvas.width = this.canvas.height = 2;
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: MAX_EFFECT_POWER_PREFERENCE,
    });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.deep = gl.getExtension('EXT_color_buffer_float') !== null;
    this.canvas.addEventListener('webglcontextlost', () => {
      // Our own giving back comes here as well.
      if (this.lost) return;
      this.lost = true;
      lostHeard();
    });
  }

  /** Its programs, then its pictures, then one small drawing of every world: all that would hold up a first frame. */
  async ready(): Promise<void> {
    const { gl } = this;
    const files = (Object.keys(PICTURES) as Picture[]).map(
      (name) => [name, decoded(PICTURES[name])] as const,
    );
    // None that fails while another is waited for is without a hearer.
    for (const [, coming] of files) coming.catch(() => undefined);
    await this.programsMade();
    for (const [name, coming] of files) {
      const bitmap = await coming;
      await this.picture(name, bitmap);
      bitmap.close();
    }
    this.plain = gl.createVertexArray();
    this.landNet = this.net(...LAND_NET, 1);
    await turn();
    this.slideNet = this.net(...SLIDE_NET, 1 / SLIDE_NET[1]);
    for (const world of WORLDS) {
      const place = { world, seed: 0, go: 0, at: 0, roll: 0 };
      const through = {
        press: 0.2,
        open: 0.3,
        shine: 1,
        push: [1, 0],
        before: UNMOVED,
        after: UNMOVED,
        drag: NO_DRAG,
      } as const;
      this.draw(96, 54, {
        from: place,
        to: place,
        through,
        glass: null,
        dim: 1,
        grain: 0,
        calm: 0,
        bright: 0,
      });
      await turn();
    }
    if (this.lost) throw new Error('the graphics chip was taken away');
  }

  private async programsMade(): Promise<void> {
    const { gl } = this;
    const together = gl.getExtension('KHR_parallel_shader_compile');
    const making = (Object.keys(PROGRAMS) as Name[]).map((name) => {
      const program = gl.createProgram();
      const parts = PROGRAMS[name].map((source, i) => {
        const shader = gl.createShader(i === 0 ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER);
        if (!shader) throw new Error('no shader');
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        return shader;
      });
      gl.linkProgram(program);
      return { name, program, parts };
    });
    for (const { name, program, parts } of making) {
      while (together && !this.lost && !gl.getProgramParameter(program, together.COMPLETION_STATUS_KHR))
        await turn();
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(
          [name, gl.getProgramInfoLog(program), ...parts.map((one) => gl.getShaderInfoLog(one))].join(' '),
        );
      for (const shader of parts) gl.deleteShader(shader);
      const known = new Map<string, WebGLUniformLocation | null>();
      this.programs.set(name, {
        program,
        at: (uniform) => {
          let place = known.get(uniform);
          if (place === undefined) known.set(uniform, (place = gl.getUniformLocation(program, uniform)));
          return place;
        },
      });
    }
  }

  /** How a texture is read: smooth at every size; `round`, its far edge meets its near one. */
  private smooth(round = false): void {
    const { gl } = this;
    const wrap = round ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  }

  /** Sent to the chip strip after strip: a large one whole holds the page for more than half a frame. */
  private async picture(name: Picture, bitmap: ImageBitmap): Promise<void> {
    const { gl } = this;
    const { width, height } = bitmap;
    const texture = gl.createTexture();
    const [inside, format] = GREY.includes(name) ? [gl.R8, gl.RED] : [gl.RGBA8, gl.RGBA];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, inside, width, height);
    this.smooth(ROUND.includes(name));
    // The land is seen along itself: without this it is a blur.
    const aslant = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aslant) gl.texParameterf(gl.TEXTURE_2D, aslant.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    const rows = Math.ceil(STRIP / width);
    for (let y = 0; y < height; y += rows) {
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
      const high = Math.min(rows, height - y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, high, format, gl.UNSIGNED_BYTE, bitmap);
      await turn();
    }
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.pictures.set(name, texture);
    await turn();
  }

  /** A net of squares: each knot its place across, 0 to 1, and its row times `step`. */
  private net(across: number, along: number, step: number): Net {
    const { gl } = this;
    const knots = new Float32Array((across + 1) * (along + 1) * 2);
    const order = new Uint16Array(across * along * 6);
    // Number by number: a small array for each of the land's 42,000 squares held the page for 50 ms.
    let k = 0;
    for (let j = 0; j <= along; j++)
      for (let i = 0; i <= across; i++) {
        knots[k++] = i / across;
        knots[k++] = j * step;
      }
    k = 0;
    for (let j = 0; j < along; j++)
      for (let i = 0; i < across; i++) {
        const a = j * (across + 1) + i;
        const under = a + across + 1;
        order[k++] = a;
        order[k++] = a + 1;
        order[k++] = under;
        order[k++] = a + 1;
        order[k++] = under + 1;
        order[k++] = under;
      }
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, knots, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { array, many: order.length };
  }

  /** The slide that leaves in a Big moment, taken once before it does; none once it is over. */
  take(slide: CanvasImageSource | null, w = 0, h = 0): void {
    const { gl } = this;
    if (this.slide) gl.deleteTexture(this.slide);
    this.slide = null;
    const paper = slide && document.createElement('canvas').getContext('2d');
    if (!paper) return;
    // No larger than the worlds are drawn: it is seen from afar.
    const small = Math.min(1, Math.sqrt(WORLD_PIXELS / (w * h)));
    paper.canvas.width = Math.max(1, Math.round(w * small));
    paper.canvas.height = Math.max(1, Math.round(h * small));
    paper.drawImage(slide, 0, 0, paper.canvas.width, paper.canvas.height);
    this.slide = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.slide);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, paper.canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.smooth();
    paper.canvas.width = paper.canvas.height = 0;
  }

  private target(w: number, h: number): Target {
    const { gl } = this;
    const key = `${String(w)}x${String(h)}`;
    const known = this.targets.get(key);
    if (known) {
      // The last used last.
      this.targets.delete(key);
      this.targets.set(key, known);
      return known;
    }
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
    const one = (): Drawn => {
      const colour = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, colour);
      gl.texStorage2D(gl.TEXTURE_2D, levels, this.deep ? gl.R11F_G11F_B10F : gl.RGBA8, w, h);
      this.smooth();
      const frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      return { frame, colour };
    };
    const target: Target = { frames: [one(), one()], depth };
    this.targets.set(key, target);
    for (const [old, gone] of this.targets) {
      if (this.targets.size <= SIZES) break;
      for (const { frame, colour } of gone.frames) {
        gl.deleteFramebuffer(frame);
        gl.deleteTexture(colour);
      }
      gl.deleteRenderbuffer(gone.depth);
      this.targets.delete(old);
    }
    return target;
  }

  private use(name: Name): Program {
    const known = this.programs.get(name);
    if (!known) throw new Error(`no program ${name}`);
    this.gl.useProgram(known.program);
    return known;
  }
  private give({ at }: Program, name: string, where: number, texture: WebGLTexture | undefined): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + where);
    gl.bindTexture(gl.TEXTURE_2D, texture ?? null);
    gl.uniform1i(at(name), where);
  }
  private tell({ at }: Program, place: Look, aspect: number, h: number): void {
    const { gl } = this;
    gl.uniform1f(at('uAspect'), aspect);
    gl.uniform1f(at('uGo'), place.go);
    gl.uniform1f(at('uAt'), place.at);
    gl.uniform1f(at('uSeed'), place.seed);
    gl.uniform1f(at('uRoll'), place.roll);
    gl.uniform1f(at('uPixel'), 1 / h);
    gl.uniform3f(at('uFlung'), ...place.flung);
  }

  /** Clouds: a sea of them, or a ring of them within the rolled-up land. */
  private cards(place: Look, aspect: number, h: number, ring: boolean): void {
    const { gl } = this;
    const p = this.use('cards');
    const [many, gap, pace] = ring ? [44, 0.115, 0.115] : [64, 0.145, 0.3];
    this.tell(p, place, aspect, h);
    gl.uniform1i(p.at('uRing'), ring ? 1 : 0);
    gl.uniform1f(p.at('uMany'), many);
    gl.uniform1f(p.at('uGap'), gap);
    gl.uniform1f(p.at('uFirst'), Math.floor((place.go * pace) / gap));
    this.give(p, 'uCards', 0, this.pictures.get('clouds'));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (ring) gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.bindVertexArray(this.plain);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
  }

  private rolledLand(p: Program, place: Look, aspect: number, h: number): void {
    const { gl } = this;
    // The light at its far end.
    gl.clearColor(1.35, 1.05, 0.7, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(p.at('uNet'), LAND_NET[0], LAND_LONG / LAND_NET[1]);
    this.give(p, 'uLand', 0, this.pictures.get('land'));
    this.give(p, 'uUnder', 1, this.pictures.get('under'));
    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.landNet?.array ?? null);
    gl.drawElements(gl.TRIANGLES, this.landNet?.many ?? 0, gl.UNSIGNED_SHORT, 0);
    this.cards(place, aspect, h, true);
  }

  /** What a world is drawn with beside what every one is told. */
  private own(p: Program, { world, at, go }: Place, bright: number): void {
    const { gl, pictures } = this;
    if (world === 'earth') {
      const far = at * at * (3 - 2 * at);
      const size = 1.5 * (0.27 / 1.5) ** far;
      gl.uniform4f(p.at('uBall'), 0.12 + 0.52 * far, -1.52 + 1.36 * far, size, 0.7 - go * 0.0009);
      gl.uniform3f(p.at('uSun'), ...SUN_ON_EARTH);
      this.give(p, 'uDay', 0, pictures.get('day'));
      this.give(p, 'uMore', 1, pictures.get('more'));
      this.give(p, 'uGalaxy', 2, pictures.get('galaxy'));
      gl.uniform1f(p.at('uBright'), bright);
    } else if (world === 'giant') {
      gl.uniform3f(p.at('uSun'), ...SUN_ON_GIANT);
      this.give(p, 'uGround', 0, pictures.get('giant'));
    } else if (world === 'folded') this.give(p, 'uPeaks', 0, pictures.get('mountains'));
    else if (world === 'drop') {
      this.give(p, 'uGalaxy', 0, pictures.get('galaxy'));
      gl.uniform1f(p.at('uBright'), bright);
    } else if (world === 'rest') this.give(p, 'uRest', 0, pictures.get('rest'));
  }

  private world(on: Drawn, place: Look, w: number, h: number, bright: number): void {
    const { gl } = this;
    const aspect = w / h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, on.frame);
    gl.viewport(0, 0, w, h);
    const p = this.use(place.world);
    this.tell(p, place, aspect, h);
    if (place.world === 'land') this.rolledLand(p, place, aspect, h);
    else {
      this.own(p, place, bright);
      gl.bindVertexArray(this.plain);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (place.world === 'clouds') this.cards(place, aspect, h, false);
    }
    if (place.sheet) this.sheet(place.sheet, aspect);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, on.colour);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  private sheet(sheet: Sheet, aspect: number): void {
    const { gl, slideNet, slide } = this;
    if (!slide || !slideNet || sheet.show <= 0) return;
    const p = this.use('sheet');
    gl.uniform1f(p.at('uAspect'), aspect);
    gl.uniform1f(p.at('uAway'), sheet.bend);
    gl.uniform4f(p.at('uPose'), sheet.x, sheet.y, sheet.away, sheet.lean);
    gl.uniform1f(p.at('uShow'), sheet.show);
    this.give(p, 'uSlide', 0, slide);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(slideNet.array);
    gl.drawElements(gl.TRIANGLES, slideNet.many, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
  }

  /** Draws a view in the upper left `w` x `h` of its canvas; false where it cannot any more. */
  draw(w: number, h: number, view: View): boolean {
    const { gl, canvas } = this;
    if (this.lost || gl.isContextLost()) return false;
    if (canvas.width < w || canvas.height < h) {
      canvas.width = Math.max(canvas.width, w);
      canvas.height = Math.max(canvas.height, h);
    }
    const small = Math.min(1, Math.sqrt(WORLD_PIXELS / (w * h)));
    const wide = Math.max(2, Math.round(w * small));
    const high = Math.max(2, Math.round(h * small));
    const { through } = view;
    const drag = through?.drag ?? NO_DRAG;
    const to = through && through.open > 0 ? view.to : null;
    const seen = (i: 0 | 1, place: Place, flung: Flung) => {
      const size = Math.hypot(drag[i * 2] ?? 0, drag[i * 2 + 1] ?? 0) > FLIES ? FLYING : to ? 0.8 : 1;
      const [ww, hh] = [Math.max(2, Math.round(wide * size)), Math.max(2, Math.round(high * size))];
      const on = this.target(ww, hh).frames[i];
      this.world(on, { ...place, flung }, ww, hh, view.bright);
      // A blur is as wide on every size of screen.
      return { colour: on.colour, base: Math.log2(hh / 900) };
    };
    const from = seen(0, view.from, through?.before ?? UNMOVED);
    const next = to ? seen(1, to, through?.after ?? UNMOVED) : from;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, canvas.height - h, w, h);
    const p = this.use('lens');
    this.give(p, 'uFrom', 0, from.colour);
    this.give(p, 'uTo', 1, next.colour);
    gl.uniform1f(p.at('uAspect'), w / h);
    gl.uniform1f(p.at('uPixel'), 1 / h);
    gl.uniform2f(p.at('uBase'), from.base, next.base);
    gl.uniform1f(p.at('uGrain'), view.grain);
    gl.uniform1f(p.at('uDim'), view.dim);
    gl.uniform1f(p.at('uCalm'), view.calm);
    gl.uniform1f(p.at('uBright'), view.bright);
    gl.uniform3f(p.at('uThrow'), through?.press ?? 0, to && through ? through.open : 0, through?.shine ?? 0);
    gl.uniform2f(p.at('uPush'), ...(through?.push ?? ([0, 0] as const)));
    gl.uniform4f(p.at('uDrag'), ...drag);
    const moves = Math.max(...drag.map(Math.abs), Math.abs(through?.press ?? 0) * 0.05);
    gl.uniform1i(p.at('uTaps'), moves > 0.003 ? 7 : 1);
    const { glass } = view;
    gl.uniform3f(p.at('uGlass'), glass?.halfWide ?? 0, glass?.round ?? 0, glass?.up ?? 0);
    gl.uniform1f(p.at('uShare'), glass?.share ?? 0);
    gl.uniform1f(p.at('uHere'), glass?.here ?? 0);
    gl.uniform3f(p.at('uRimInk'), ...(glass?.ink ?? ([1, 1, 1] as const)));
    gl.bindVertexArray(this.plain);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    return true;
  }

  dispose(): void {
    this.lost = true;
    leaveThenRelease(null, () => {
      this.gl.getExtension('WEBGL_lose_context')?.loseContext();
      this.canvas.width = this.canvas.height = 0;
    });
  }
}

let engine: Engine | null = null;
let coming: Promise<boolean> | null = null;
let holders = 0;
let lostHeard = (): void => undefined;
/** From now on `heard` is told each time that the chip takes the worlds away (its driver began anew). */
export const hearUniversesLost = (heard: () => void): void => {
  lostHeard = heard;
};
/** Which making of the engine is the last asked for: an older one that comes later is let go at once. */
let asked = 0;

/** Makes the worlds ready to be drawn; whether they can be. Every call is ended with `letGoUniverses`. */
export function holdUniverses(): Promise<boolean> {
  holders++;
  if (engine?.lost) engine = coming = null;
  coming ??= (async (mine) => {
    // Where there is none at all, nothing has failed: the stills are what is shown there.
    if (typeof WebGL2RenderingContext === 'undefined') return false;
    let made: Engine | null = null;
    try {
      made = new Engine();
      await made.ready();
      if (mine === asked) {
        engine = made;
        return true;
      }
      made.dispose();
    } catch (error) {
      // Its stills are shown instead, and the log says why: nobody would know otherwise.
      reportAnimation('universes', error);
      made?.dispose();
    }
    return false;
  })(++asked);
  return coming;
}
export function letGoUniverses(): void {
  if (--holders > 0) return;
  engine?.dispose();
  engine = coming = null;
  asked++;
}

/** Draws a view and gives the canvas it is on, in its upper left; null where only a still can be drawn. */
export const drawUniverses = (w: number, h: number, view: View): HTMLCanvasElement | null =>
  engine?.draw(w, h, view) ? engine.canvas : null;

/** The slide that leaves in a Big moment, `w` x `h` large, for its sheet; null once it is over. */
export const takeSlide = (slide: CanvasImageSource | null, w?: number, h?: number): void =>
  engine?.take(slide, w, h);
