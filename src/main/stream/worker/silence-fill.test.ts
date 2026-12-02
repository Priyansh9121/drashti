import { describe, expect, it } from 'vitest';
import { STREAM_SOUND_QUIET_MS } from '../../../shared/stream';
import { SilenceFill } from './silence-fill';

/** What the encoder's process runs, in the order it runs it: its silence tick, or sound taken from its port. */
type Step = { tick: number } | { sound: number };

/**
 * The silence the encoder writes (ms, each time it writes some) for `steps`, as pipeline.ts fillSilence does: sound
 * taken sets the last sound's time; silence written counts as sound from its tick on.
 */
function silenceWritten(steps: Step[]): number[] {
  const fill = new SilenceFill();
  let lastAudioAt = 0;
  const written: number[] = [];
  for (const step of steps) {
    if ('sound' in step) {
      lastAudioAt = step.sound;
      continue;
    }
    const ms = fill.due(step.tick, lastAudioAt);
    if (ms > 0) {
      written.push(ms);
      lastAudioAt = step.tick;
    }
  }
  return written;
}

/** Ticks every 50 ms and sound every 10 ms (one 'balanced' render) over [from, to), in time order, ticks first. */
function running(from: number, to: number, sound = true): Step[] {
  const steps: Step[] = [];
  for (let t = from; t < to; t += 10) {
    if ((t - from) % 50 === 0) steps.push({ tick: t });
    if (sound) steps.push({ sound: t });
  }
  return steps;
}

describe("the stream encoder's silence keeps time only while there is no sound (pipeline.ts fillSilence)", () => {
  it('writes none while the sound comes', () => {
    expect(silenceWritten(running(0, 2000))).toEqual([]);
  });

  it('writes the whole quiet stretch once the sound has been gone 300 ms, and again for every 300 ms after', () => {
    expect(STREAM_SOUND_QUIET_MS).toBe(300);
    // The last sound is taken at 990: the tick at 1300 writes 310 ms, then 1600 and 1900 write 300 each.
    expect(silenceWritten([...running(0, 1000), ...running(1000, 2000, false)])).toEqual([310, 300, 300]);
  });

  it("writes none for sound that waited in its port while the encoder's own process was not run (S5 retry, run 46839043276)", () => {
    // The retry's third crossfade, +1786 ms: both sounds as heard in the stream's recording fell 453-462 ms behind their
    // clocks at once and stayed there, while the sound page's own players were in step (its sampler passed). The tick
    // is every 50 ms, so a stretch that long was written by a tick at least 100 ms late: the encoder's process itself
    // was not run for ~453 ms. Node then runs the late tick before the messages that waited: the sound of those 453 ms
    // is taken just after, and comes after that silence in the stream, which therefore runs 453 ms late from then on.
    const steps: Step[] = [
      ...running(0, 1000),
      // Not run from 1000 to 1453: the tick due at 1000 comes first, then the 45 renders that waited.
      { tick: 1453 },
      ...Array.from({ length: 45 }, () => ({ sound: 1453 })),
      ...running(1503, 2500).filter((s) => 'tick' in s),
      ...running(1460, 2500).filter((s) => 'sound' in s),
    ].sort((a, b) => ('tick' in a ? a.tick : a.sound) - ('tick' in b ? b.tick : b.sound));
    expect(silenceWritten(steps)).toEqual([]);
  });
});
