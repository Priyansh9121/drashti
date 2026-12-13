/** Both operations are synchronous and release playback resources. Commit also draws the final state. */
export interface MotionHandle {
  commit(): void;
  cancel(): void;
}

export interface MotionController extends MotionHandle {
  /** Commit the previous effect, then start this one in the same call. Never await an animation. */
  replace(start: () => MotionHandle): void;
}

/** One independent decorative surface per controller. No module-global queue or opening side effects. */
export function createMotionController(): MotionController {
  let active: MotionHandle | null = null;
  let generation = 0;
  return {
    replace(start) {
      const mine = ++generation;
      const previous = active;
      active = null;
      previous?.commit();
      // A callback may have superseded this request synchronously.
      if (mine !== generation) return;
      const next = start();
      if (mine === generation) active = next;
      else next.cancel();
    },
    commit() {
      generation++;
      const previous = active;
      active = null;
      previous?.commit();
    },
    cancel() {
      generation++;
      const previous = active;
      active = null;
      previous?.cancel();
    },
  };
}
