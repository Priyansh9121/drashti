import type { EngineState } from '../../../shared/engine/state';
import type { GroupLayer } from '../../../shared/controls/looks';

/*
 * The hall's picture at full frame in the stream's Camera layout (shared/screens/program.ts: a picture or video going
 * live, or a picture slide). Since Session 51 it is drawn by the same Scene as the Slides layout's, so the
 * picture-in-picture box shows with it as the hall's screens have it, coming, swapping and going as theirs do.
 * The background, the slide and the box, as on the hall's screens; the Lower Thirds panel's lower third and the
 * messages are the Camera layout's own, drawn over it (props and masks went in Session 55). A video input behind is
 * the hall's picture too while a box is up (a box of the slides over it keeps it as the main picture; swapped, the
 * box shows it); with no box it never takes the camera's place, as before: the stream keeps its own camera (which
 * may be the same input).
 */

/** The layers the Camera layout's full-frame picture draws. */
export const FULL_FRAME_LAYERS: readonly GroupLayer[] = ['background', 'slide', 'pip'];

/** The engine's state as the full-frame picture draws it: without what the Camera layout draws itself. */
export function fullFrameState(state: EngineState): EngineState {
  const { layers } = state;
  return {
    ...state,
    layers: {
      ...layers,
      background: layers.background?.kind === 'input' && layers.pip === null ? null : layers.background,
      lowerThird: null,
    },
    lowerThirdOff: null,
  };
}
