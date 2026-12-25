import { describe, expect, it } from 'vitest';
import {
  ENCODER_QUIET_MS,
  STALL_REDO_MS,
  encoderStalls,
  stallInFade,
  stallWords,
} from '../../e2e/video-cue/encoder-stalls';
import { QUIET_MS } from '../../../src/main/stream/worker/stall-watch';

/*
 * S5's encoder stalls (tests/e2e/video-cue/encoder-stalls.ts; alpha.28, a-s5cue, held for the owner's yes as it changes what a
 * round counts). video-cue-cost:301 failed once on CI's Windows with "the recording shows 2 crossfades of sounds 0+1,
 * for 3 fades asked" (run 48356645230, try 1): the stream's x264 encoder, on a starved runner, gave nothing for 5.3 s,
 * ending just as round 2's fade began, and the recording lost that fade while the page's sampler heard both sounds in
 * it. A round now counts only if no stall of 2 s or more overlaps its fade; else it is done again, at most twice. The
 * stalls are Drashti's own word, the Stall watch's line in its log. That try's timeline, as recorded, is the one
 * read here. Generated log lines only, in the log's own form (src/main/logs/log.ts: an ISO time in UTC, the level).
 */

/** The Stall watch's encoder line as Drashti's log writes it (stall-watch.ts encoderStall, through the stream's log). */
const encoderLine = (at: string, ms: number, held = 0) =>
  `${at} [warn] [stream] Stall watch${held > 0 ? ` (${String(held)} held back before this)` : ''}: the encoder gave no cluster for ${String(ms)}ms; looks=placeholder cluster=5.3s keyframe=5.2s keyframe-gap=5192ms`;

/** Try 1 of run 48356645230, as recorded: its log's lines about the stream, and its three fades (2 s each). */
const RECORDED = [
  '2026-12-09T18:29:20.101Z [info] [stream] Recording to a file and sending to one place',
  '2026-12-09T18:29:58.900Z [warn] [stream] Stall watch: place 1 try 1: not on air 15.0 s after its FFmpeg started; stage=keyframe',
  encoderLine('2026-12-09T18:30:07.544Z', 5308),
  '2026-12-09T18:30:08.002Z [warn] [stream] More than 1000 frames duplicated',
];
const at = (iso: string) => Date.parse(iso);
const FADES = [
  { round: 1, at: at('2026-12-09T18:29:48.410Z'), durationMs: 2000 },
  { round: 2, at: at('2026-12-09T18:30:06.670Z'), durationMs: 2000 },
  { round: 3, at: at('2026-12-09T18:30:24.930Z'), durationMs: 2000 },
];

describe('the stream encoder’s stalls in S5’s fades (a-s5cue)', () => {
  it('reads each stall the Stall watch said of the encoder from the log, and nothing else of it', () => {
    expect(encoderStalls(RECORDED)).toEqual([
      { from: at('2026-12-09T18:30:07.544Z') - 5308, to: at('2026-12-09T18:30:07.544Z'), ms: 5308 },
    ]);
    // Said again while the window held lines back; a line with no time, or another place's, is not a stall.
    expect(
      encoderStalls([
        encoderLine('2026-12-09T18:31:00.000Z', 6000, 2),
        'Stall watch: the encoder gave no cluster for 9000ms',
        '2026-12-09T18:31:30.000Z [warn] [stream] Stall watch: place 1: nothing more sent for 7000ms',
      ]),
    ).toEqual([
      { from: at('2026-12-09T18:31:00.000Z') - 6000, to: at('2026-12-09T18:31:00.000Z'), ms: 6000 },
    ]);
  });

  it('the recorded try: round 2’s fade began 0.9 s before the stall ended, so round 2 is done again; 1 and 3 count', () => {
    const stalls = encoderStalls(RECORDED);
    expect(FADES.map((fade) => stallInFade(stalls, fade)?.ms ?? null)).toEqual([null, 5308, null]);
    const [, second] = FADES;
    const stall = second ? stallInFade(stalls, second) : null;
    if (!second || !stall) throw new Error('no stall in round 2');
    expect(stallWords(stall, second)).toBe(
      'the stream’s encoder gave no output for 5308 ms, from 4.4 s before the fade began to 0.9 s into it',
    );
  });

  it('a stall counts only where it overlaps the fade, and only from 2 s', () => {
    const fade = { at: 100_000, durationMs: 2000 };
    const stall = (from: number, to: number) => ({ from, to, ms: to - from });
    // Ended as the fade began, or began as it ended: not in it.
    expect(stallInFade([stall(90_000, 100_000)], fade)).toBeNull();
    expect(stallInFade([stall(102_000, 108_000)], fade)).toBeNull();
    // Over any part of it, from 2 s long: in it.
    expect(stallInFade([stall(94_000, 100_001)], fade)?.ms).toBe(6001);
    expect(stallInFade([stall(101_900, 103_900)], fade)?.ms).toBe(STALL_REDO_MS);
    // Shorter than 2 s, even wholly inside it: the round counts.
    expect(stallInFade([stall(100_200, 102_100)], fade)).toBeNull();
    // A fade with no stall never counts as stalled, however its recording reads (a short fade is the test's to say).
    expect(stallInFade([], fade)).toBeNull();
  });

  it('waits for the Stall watch’s own quiet: the line comes only once the encoder has given nothing that long', () => {
    expect(ENCODER_QUIET_MS).toBe(QUIET_MS);
  });
});
