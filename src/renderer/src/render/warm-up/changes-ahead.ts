import { lookOf } from '../../../../shared/messages-and-timers/audience-timer';
import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../shared/screens/capability-profile';
import { isHallMove } from '../../../../shared/slides/hall-moves';
import { CHIP_CHANGES, type ChipChange } from '../../../../shared/decks/phase2-transition-registry';
import type { Size } from '../../../../shared/screens/scaling';
import { digitsOf } from '../../../../shared/messages-and-timers/timer-look';
import { zeroAt } from '../../../../shared/messages-and-timers/timers';
import { getCurrentEngineState } from '../../engine/engine-store';
import { engineNow } from '../timer/clock';
import { sizeCanvas } from '../lower-third/max/gpu-release';
import { HALL_MOVE_SHADERS, HALL_MOVE_VERTEX } from '../transition/hall-move-shaders';
import type { OutputEffectBackend } from '../transition/big-moments/output-effect-session';
import { pointedNow } from './pointed';
import type { Ahead, Left } from './when-still';
import {
  askProgram,
  type Parts,
  WHIRLWIND_PROGRAMS31,
  whirlwindPiecesFor31,
} from '../transition/big-moments/whirlwind';

/*
 * Each slide change that a graphics chip draws, drawn once for nobody to see while the show stands still (when-still.ts).
 * A chip makes such a drawing at its first time, 90 to 200 ms for one, and the hall stood for as long at the first slide
 * that came on with it (measured, M-series Mac; once for each on a computer, which keeps them, and again when one is
 * drawn otherwise). So each is asked for, made beside the page, and drawn only once it is there: a few milliseconds a
 * turn, one after another, first those that the slides now open come on with.
 */

/** Small: what the chip makes does not depend on the size. */
const HEIGHT = 270;
const PAUSE_MS = 100;
/** So many turns at most it is waited for; a chip that never says so is let make the rest as it draws. */
const TURNS = 60;

/**
 * Beside a countdown: this long after a second began, for its figure is drawn up to 250 ms late (AudienceTimer.tsx), and
 * this long before the next one; never in its last minute.
 */
const AFTER_MS = 450;
const BEFORE_MS = 200;
const LAST_MS = 60_000;
/**
 * The second in which the figure of the countdown that is up stands still now, for one step at the most; null: none is
 * up. A plain one turns once a second, and a sabha most often begins with one; a drawn one, or any other timer, is
 * waited for.
 */
function standingSecond(now: number): number | Left | null {
  const state = getCurrentEngineState();
  const up = state?.layers.timer ?? state?.layers.slide?.timer;
  if (!up) return null;
  const timer = state?.timers.find((one) => one.id === up.timerId);
  const left = timer ? (zeroAt(timer, now) ?? now) - now : 0;
  if (!timer || left < LAST_MS || digitsOf(lookOf(timer)) !== 'letters') return 'later';
  const turns = left % 1000;
  return turns >= BEFORE_MS && turns <= 1000 - AFTER_MS ? Math.floor(left / 1000) : 'more';
}

type Make = (canvas: HTMLCanvasElement) => OutputEffectBackend;

/** `aspect`: the show's shape. `used`: what the slides now open come on with. `makeGl`: what draws the "gl-" ones. */
export function changesAhead(
  aspect: number,
  used: () => readonly ChipChange[],
  makeGl: Make,
  doc: Document = document,
): Ahead {
  const size: Size = { width: Math.max(1, Math.round(HEIGHT * aspect)), height: HEIGHT };
  const left = new Set<ChipChange>(CHIP_CHANGES);
  let gl: WebGL2RenderingContext | null = null;
  let three: OutputEffectBackend | null = null;
  const canvas = () => {
    const made = doc.createElement('canvas');
    sizeCanvas(made, size.width, size.height);
    return made;
  };

  /**
   * This program, made beside the page and drawn once, on the one surface that it was asked for on: asked for again on
   * another, the page may wait for it again.
   */
  function* program(vertex: string, fragment: string): Parts<void> {
    if (!gl) {
      gl = canvas().getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        powerPreference: MAX_EFFECT_POWER_PREFERENCE,
      });
      if (!gl) throw new Error('No surface for the slide changes');
      // A picture of one point stands for the slides.
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.generateMipmap(gl.TEXTURE_2D);
      yield;
    }
    const beside = gl.getExtension('KHR_parallel_shader_compile');
    const made = askProgram(gl, vertex, fragment);
    for (let turn = 0; beside && turn < TURNS; turn++) {
      yield;
      if (gl.getProgramParameter(made, beside.COMPLETION_STATUS_KHR) === true) break;
    }
    // Asked how it went, the browser keeps it.
    if (gl.getProgramParameter(made, gl.LINK_STATUS) !== true)
      throw new Error('Slide change drawing unavailable');
    gl.useProgram(made);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteProgram(made);
    yield;
  }

  /** What three.js draws, on a surface of its own as well. */
  function* byThree(shader: string): Parts<void> {
    if (!three) {
      const on = canvas();
      // Its surface in a turn of its own: three.js draws on the one that is there.
      on.getContext('webgl2', {
        alpha: true,
        antialias: false,
        powerPreference: MAX_EFFECT_POWER_PREFERENCE,
      });
      yield;
      three = makeGl(on);
      yield;
    }
    for (let turn = 0; turn < TURNS && three.ready?.(shader) === false; turn++) yield;
    const slide = canvas();
    three.draw(shader, { progress: 0.5, size, outgoing: slide, incoming: slide });
  }

  function* drawn(kind: ChipChange): Parts<void> {
    if (isHallMove(kind)) yield* program(HALL_MOVE_VERTEX, HALL_MOVE_SHADERS[kind]);
    else if (kind === 'whirlwind') {
      yield* whirlwindPiecesFor31(size.width / size.height);
      for (const [vertex, fragment] of Object.values(WHIRLWIND_PROGRAMS31)) yield* program(vertex, fragment);
    } else yield* byThree(kind.replace('gl-', ''));
  }

  const giveBack = () => {
    three?.dispose();
    three = null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    gl = null;
  };

  const usedLeft = () => used().find((one) => left.has(one));
  let kind: ChipChange | undefined;
  function* inTurn(): Parts<void> {
    // On air a held frame stays for good, a camera's too: there only those that may be wanted soon.
    const other = () => (pointedNow().onAir ? undefined : left.values().next().value);
    while ((kind = usedLeft() ?? other())) {
      yield* drawn(kind);
      left.delete(kind);
      yield;
    }
  }
  let work = inTurn();
  let steppedIn: number | null = null;
  return {
    chip: true,
    pauseMs: PAUSE_MS,
    // A saved lower third goes up by one press; a change that no open slide has is not wanted before one has it.
    last: () => usedLeft() === undefined,
    turn() {
      const second = standingSecond(engineNow());
      if (typeof second === 'string') return second;
      if (second !== null && second === steppedIn) return 'more';
      steppedIn = second;
      try {
        if (work.next().done !== true) return 'more';
        work = inTurn();
        // Some are left on air alone: they are made once it is over.
        return left.size > 0 ? 'later' : 'none';
      } catch {
        // One that cannot be drawn here is not asked for again: as it is wanted, that slide fades.
        if (kind) left.delete(kind);
        work = inTurn();
      }
      return left.size > 0 ? 'more' : 'none';
    },
    /*
     * The show moves again: another time from the change it had come to. What it draws on is given back once all are
     * there and the show stands still: that alone holds every page's frames, two or three, and a Next was just pressed.
     */
    rest() {
      work = inTurn();
      if (left.size === 0) giveBack();
    },
    end: giveBack,
  };
}
