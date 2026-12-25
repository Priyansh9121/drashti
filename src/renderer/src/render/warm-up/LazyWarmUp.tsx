import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { gpuQueueThrough } from '../lower-third/max/gpu-queue';
import { loadLowerThirdDrawing } from '../lower-third/lower-third-drawing-load';
import { loadOnceDrawnAndIdle } from './once-drawn-idle';
import { loadTemplateDesigns29 } from '../lower-third/template/template-designs';
import type * as WarmUpModule from './WarmUp';

/*
 * The GPU warm-up (WarmUp.tsx) as a chunk of its own (sc-pstart, for the owner's older Intel Macs): it draws a lower
 * third of every kind, so it brought every motion, the templates' list and the tiers' table into the start of each
 * window it warms up (tests/e2e/start-and-quit/page-weight.spec.ts). Here, with the same props, it is drawn once that chunk is there,
 * the lower third's drawing and the templates' designs asked for with it: at once for an output and the stream (their
 * warm-up is their start), once the operator window has drawn and is idle for the LIVE picture (as its designs were,
 * the lead's ruling of 16 Dec). Nothing is drawn until then; the window waits for the warm-up as it did.
 * Should its chunk not load, the warm-up is over (an error, as one of its scenes failing ends it), so the show draws.
 */
type Props = ComponentProps<typeof WarmUpModule.WarmUp>;

let warmUp: typeof WarmUpModule | null = null;
let loading: Promise<typeof WarmUpModule> | null = null;

function loadWarmUp(): Promise<typeof WarmUpModule> {
  loading ??= import('./WarmUp').then(
    (module) => {
      warmUp = module;
      return module;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

/**
 * The warm-up's chunk, with what it draws from asked for at the same moment: the lower third's drawing and the designs
 * (their failures are the warm-up's own to meet, as before). It is drawn once its own chunk is there: its first step
 * makes and decodes its placeholder pictures while those two load, and waits for both before it draws (WarmUp.tsx), as
 * it did when it was part of the page, so the LIVE picture's warm-up begins no later than it must.
 */
function loadAll(): Promise<typeof WarmUpModule> {
  void loadLowerThirdDrawing().catch(() => undefined);
  void loadTemplateDesigns29().catch(() => undefined);
  return loadWarmUp();
}

/**
 * The warm-up's chunk with what it draws from, for this page: at once, or (the LIVE picture's) once drawn and idle, and
 * the GPU through with what the hall's screens queued, so its first read never holds the window (gpu-queue.ts).
 */
export function loadWarmUpFor(page: Props['page']): Promise<typeof WarmUpModule> {
  if (page !== 'live') return loadAll();
  return loadOnceDrawnAndIdle(loadAll).then(gpuQueueThrough).then(loadAll);
}

/** Its chunk could not load: the warm-up is over, as when one of its scenes fails (an error), so the show draws. */
export function endWithoutWarmUp({ stop, onDone, onEnded, onStopped }: Props): void {
  onEnded?.('error', 0);
  if (stop) onStopped?.();
  else onDone();
}

export function WarmUp(props: Props) {
  const [module, setModule] = useState(warmUp);
  const [failed, setFailed] = useState(false);
  const { page } = props;
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => {
    if (module) return;
    let live = true;
    void loadWarmUpFor(page).then(
      (loaded) => {
        if (live) setModule(loaded);
      },
      () => {
        if (!live) return;
        setFailed(true);
        endWithoutWarmUp(latest.current);
      },
    );
    return () => {
      live = false;
    };
  }, [module, page]);
  if (failed) return null;
  // The LIVE picture's, while its chunk comes: marked as warming from its first render, as it was when it was part of
  // the page (alpha.28), so the opening holds for it (OpeningAtStart.tsx reads this mark). Unmarked, the opening let go
  // in that gap, before the warm-up began, wherever the window drew two frames on time by then (sc-warm-2: a computer
  // without a graphics chip, opening-timing.spec.ts:549 on CI's Windows). Hidden: nothing drawn, laid out or read out.
  if (!module) return page === 'live' ? <div hidden data-warm-up="coming" /> : null;
  const Loaded = module.WarmUp;
  return <Loaded {...props} />;
}
