import { useEffect, useSyncExternalStore } from 'react';
import type { LowerThirdViewProps } from './LowerThirdDrawing';
import {
  loadLowerThirdDrawing,
  lowerThirdDrawingNow,
  onLowerThirdDrawing,
  preloadLowerThirdDrawingOnceDrawn,
} from './lower-third-drawing-load';

export { unitCount } from './lower-third-units';
export type { LowerThirdViewProps };

/*
 * A lower third on a screen, a phone's page, the studio's preview or a warm-up: every one is drawn by the same code
 * (LowerThirdDrawing.tsx), loaded as a chunk of its own (lower-third-drawing-load.ts; sc-pstart, for the owner's older
 * Intel Macs), so a window starts without it. Asked for once the page has drawn and is idle, it is there before the
 * first Take; with a lower third up (or going) as the page opens, at once. Until it is there, nothing is drawn (never a
 * stand-in), as a template draws nothing until its design has loaded.
 */
export function LowerThirdView(props: LowerThirdViewProps) {
  const drawing = useSyncExternalStore(onLowerThirdDrawing, lowerThirdDrawingNow, lowerThirdDrawingNow);
  const { layer, off } = props;
  const up = layer !== null || off !== null;
  // A chunk that could not load (a phone's page losing the network) is asked for again by the next Take.
  useEffect(() => {
    if (drawing) return;
    if (up) void loadLowerThirdDrawing().catch(() => undefined);
    else preloadLowerThirdDrawingOnceDrawn();
  }, [drawing, up, layer]);
  if (!drawing) return null;
  const Drawn = drawing.LowerThirdView;
  return <Drawn {...props} />;
}
