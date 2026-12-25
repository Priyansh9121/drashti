import type { RefObject } from 'react';
import { useEffect, useState } from 'react';
import { whenArrived } from '../ui/panels/fold';
import { levelMeter } from './level-meter';
import { watchProgram } from './stream-store';

/*
 * The Program's preview in the operator window: small JPEGs a few times a
 * second and the stream's sound level, straight from the stream's page on
 * a port the main process hands over (it never carries them itself). Each
 * frame is decoded off the page's main thread and drawn on a canvas, then let
 * go (Session 16): no image element and object URL for each frame, which
 * anything watching the page's loads (DevTools, the soak test's Playwright)
 * kept a copy of, four a second.
 */

export interface PreviewState {
  /** A frame has been drawn. */
  hasFrame: boolean;
  /** The sound level, followed by the meter itself (see LevelSource). */
  level: LevelSource;
}

/**
 * The stream's sound level as it changes, about ten times a second: the loudest point just now, dBFS (-100
 * for silence). The meter follows it through refs (Sessions 31–36, PERF-5a): kept as the panel's state, it
 * drew the whole Stream panel again at each report, 16 commits a second.
 */
export interface LevelSource {
  db(): number;
  /** Told of each change; the answer stops it. */
  listen(listener: (db: number) => void): () => void;
}

function levelSource(): LevelSource & { set(db: number): void } {
  let db = -100;
  const listeners = new Set<(db: number) => void>();
  return {
    db: () => db,
    listen: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (next) => {
      db = next;
      for (const listener of listeners) listener(next);
    },
  };
}

/**
 * The longest a preview waits for the panel it sits in to arrive before it opens the stream's page anyway: the Stream
 * panel slides in over 180 ms (ui/movement/transient-motion.css).
 */
const PREVIEW_WAITS_MS = 400;

/**
 * Ask for the Program (`watch`) once the panel `place` sits in has arrived (alpha.27, ui-top11; the a28 list's item 5).
 * Opening the stream's page starts its graphics warm-up when no hall screen has made what it draws with
 * (main/stream/stream-warm.ts), and on CI's Mac the Stream panel's first slide stayed on its first frame for over half
 * a second as it opened (fallback run 48242112638). That warm-up is the likely cause, not a proven one: no trace caught
 * it, and the panel's own first drawing may hold the slide as well, which this leaves as it was. So the page opens out
 * of the slide's way, once it is over: as soon as the panel's own arrival (a CSS animation
 * on it) ends or is stopped, at once when none plays (motion Off, reduced motion, the window still opening, no panel
 * arriving), and at the latest after PREVIEW_WAITS_MS (a hidden window draws no frames). Going live and recording
 * open the page themselves and never wait for this. Returns the let-go: it stops the wait, or lets go of the watch.
 */
function watchOnceArrived(place: Element | null, watch: () => () => void): () => void {
  let release: (() => void) | undefined;
  let gone = false;
  const ask = () => {
    if (!gone) release = watch();
  };
  const panel = place?.closest('[data-motion]');
  let stop: (() => void) | undefined;
  if (panel)
    stop = whenArrived(
      { getAnimations: () => panel.getAnimations(), ownerDocument: panel.ownerDocument },
      ask,
      PREVIEW_WAITS_MS,
    );
  else ask();
  return () => {
    gone = true;
    stop?.();
    release?.();
  };
}

/** Watch the preview while mounted, drawing each frame on `canvas`. */
export function usePreview(canvas: RefObject<HTMLCanvasElement | null>): PreviewState {
  const [hasFrame, setHasFrame] = useState(false);
  const [level] = useState(levelSource);
  useEffect(() => {
    let port: MessagePort | null = null;
    let closed = false;
    let made = 0;
    let drawn = 0;
    // The meter between reports (./level-meter.ts).
    const meter = levelMeter(level, () => performance.now());
    const fall = setInterval(() => {
      meter.tick();
    }, 100);
    const onPort = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as { drashtiStreamPort?: string } | null;
      const next = event.ports[0];
      if (data?.drashtiStreamPort !== 'preview' || !next) return;
      port?.close();
      port = next;
      next.onmessage = (message: MessageEvent<{ kind: string; data?: ArrayBuffer; db?: number }>) => {
        const m = message.data;
        if (m.kind === 'frame' && m.data) {
          const n = ++made;
          void createImageBitmap(new Blob([m.data], { type: 'image/jpeg' })).then(
            (bitmap) => {
              const target = canvas.current;
              // Gone, or a later frame already drawn: let it go.
              if (closed || n < drawn || !target) {
                bitmap.close();
                return;
              }
              drawn = n;
              if (target.width !== bitmap.width) target.width = bitmap.width;
              if (target.height !== bitmap.height) target.height = bitmap.height;
              target.getContext('2d')?.drawImage(bitmap, 0, 0);
              bitmap.close();
              setHasFrame(true);
            },
            () => undefined,
          );
        } else if (m.kind === 'level' && typeof m.db === 'number') {
          meter.report(m.db);
        }
      };
      next.start();
    };
    window.addEventListener('message', onPort);
    // The stream's page asked for once the panel has arrived, never under its slide (watchOnceArrived).
    const release = watchOnceArrived(canvas.current, watchProgram);
    return () => {
      closed = true;
      clearInterval(fall);
      window.removeEventListener('message', onPort);
      release();
      port?.close();
    };
  }, [canvas, level]);
  return { hasFrame, level };
}
