import { spawnSync } from 'node:child_process';
import { framesFrom, type Frame } from './av-sync';

export interface PhaseTimes {
  steady: number;
  change: number;
  settled: number;
}

export interface WallTimes {
  since: number;
  steadyAt: number;
  changedAt: number;
  settledAt: number;
  soundStart: number;
}

export function measurementWindows(phases: PhaseTimes, wall: WallTimes) {
  const fileTime = (at: number) => wall.soundStart + (at - wall.since) / 1000;
  const wallWindows = [
    {
      why: 'no sound delay',
      trail: 0,
      from: fileTime(wall.steadyAt) + 0.5,
      to: fileTime(wall.changedAt) - 1.5,
    },
    {
      why: 'sound delay +200 ms',
      trail: 0.2,
      from: fileTime(wall.settledAt) + 0.5,
      to: Number.POSITIVE_INFINITY,
    },
  ];
  const windows = [
    { why: 'no sound delay', trail: 0, from: phases.steady + 0.5, to: phases.change - 1.5 },
    { why: 'sound delay +200 ms', trail: 0.2, from: phases.settled + 0.5, to: Number.POSITIVE_INFINITY },
  ];
  return { wallWindows, windows };
}

export const PHASE_LEVEL = { before: 32, steady: 96, change: 160, settled: 224 } as const;

/** The first encoded frame carrying each phase, on the recording's own PTS clock. */
export function phaseTimes(frames: readonly Frame[]): PhaseTimes {
  const first = (phase: 'steady' | 'change' | 'settled') => {
    const frame = frames.find((f) => Math.abs(f.luma - PHASE_LEVEL[phase]) < 20);
    if (!frame) throw new Error(`The recording has no ${phase} phase marker`);
    return frame.t;
  };
  const times = { steady: first('steady'), change: first('change'), settled: first('settled') };
  if (!(times.steady < times.change && times.change < times.settled))
    throw new Error('The recorded phase markers are out of order');
  return times;
}

export function readPhaseTimes(ffmpeg: string, file: string): PhaseTimes {
  const read = spawnSync(
    ffmpeg,
    [
      '-hide_banner',
      '-nostdin',
      '-copyts',
      '-i',
      file,
      '-an',
      '-vf',
      'crop=16:16:0:0,scale=1:1,format=gray,showinfo',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000, windowsHide: true },
  );
  if (read.status !== 0) throw new Error('The recording’s phase markers could not be read back');
  return phaseTimes(framesFrom(read.stderr));
}
