/** Elapsed transport time is independent of the show clock. It never chooses a frame, cue or animation. */
export interface CameraControlClock {
  now(): number;
  schedule(ms: number, run: () => void): () => void;
}

export const cameraControlClock: CameraControlClock = {
  now: () => performance.now(),
  schedule: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};
