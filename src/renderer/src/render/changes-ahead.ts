import { lookOf } from '../../../shared/audience-timer';
import { MAX_EFFECT_POWER_PREFERENCE } from '../../../shared/capability-profile';
import { isHallMove } from '../../../shared/hall-moves';
import { CHIP_CHANGES, type ChipChange } from '../../../shared/phase2-transition-registry';
import type { Size } from '../../../shared/scaling';
import { digitsOf } from '../../../shared/timer-look';
import { zeroAt } from '../../../shared/timers';
import { getCurrentEngineState } from '../engine/engine-store';
import { engineNow } from './clock';
import { sizeCanvas } from './gpu-release';
import { HALL_MOVE_SHADERS, HALL_MOVE_VERTEX } from './hall-move-shaders';
import { createHallMoveBackend } from './hall-moves';
import type { OutputEffectBackend } from './output-effect-session';
import type { Ahead, Left } from './when-still';
import {
  askProgram,
  createWhirlwindBackend31,
  type Parts,
  WHIRLWIND_PROGRAMS31,
  whirlwindPiecesFor31,
} from './whirlwind31';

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

/** Beside a countdown: this long after its figure turned, and this long before it turns again; never in its last minute. */
const AFTER_MS = 300;
const BEFORE_MS = 400;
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
  const backends = new Map<Make, OutputEffectBackend>();
  const canvas = () => {
    const made = doc.createElement('canvas');
    sizeCanvas(made, size.width, size.height);
    return made;
  };

  /** These programs, made beside the page. */
  function* programs(all: readonly (readonly [vertex: string, fragment: string])[]): Parts<void> {
    if (!gl) {
      gl = canvas().getContext('webgl2', { powerPreference: MAX_EFFECT_POWER_PREFERENCE });
      if (!gl) throw new Error('No surface for the slide changes');
      yield;
    }
    const beside = gl.getExtension('KHR_parallel_shader_compile');
    for (const [vertex, fragment] of all) {
      const program = askProgram(gl, vertex, fragment);
      for (let turn = 0; beside && turn < TURNS; turn++) {
        yield;
        if (gl.getProgramParameter(program, beside.COMPLETION_STATUS_KHR) === true) break;
      }
      // Asked how it went, the browser keeps it.
      gl.getProgramParameter(program, gl.LINK_STATUS);
    }
    yield;
  }

  function* drawn(kind: ChipChange): Parts<void> {
    let make = makeGl;
    if (isHallMove(kind)) {
      make = createHallMoveBackend;
      yield* programs([[HALL_MOVE_VERTEX, HALL_MOVE_SHADERS[kind]]]);
    } else if (kind === 'whirlwind') {
      make = createWhirlwindBackend31;
      yield* whirlwindPiecesFor31(size.width / size.height);
      yield* programs(Object.values(WHIRLWIND_PROGRAMS31));
    }
    let backend = backends.get(make);
    if (!backend) {
      const on = canvas();
      if (make === makeGl) {
        // Its surface in a turn of its own: three.js draws on the one that is there.
        on.getContext('webgl2', {
          alpha: true,
          antialias: false,
          powerPreference: MAX_EFFECT_POWER_PREFERENCE,
        });
        yield;
      }
      backend = make(on);
      backends.set(make, backend);
      yield;
    }
    const shader = kind.replace('gl-', '');
    for (let turn = 0; turn < TURNS && backend.ready?.(shader) === false; turn++) yield;
    const slide = canvas();
    backend.draw(shader, {
      progress: 0.5,
      size,
      outgoing: slide,
      incoming: slide,
      outgoingBackground: slide,
      incomingBackground: slide,
    });
  }

  let kind: ChipChange | undefined;
  function* inTurn(): Parts<void> {
    while ((kind = used().find((one) => left.has(one)) ?? left.values().next().value)) {
      yield* drawn(kind);
      left.delete(kind);
      yield;
    }
  }
  let work = inTurn();
  let steppedIn: number | null = null;
  return {
    pauseMs: PAUSE_MS,
    turn() {
      const second = standingSecond(engineNow());
      if (typeof second === 'string') return second;
      if (second !== null && second === steppedIn) return 'more';
      steppedIn = second;
      try {
        if (work.next().done !== true) return 'more';
      } catch {
        // One that cannot be drawn here is not asked for again: as it is wanted, that slide fades.
        if (kind) left.delete(kind);
        work = inTurn();
      }
      return left.size > 0 ? 'more' : 'none';
    },
    // The show moves again: another time from the change it had come to, most of which goes by at once then.
    rest() {
      work = inTurn();
      for (const backend of backends.values()) backend.dispose();
      backends.clear();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      gl = null;
    },
  };
}
