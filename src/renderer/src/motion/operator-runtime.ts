/** The approved operator effects share one budget and own only their decorative paint. */
export type OperatorItem =
  | 'M1-01'
  | 'M1-02'
  | 'M1-03'
  | 'M1-04'
  | 'M1-05'
  | 'M1-06'
  | 'M1-07'
  | 'M1-08'
  | 'M1-09'
  | 'M1-10'
  | 'M1-11'
  | 'M1-12'
  | 'D-01'
  | 'D-02';
export type OperatorMode = 'lively' | 'calm' | 'off';
export interface OperatorFacts {
  mode: OperatorMode;
  reduced: boolean;
  opened: boolean;
  chip: boolean;
  visible: boolean;
  sinceShow: number;
  finePointer: boolean;
  recentInput: 'pointer' | 'keyboard' | 'none';
}
export interface OperatorRequest {
  key: object;
  item: OperatorItem;
  durationMs: number;
  delayMs?: number;
  ambient?: boolean;
  pointerOnly?: boolean;
  cause: 'pointer' | 'keyboard' | 'state';
  /**
   * Once started, it plays whole through a show change: the 800 ms quiet window after one refuses its start but never
   * ends it part-way (M1-10's roll, A096: a background clip's engine messages land every few seconds). Off, Reduced,
   * a key, a hidden window and a covered target still end it at once, as they end every effect.
   */
  wholeThroughShow?: boolean;
  safe: () => boolean;
}
export interface OwnedOperatorEffect {
  cancel: () => void;
  finish: () => void;
  visible: () => boolean;
  tick?: (elapsedMs: number) => void;
}
export interface OperatorPort {
  facts: () => OperatorFacts;
  create: (
    request: OperatorRequest,
    mode: Exclude<OperatorMode, 'off'>,
    done: () => void,
  ) => OwnedOperatorEffect;
  timer: (callback: () => void, ms: number) => number;
  clearTimer: (id: number) => void;
  frame: (callback: () => void) => number;
  cancelFrame: (id: number) => void;
  now?: () => number;
}
/** How often the LIVE aura, playing alone, is checked (it is the compositor's to draw meanwhile). */
export const AMBIENT_CHECK_MS = 250;
export function createOperatorRuntime(port: OperatorPort) {
  interface Lease {
    request: OperatorRequest;
    mode: Exclude<OperatorMode, 'off'>;
    effect?: OwnedOperatorEffect;
    timer?: number;
    ended: boolean;
    started: number;
  }
  const active = new Map<object, Lease>();
  const counts = { factoryStarts: 0, timerStarts: 0, frameStarts: 0, peakTransient: 0, peakAmbient: 0 };
  let disposed = false;
  let frame: number | null = null;
  // The LIVE aura alone (the one ambient effect) is the compositor's to play: it is checked on this slow timer, not on
  // every frame. Off, Reduced, a show change, a key, a scroll and a hidden window still end it at once (they call
  // sync or cancelAll); only a box moving out of view waits for the next check (alpha.29 sc-panim: the per-frame check
  // kept a 4x-slow main thread ~12% busy for as long as a show was live in Lively).
  let check: number | null = null;
  // quiet: the 800 ms after a show change counts against it (every start, and every effect but a whole one under way).
  const modeNow = (quiet = true): Exclude<OperatorMode, 'off'> | null => {
    const f = port.facts();
    if (
      disposed ||
      f.mode === 'off' ||
      f.reduced ||
      !f.opened ||
      !f.visible ||
      (quiet && !(f.sinceShow > 800))
    )
      return null;
    return f.mode === 'lively' && f.chip ? 'lively' : 'calm';
  };
  const allowed = (request: OperatorRequest, mode: Exclude<OperatorMode, 'off'>) => {
    const facts = port.facts();
    return (
      request.cause !== 'keyboard' &&
      facts.recentInput !== 'keyboard' &&
      (!request.pointerOnly || request.cause === 'pointer') &&
      (!(request.cause === 'pointer' || facts.recentInput === 'pointer') || facts.finePointer) &&
      (!request.ambient || mode === 'lively') &&
      request.safe()
    );
  };
  const totals = () => {
    let activeTransient = 0,
      activeAmbient = 0;
    for (const { request } of active.values()) {
      if (request.ambient) activeAmbient++;
      else activeTransient++;
    }
    return { activeTransient, activeAmbient };
  };
  const release = (lease: Lease) => {
    if (lease.ended) return;
    lease.ended = true;
    if (active.get(lease.request.key) === lease) active.delete(lease.request.key);
    if (lease.timer !== undefined) port.clearTimer(lease.timer);
    lease.effect?.cancel();
    if (active.size === 0 && frame !== null) {
      port.cancelFrame(frame);
      frame = null;
    }
    if (active.size === 0 && check !== null) {
      port.clearTimer(check);
      check = null;
    }
  };
  const sync = () => {
    const mode = modeNow();
    const underWay = modeNow(false);
    for (const lease of [...active.values()]) {
      const now = lease.request.wholeThroughShow ? underWay : mode;
      if (!now || now !== lease.mode || !allowed(lease.request, now) || !lease.effect?.visible())
        release(lease);
    }
  };
  const watch = () => {
    if (frame !== null || active.size === 0) return;
    if ([...active.values()].every((lease) => lease.request.ambient)) {
      if (check !== null) return;
      counts.frameStarts++;
      check = port.timer(() => {
        check = null;
        sync();
        watch();
      }, AMBIENT_CHECK_MS);
      return;
    }
    if (check !== null) {
      port.clearTimer(check);
      check = null;
    }
    counts.frameStarts++;
    frame = port.frame(() => {
      frame = null;
      sync();
      for (const lease of active.values())
        lease.effect?.tick?.((port.now?.() ?? performance.now()) - lease.started);
      watch();
    });
  };
  const play = (request: OperatorRequest): boolean => {
    const mode = modeNow();
    const delay = request.delayMs ?? 0;
    const maximum = request.item === 'D-02' ? 320 : 240;
    const bounded =
      Number.isFinite(request.durationMs) &&
      Number.isFinite(delay) &&
      delay >= 0 &&
      request.durationMs > 0 &&
      (request.ambient
        ? request.item === 'M1-11' && request.durationMs >= 2600 && delay === 0
        : request.durationMs <= maximum &&
          request.durationMs + delay <=
            (request.item === 'M1-03' || (request.item === 'D-02' && delay > 0) ? 345 : 500));
    // Nothing below this gate (paint, animation factory, timer or frame) exists in Reduced.
    if (!mode || !bounded || !allowed(request, mode)) return false;
    const previous = active.get(request.key);
    const totalsBefore = totals();
    const used = request.ambient ? totalsBefore.activeAmbient : totalsBefore.activeTransient;
    const replacesSameBudget = previous && Boolean(previous.request.ambient) === Boolean(request.ambient);
    if (used - (replacesSameBudget ? 1 : 0) >= (request.ambient ? 1 : 3)) return false;
    if (previous) release(previous);
    const lease: Lease = { request, mode, ended: false, started: port.now?.() ?? performance.now() };
    active.set(request.key, lease);
    const total = totals();
    counts.peakTransient = Math.max(counts.peakTransient, total.activeTransient);
    counts.peakAmbient = Math.max(counts.peakAmbient, total.activeAmbient);
    counts.factoryStarts++;
    try {
      lease.effect = port.create(request, mode, () => release(lease));
    } catch (error) {
      release(lease);
      throw error;
    }
    // A platform callback may complete/supersede this lease synchronously during creation.
    if (lease.ended) {
      lease.effect.cancel();
      return true;
    }
    const afterCreate = modeNow(!request.wholeThroughShow);
    if (!afterCreate || afterCreate !== mode || !allowed(request, afterCreate) || !lease.effect.visible()) {
      release(lease);
      return true;
    }
    if (!request.ambient) {
      counts.timerStarts++;
      lease.timer = port.timer(() => {
        if (lease.ended) return;
        lease.effect?.finish();
        release(lease);
      }, request.durationMs + delay);
    }
    watch();
    return true;
  };
  return {
    play,
    sync,
    cancelAll: (matches: (request: OperatorRequest) => boolean = () => true) => {
      for (const lease of [...active.values()]) if (matches(lease.request)) release(lease);
    },
    destroy: () => {
      disposed = true;
      for (const lease of [...active.values()]) release(lease);
    },
    observation: () => ({
      ...counts,
      ...totals(),
      activeFrames: frame === null && check === null ? 0 : 1,
      activeTimers: [...active.values()].filter((lease) => lease.timer !== undefined).length,
    }),
  };
}
