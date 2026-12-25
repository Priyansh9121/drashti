import type { DrashtiBridge } from '../../../../shared/bridge/bridge';
import { ON_AIR_REST_MS, type PointAtRow, REST_MS } from '../../../../shared/playlists/point-ahead';
import { playingHolds } from '../../../../shared/library/save-waits';
import { getCurrentEngineState } from '../../engine/engine-store';
import { sent } from '../../engine/show-on';
import { engineNow } from '../../render/timer/clock';
import { useStream } from '../../stream/stream-store';

/*
 * The lower third or the timer whose Show may be pressed next (alpha.31): the one whose row the operator comes to, told
 * to the main process, which has the screens make that one ready (main/playlists/point-ahead.ts). As a slide's row says it
 * (playlists/rows/point-ahead.ts): once the pointer or the keyboard rests there, or at a press. That it left again is not
 * said: the one last come to stays ready.
 *
 * What a graphics chip draws for its very first time holds the screens for a frame or two. So while a film is on them,
 * the stream runs or a recording, a row is rested on for longer before it is said: a walk down the list says none.
 */

export const sayPointed = (row: PointAtRow): void => {
  // A page without the bridge (a unit test's) says nothing.
  void (globalThis as { drashti?: DrashtiBridge }).drashti?.engine.pointAt(row).catch(() => undefined);
};

const restMs = (): number =>
  sent(useStream.getState().status) || playingHolds(getCurrentEngineState(), engineNow()) === 'video'
    ? ON_AIR_REST_MS
    : REST_MS;

let resting: ReturnType<typeof setTimeout> | undefined;
const comes = (row: PointAtRow): void => {
  clearTimeout(resting);
  resting = setTimeout(sayPointed, restMs(), row);
};
const goes = (): void => {
  clearTimeout(resting);
};

/** For the element that holds the row's words and keys. */
export const aboutToShow = (row: PointAtRow) => ({
  onPointerEnter: () => {
    comes(row);
  },
  onPointerLeave: goes,
  onPointerDown: () => {
    goes();
    sayPointed(row);
  },
  onFocus: () => {
    comes(row);
  },
  onBlur: goes,
});
