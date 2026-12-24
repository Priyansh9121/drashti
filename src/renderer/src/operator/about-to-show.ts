import type { DrashtiBridge } from '../../../shared/bridge';
import { type PointAtRow, REST_MS } from '../../../shared/point-ahead';

/*
 * The lower third or the timer whose Show may be pressed next (alpha.31): the one whose row the operator comes to, told
 * to the main process, which has the screens make that one ready (main/point-ahead.ts). As a slide's row says it
 * (playlists/point-ahead.ts): once the pointer rests there, at a press or as the keyboard comes to it. That it left
 * again is not said: the one last come to stays ready.
 */

const say = (row: PointAtRow): void => {
  // A page without the bridge (a unit test's) says nothing.
  void (globalThis as { drashti?: DrashtiBridge }).drashti?.engine.pointAt(row).catch(() => undefined);
};

let resting: ReturnType<typeof setTimeout> | undefined;

/** For the element that holds the row's words and keys. */
export const aboutToShow = (row: PointAtRow) => ({
  onPointerEnter: () => {
    clearTimeout(resting);
    resting = setTimeout(say, REST_MS, row);
  },
  onPointerLeave: () => {
    clearTimeout(resting);
  },
  onPointerDown: () => {
    say(row);
  },
  onFocus: () => {
    say(row);
  },
});
