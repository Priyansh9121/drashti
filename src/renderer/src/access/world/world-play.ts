import { capabilityNow, performanceMode, readThisComputer } from '../../render/capability';
import type { WorldMood } from '../AccessWorld';
import clouds from './pictures/clouds.webp';
import land from './pictures/land.webp';
import lights from './pictures/lights.webp';
import { between, momentAt, sunAngle } from './world-day';
import { WorldScene } from './world-scene';
import { ARRIVAL_S, ARRIVAL_SUN, shotOf, type Playing } from './world-shot';

/*
 * When the access page's Earth is drawn, how large and how often (alpha.31). It is quick where the computer is, and
 * quiet where it is not: 60 pictures a second, 30 on battery, 24 while another window is the one in use, half the size
 * and 24 on a slow computer, none while nobody can see it. How large, the graphics chip's own time over a small drawing
 * tells before the first picture is shown; where even the smallest is too much, the still picture under it stays.
 */

/** Pictures a second: at most this many, whatever the screen's own rate. */
const RATE = { full: 60, battery: 30, behind: 24, slow: 24 } as const;
/** Parts of the window's own points it is drawn at, one step down each time it cannot keep up; then the still. */
const SIZES = [1, 0.72, 0.5] as const;
const MOST_POINTS = 2_800_000;
/** The most milliseconds the chip may need for one picture, and for one at the smallest size (24 a second). */
const MOST_MS = { one: 22, smallest: 38 } as const;
/** How slowly the picture leans after the pointer. */
const LEAN_S = 0.9;
const WRONG_S = 1.4;

const picture = async (file: string, width?: number): Promise<ImageBitmap> =>
  createImageBitmap(await (await fetch(file)).blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
    ...(width === undefined ? {} : { resizeWidth: width, resizeQuality: 'medium' as const }),
  });

const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

export interface World {
  mood(mood: WorldMood): void;
  end(): void;
}

/**
 * Begins it in `box`: resolves once its first picture stands on the canvas, or to null where this computer had better
 * keep the still. `light` hears the light of the moment about four times a second (0 night, 1 day; the sun's angle).
 */
export async function beginWorld(
  box: HTMLElement,
  first: WorldMood,
  o: { arrived: () => void; light: (day: number, angle: number) => void; gone: () => boolean },
): Promise<World | null> {
  const profile = performanceMode() === null ? readThisComputer().profile : capabilityNow().profile;
  if (profile === 'minimal') return null;
  const slow = profile === 'light';
  const canvas = document.createElement('canvas');
  const scene = new WorldScene(canvas, !slow);
  try {
    const pictures = await Promise.all([
      picture(land, slow ? 2560 : undefined),
      picture(lights, slow ? 4096 : undefined),
      picture(clouds),
    ]);
    // One a frame: a page in which somebody types never waits for all three.
    for (const [i, name] of (['ground', 'lights', 'weather'] as const).entries()) {
      await frame();
      const bitmap = pictures[i];
      if (bitmap && !o.gone()) scene.lay(name, bitmap);
      bitmap?.close();
    }
    while (!o.gone() && !scene.isMade()) await frame();
    if (o.gone()) {
      scene.release();
      return null;
    }
    scene.layOwn();
    scene.ready();
  } catch (error) {
    scene.release();
    throw error;
  }

  let mood = first;
  const play: Playing = {
    seconds: 0,
    asking: 0,
    wrong: 0,
    arriving: null,
    ended: first === 'still',
    lean: [0, 0],
  };
  const aim: [number, number] = [0, 0];
  let wrongFor = -1;
  let speed = 1;
  let step = slow ? SIZES.length - 1 : 0;
  let asked = 0;
  let last = 0;
  let late = 0;
  let toldAt = 0;
  let over = false;
  let there = false;
  let charging = true;
  void (navigator as { getBattery?: () => Promise<{ charging: boolean; onchargingchange: unknown }> })
    .getBattery?.()
    .then((battery) => {
      const read = () => {
        charging = battery.charging;
      };
      battery.onchargingchange = read;
      read();
    });

  /** The canvas's own size at a step. */
  const sizeAt = (at: number): [number, number] => {
    const { clientWidth: width, clientHeight: height } = box;
    const points = Math.min(
      (SIZES[at] ?? 0.5) * Math.min(window.devicePixelRatio, slow ? 1 : 2),
      Math.sqrt(MOST_POINTS / (width * height)),
    );
    return [Math.round(width * points), Math.round(height * points)];
  };
  const shot = () => shotOf(play, box.clientWidth, box.clientHeight);
  const draw = () => {
    if (box.clientWidth > 0 && box.clientHeight > 0) scene.draw(shot(), ...sizeAt(step));
  };
  /** The first step this computer can keep up with, SIZES.length where there is none. */
  const stepFor = async (): Promise<number> => {
    if (box.clientWidth === 0 || box.clientHeight === 0) return step;
    const [w, h] = sizeAt(SIZES.length - 1);
    let ms = Infinity;
    // The first drawing also makes ready what the chip needs, so it tells nothing by itself.
    for (let i = 0; i < 3 && !o.gone(); i++) ms = Math.min(ms, await scene.time(shot(), w, h));
    const tooSlow = (at: number) => {
      const [wide, tall] = sizeAt(at);
      return (ms * wide * tall) / (w * h) > (at === SIZES.length - 1 ? MOST_MS.smallest : MOST_MS.one);
    };
    let at = step;
    while (at < SIZES.length && tooSlow(at)) at++;
    return at;
  };
  const rate = () =>
    step === SIZES.length - 1
      ? RATE.slow
      : !document.hasFocus()
        ? RATE.behind
        : charging
          ? RATE.full
          : RATE.battery;
  /** Whether anything moves: not once access has ended, nor when the light stands full in the window. */
  const moves = () => !over && !there && !play.ended && !document.hidden;

  const arrive = () => {
    if (there) return;
    there = true;
    o.arrived();
  };
  /** Too slow for a second and a half: one size smaller, and after the smallest the still alone. */
  const keepsUp = (past: number, every: number): boolean => {
    late = past > every * 1.55 ? late + Math.min(past, 200) : Math.max(0, late - past / 2);
    if (late < 1500 || play.arriving) return true;
    late = 0;
    step++;
    if (step < SIZES.length) return true;
    end();
    return false;
  };
  const next = (dt: number) => {
    const ease = (from: number, to: number, seconds: number) =>
      from + (to - from) * (1 - Math.exp(-dt / seconds));
    const asks = mood === 'asking';
    play.asking = ease(play.asking, asks ? 1 : 0, 0.35);
    speed = ease(speed, asks ? 1.8 : 1, 0.6);
    if (wrongFor >= 0) wrongFor = wrongFor + dt > WRONG_S ? -1 : wrongFor + dt;
    play.wrong = wrongFor < 0 ? 0 : between(0, 0.18, wrongFor) * between(WRONG_S, 0.3, wrongFor);
    play.lean = [ease(play.lean[0], aim[0], LEAN_S), ease(play.lean[1], aim[1], LEAN_S)];
    if (play.arriving) play.arriving.s += dt;
    else play.seconds += dt * speed;
  };
  const go = (now: number) => {
    asked = 0;
    if (!moves()) return;
    const every = 1000 / rate();
    const past = now - last;
    if (past >= every - 3) {
      last = now;
      if (!keepsUp(past, every)) return;
      next(Math.min(past / 1000, 0.1));
      draw();
      if (play.arriving && play.arriving.s >= ARRIVAL_S) {
        arrive();
        return;
      }
      if (now - toldAt > 250) {
        toldAt = now;
        const angle = sunAngle(play.seconds);
        if (play.arriving) o.light(1, ARRIVAL_SUN);
        else o.light(2 - 2 * momentAt(angle, 0).stars, angle);
      }
    }
    asked = requestAnimationFrame(go);
  };
  const wake = () => {
    if (asked !== 0 || !moves()) return;
    last = performance.now();
    asked = requestAnimationFrame(go);
  };
  const setMood = (to: WorldMood) => {
    if (to === 'wrong' && mood !== 'wrong') wrongFor = 0;
    if (to === 'right') {
      play.arriving ??= { s: 0, from: sunAngle(play.seconds) };
      // Nothing moves any more, or nobody can see it: he is let in without it.
      if (over || document.hidden) arrive();
    } else {
      play.arriving = null;
      there = false;
    }
    mood = to;
    if (over) return;
    if (play.ended !== (to === 'still')) {
      play.ended = to === 'still';
      draw();
    }
    wake();
  };

  step = await stepFor();
  if (o.gone() || step === SIZES.length) {
    scene.release();
    return null;
  }

  const seen = new AbortController();
  const { signal } = seen;
  const sized = new ResizeObserver(() => {
    if (asked === 0 && !over) draw();
  });
  const press = () => {
    if (play.arriving) arrive();
  };
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) press();
      else wake();
    },
    { signal },
  );
  window.addEventListener('pointerdown', press, { capture: true, signal });
  window.addEventListener('keydown', press, { capture: true, signal });
  window.addEventListener(
    'pointermove',
    (e) => {
      aim[0] = (e.clientX / window.innerWidth) * 2 - 1;
      aim[1] = 1 - (e.clientY / window.innerHeight) * 2;
    },
    { passive: true, signal },
  );
  /** The still stands under it again, and the graphics memory is given back. */
  const end = () => {
    if (over) return;
    over = true;
    cancelAnimationFrame(asked);
    sized.disconnect();
    seen.abort();
    scene.release();
  };
  canvas.addEventListener('webglcontextlost', () => {
    press();
    end();
  });
  draw();
  box.append(canvas);
  sized.observe(box);
  setMood(first);
  return { mood: setMood, end };
}
