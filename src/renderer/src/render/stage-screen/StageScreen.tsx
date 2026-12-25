import {
  preparedOutputState,
  translationBottom,
  translationTop,
} from '../../../../shared/slides/prepared-output-state';
import type { EngineState } from '../../../../shared/engine/state';
import type { LiveGroupLook } from '../../../../shared/controls/looks';
import type { Size } from '../../../../shared/screens/scaling';
import type { HallPicture } from '../../../../shared/stage/stage-layouts';
import { STAGE_HEIGHT, STAGE_WIDTH, stageShows } from '../../../../shared/stage/stage-layouts';
import { AudienceBox } from './AudienceBox';
import { Placed } from '../slide/Placed';
import { StageLayoutView } from './StageLayoutView';
import { StageView } from './StageView';
import { endsInHeight, StageEndsIn, useEndsIn } from './StageEndsIn';
import type { ClockStyle } from '../../../../shared/words/format';
import { lookOf } from '../../../../shared/messages-and-timers/audience-timer';
import { stageBanner } from '../../../../shared/stage/stage-message';
import { AudienceTimerView, ShowsAhead } from '../timer/AudienceTimer';
import { StageMessageBanner } from './StageMessageBanner';
import { CaptionsView } from '../captions-line/CaptionsView';

/**
 * What a stage screen shows over its layout (Session 55, Part 15): the stage message as a banner where the layout has
 * no message box of its own (and over the audience picture with Stage off), and a timer for the audience whose look
 * says the stage screens show it too (with Stage off the audience picture has it already).
 */
function StageOver({
  show,
  state,
  canvas,
  banner,
  below,
}: {
  /** The show as it came, the same one until it changes; `state` is it as this screen draws it. */
  show: EngineState;
  state: EngineState;
  canvas: Size;
  banner: boolean;
  /** Canvas pixels along the top taken by a video's last seconds (StageEndsIn): the banner goes below them. */
  below: number;
}) {
  const up = state.layers.timer ?? state.timerOff?.layer ?? null;
  const timer = up ? state.timers.find((t) => t.id === up.timerId) : undefined;
  const here = timer !== undefined && lookOf(timer).stage;
  return (
    <>
      {!here && (
        <ShowsAhead
          show={show}
          timers={state.timers.filter((t) => lookOf(t).stage)}
          canvas={canvas}
          up={up !== null}
        />
      )}
      {here && (
        <AudienceTimerView
          state={state}
          layer={state.layers.timer}
          off={state.timerOff}
          timers={state.timers}
          canvas={canvas}
        />
      )}
      {banner && <StageMessageBanner state={state} canvas={canvas} below={below} />}
    </>
  );
}

/**
 * What the Standard stage screen is drawn on (alpha.27, ui-output12): a 1080-line screen of the canvas's own shape,
 * scaled to the canvas, as a layout's 1920 x 1080 is. Its sizes are set for 1080 lines (the clock 120 px, NOW's words
 * 92 px), so drawn straight onto a 1280 x 720 or 1024 x 768 canvas its clock ran past the right edge and was cut, and
 * on a 4K canvas everything was half its size. A 1080-line canvas is drawn as it always was.
 */
export function standardDesign(canvas: Size): Size {
  if (canvas.height <= 0 || canvas.width <= 0) return canvas;
  return { width: Math.round((canvas.width * STAGE_HEIGHT) / canvas.height), height: STAGE_HEIGHT };
}

/**
 * A stage screen: the layout chosen for every stage screen (Session 55, the engine's `stage`: boxes on 1920 x 1080,
 * scaled to the canvas), or the Standard stage screen with none; its group's languages from the live Look. With Stage
 * off (Session 55) exactly the audience picture instead, as the hall's screens show it (the audience picture box's
 * Scene, filling the screen), and nothing of the stage's own. Outputs, a node's stage screens, the stage display in a
 * browser and the operator's stage preview all draw it with this.
 */
export function StageScreen({
  state: sourceState,
  look,
  canvas,
  clockStyle,
  hall,
  translationOutputId,
  translationGroupId,
  backgroundStill = false,
}: {
  state: EngineState;
  look: LiveGroupLook;
  canvas: Size;
  clockStyle?: ClockStyle | null;
  /**
   * The hall's group and canvas, for a layout's audience picture box (Session 50) and the picture with Stage off
   * (Session 55), and whether its screens are off (Session 51), which the Standard stage screen says too; null with
   * no audience group at all, which the box says (Session 52), and a layout's box of the audience screens' state
   * (Session 53; never the Standard stage screen, screensStateNote), and left out while not known.
   */
  hall?: HallPicture | null;
  translationOutputId?: string;
  translationGroupId?: string | null;
  /** Small operator previews show a still of the stage's own background video. */
  backgroundStill?: boolean;
}) {
  const state = preparedOutputState(sourceState, {
    ...(translationGroupId ? { groupId: translationGroupId } : {}),
    ...(translationOutputId ? { outputId: translationOutputId } : {}),
    blockedAbove: translationTop(
      sourceState,
      sourceState.layers.slide?.slide.height ?? canvas.height,
      'stage',
    ),
    blockedBelow: translationBottom(
      sourceState,
      sourceState.layers.slide?.slide.height ?? canvas.height,
      'stage',
    ),
  });
  // A video's last seconds, counted once for the strip and for what goes below it.
  const endsLeft = useEndsIn(state);
  const below = endsLeft === null ? 0 : endsInHeight(canvas);
  const shows = stageShows(state.stage);
  if (shows === 'audience')
    return (
      <div
        data-testid="stage-audience-picture"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: canvas.width,
          height: canvas.height,
          display: 'flex',
          flexDirection: 'column',
          background: '#000000',
        }}
      >
        <AudienceBox state={state} hall={hall} />
        {/* The stage message over the audience picture (Session 55): never on the hall's own screens. */}
        <StageMessageBanner state={state} canvas={canvas} />
        {/* Live captions (Session 55, Part 10): every stage screen shows them. */}
        <CaptionsView state={state} canvas={canvas} screen="stage" />
      </div>
    );
  const layout = shows === 'layout' ? state.stage?.layout : null;
  if (!layout) {
    const view = (
      <StageView
        state={state}
        languages={look.languages}
        audienceOff={hall?.off === true}
        {...(clockStyle ? { clockStyle } : {})}
      />
    );
    const design = standardDesign(canvas);
    return (
      <>
        {/* Drawn for a 1080-line screen of the canvas's shape, scaled to it, as a layout is (alpha.27, ui-output12). */}
        {design.width === canvas.width && design.height === canvas.height ? (
          view
        ) : (
          <Placed content={design} box={canvas} mode="fit" wholePixels>
            {view}
          </Placed>
        )}
        {/* A video's last 10 seconds (Part 6): the time left across the top. */}
        <StageEndsIn left={endsLeft} canvas={canvas} />
        <StageOver show={sourceState} state={state} canvas={canvas} banner={false} below={below} />
        {/* Live captions: placed at the top, below the strip while it shows (alpha.28, ui-output12's item 3). */}
        <CaptionsView state={state} canvas={canvas} screen="stage" below={below} />
      </>
    );
  }
  return (
    <>
      <Placed content={{ width: STAGE_WIDTH, height: STAGE_HEIGHT }} box={canvas} mode="fit" wholePixels>
        <StageLayoutView
          layout={layout}
          backgroundStill={backgroundStill}
          state={state}
          languages={look.languages}
          hall={hall}
          {...(clockStyle ? { clockStyle } : {})}
        />
      </Placed>
      <StageEndsIn left={endsLeft} canvas={canvas} />
      <StageOver
        show={sourceState}
        state={state}
        canvas={canvas}
        banner={stageBanner(layout)}
        below={below}
      />
      <CaptionsView state={state} canvas={canvas} screen="stage" below={below} />
    </>
  );
}
