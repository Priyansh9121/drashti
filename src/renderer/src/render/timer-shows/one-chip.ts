import { reportAnimation } from '../../ui/panels/render-errors';
import { drawsWithoutChip } from '../lower-third/chipless';
import { leaveThenRelease } from '../lower-third/max/gpu-release';
import { askProgram } from '../transition/big-moments/whirlwind';

/*
 * What the timers that are drawn with the graphics chip share (alpha.32): their programs made beside the page, and one
 * WebGL2 context for a show on a page, however many draw from it, given back with the last that holds it.
 */

/** A drawing with the chip. */
export interface ChipDrawing {
  readonly canvas: HTMLCanvasElement;
  /** The chip was taken away, or it was given back: nothing is drawn with it any more. */
  readonly lost: boolean;
  /** Made ready with its show's pictures. */
  ready(pictures: readonly ImageBitmap[]): Promise<void>;
  dispose(): void;
}

/** The next turn of the page: what is long is done in parts, so that a press is never kept waiting. */
export const turn = (): Promise<void> =>
  new Promise((done) => {
    // eslint-disable-next-line no-restricted-syntax -- between two parts of what is made ahead: it decides no frame
    setTimeout(done, 4);
  });

/** Programs by name, each from its vertex and its fragment code, compiled beside the page where the chip can. */
export async function programsOf<K extends string>(
  gl: WebGL2RenderingContext,
  codes: Readonly<Record<K, readonly [vertex: string, fragment: string]>>,
): Promise<Readonly<Record<K, WebGLProgram>>> {
  const together = gl.getExtension('KHR_parallel_shader_compile');
  const made = {} as Record<K, WebGLProgram>;
  const names = Object.keys(codes) as K[];
  for (const name of names) {
    const [vertex, fragment] = codes[name];
    made[name] = askProgram(gl, vertex, fragment);
  }
  for (const name of names) {
    while (
      together &&
      !gl.isContextLost() &&
      !gl.getProgramParameter(made[name], together.COMPLETION_STATUS_KHR)
    )
      await turn();
    if (!gl.getProgramParameter(made[name], gl.LINK_STATUS))
      throw new Error(`${name} ${gl.getProgramInfoLog(made[name]) ?? ''}`);
  }
  return made;
}

/**
 * Room for a drawing of `w` x `h` in the lower left of a show's canvas, which never gets smaller: LIVE and a screen's card
 * draw the same show in turns, and to set it to another size twice in every frame took this page 3 to 4 ms of it (alpha.33).
 */
export function roomFor(canvas: HTMLCanvasElement, w: number, h: number): void {
  if (canvas.width < w) canvas.width = w;
  if (canvas.height < h) canvas.height = h;
}
/** Lays what was drawn there on the timer's own canvas. */
export const layOn = (ctx: CanvasRenderingContext2D, from: HTMLCanvasElement, w: number, h: number): void => {
  ctx.drawImage(from, 0, from.height - h, w, h, 0, 0, w, h);
};

/** Gives a context back, once what was drawn with it has left the screen. */
export const giveBack = (gl: WebGL2RenderingContext, canvas: HTMLCanvasElement): void => {
  leaveThenRelease(null, () => {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.width = canvas.height = 0;
  });
};

/** One drawing of a show on a page; all but `here` are for its pictures (art.ts); `here` is null where only its still can be shown. */
export function oneChip<T extends ChipDrawing>(
  name: string,
  make: () => T,
): {
  ready: (pictures: readonly ImageBitmap[]) => Promise<void>;
  letGo: () => void;
  lost: () => boolean;
  here: () => T | null;
} {
  let one: T | null = null;
  /** Which making is the last asked for: one that was let go meanwhile is given back at once. */
  let asked = 0;
  return {
    here: () => one,
    lost: () => one?.lost === true,
    ready: async (pictures) => {
      // Where there is no chip, nothing has failed: the still is what is shown there.
      if (drawsWithoutChip() || typeof WebGL2RenderingContext === 'undefined') return;
      const mine = ++asked;
      let made: T | null = null;
      try {
        made = make();
        await made.ready(pictures);
        if (mine === asked) {
          one?.dispose();
          one = made;
        } else made.dispose();
      } catch (error) {
        // Its still is shown instead, and the log says why.
        reportAnimation(name, error);
        made?.dispose();
      }
    },
    letGo: () => {
      asked++;
      one?.dispose();
      one = null;
    },
  };
}
