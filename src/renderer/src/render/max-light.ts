import diyaFlameIn from './max/diya-flame/in.webm?url';
import diyaFlameLoop from './max/diya-flame/loop.webm?url';
import diyaFlameOut from './max/diya-flame/out.webm?url';
import goldenLotusIn from './max/golden-lotus/in.webm?url';
import goldenLotusLoop from './max/golden-lotus/loop.webm?url';
import goldenLotusOut from './max/golden-lotus/out.webm?url';
import glassRibbonIn from './max/glass-ribbon/in.webm?url';
import glassRibbonLoop from './max/glass-ribbon/loop.webm?url';
import glassRibbonOut from './max/glass-ribbon/out.webm?url';
import emberGatherIn from './max/ember-gather/in.webm?url';
import emberGatherLoop from './max/ember-gather/loop.webm?url';
import emberGatherOut from './max/ember-gather/out.webm?url';
import lightRaysIn from './max/light-rays/in.webm?url';
import lightRaysLoop from './max/light-rays/loop.webm?url';
import lightRaysOut from './max/light-rays/out.webm?url';
import goldenStreakIn from './max/golden-streak/in.webm?url';
import goldenStreakLoop from './max/golden-streak/loop.webm?url';
import goldenStreakOut from './max/golden-streak/out.webm?url';
import { MAX_LIGHTS, type MaxLightId } from '../../../shared/lower-third-max';

/**
 * A Max lower third's light (alpha.28): three clips rendered in Blender (tools/lt-blender/), VP9 with alpha, laid over
 * its live panel. Which shows, and where in it, comes from the engine's time, as every other part of a lower third
 * does, so every screen, the key and fill, and the stream show the same frame.
 */
export type LightClip = 'in' | 'out' | 'loop';
export const LIGHT_CLIPS: readonly LightClip[] = ['in', 'out', 'loop'];

export const MAX_LIGHT_CLIPS: Record<MaxLightId, Record<LightClip, string>> = {
  'golden-streak': { in: goldenStreakIn, out: goldenStreakOut, loop: goldenStreakLoop },
  'glass-ribbon': { in: glassRibbonIn, out: glassRibbonOut, loop: glassRibbonLoop },
  'ember-gather': { in: emberGatherIn, out: emberGatherOut, loop: emberGatherLoop },
  'light-rays': { in: lightRaysIn, out: lightRaysOut, loop: lightRaysLoop },
  'diya-flame': { in: diyaFlameIn, out: diyaFlameOut, loop: diyaFlameLoop },
  'golden-lotus': { in: goldenLotusIn, out: goldenLotusOut, loop: goldenLotusLoop },
};

/** A clip not ready this long into its part plays its Pro version for the rest of it (the owner, 10 Dec 2026). */
export const LIGHT_READY_MS = 150;

/** Frames a playing clip may drift from the engine's time before it is put back. */
const DRIFT_FRAMES = 3;

/**
 * Show the clip of this part of a lower third (its in, its out, or its loop while still) at `ms` into it, hide the
 * others, and say whether a clip is showing (its flare then hides). Held (a clock a test holds): the clip stands at
 * that frame.
 */
export function paintLight(
  videos: readonly HTMLVideoElement[],
  light: MaxLightId,
  clip: LightClip | null,
  ms: number,
  since: number,
  held: boolean,
): boolean {
  const timing = MAX_LIGHTS[light];
  let showing = false;
  for (const video of videos) {
    const active = video.dataset['ltLightClip'] === clip;
    // Each part of each showing has its own chance to be ready in time.
    const part = `${String(since)}/${clip ?? ''}`;
    if (active && video.readyState < 2 && ms > LIGHT_READY_MS) video.dataset['ltLightMissed'] = part;
    const show = active && video.readyState >= 2 && video.dataset['ltLightMissed'] !== part;
    const opacity = show ? '' : '0';
    if (video.style.opacity !== opacity) video.style.opacity = opacity;
    if (!show) {
      if (!video.paused) video.pause();
      continue;
    }
    showing = true;
    const fps = clip === 'loop' ? timing.loopFps : timing.fps;
    const length = (clip === 'loop' ? timing.loopMs : clip === 'in' ? timing.inMs : timing.outMs) / 1000;
    const want = clip === 'loop' ? (ms / 1000) % length : Math.min(ms / 1000, length);
    let drift = Math.abs(video.currentTime - want);
    if (clip === 'loop') drift = Math.min(drift, length - drift);
    if (held || want >= length) {
      if (!video.paused) video.pause();
      if (drift > 0.5 / fps) video.currentTime = want;
    } else if (video.paused) {
      video.currentTime = want;
      void video.play().catch(() => undefined);
    } else if (drift > DRIFT_FRAMES / fps) video.currentTime = want;
  }
  return showing;
}
