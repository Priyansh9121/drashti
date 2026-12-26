import {
  preparedOutputState,
  translationBottom,
  translationTop,
} from '../../../shared/slides/prepared-output-state';
import { useEffect, useMemo, useRef } from 'react';
import type { EngineState } from '../../../shared/engine/state';
import type { Lang } from '../../../shared/slides/model';
import { DEFAULT_LIVE_GROUP_LOOK, type Movement } from '../../../shared/controls/looks';
import { programPicture } from '../../../shared/screens/program';
import type { Size } from '../../../shared/screens/scaling';
import type { StreamLayout } from '../../../shared/stream/stream';
import { MovingLowerThird } from '../render/lower-third/LowerThird';
import { LowerThirdView } from '../render/lower-third/LowerThirdView';
import { MessageBanner, Scene } from '../render/Scene';
import { FULL_FRAME_LAYERS, fullFrameState } from './full-frame';
import { CaptionsView } from '../render/captions-line/CaptionsView';

function CameraVideo({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    if (stream) void v.play().catch(() => undefined);
  }, [stream]);
  return (
    <video
      ref={ref}
      data-testid="program-camera"
      data-on={stream ? 'yes' : 'no'}
      muted
      playsInline
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
    />
  );
}

/**
 * The full-frame picture over the camera, not quite solid. As a wholly solid one went, the stream was black for one
 * frame now and then (4 times in 41) before the camera was seen, though its pictures had kept coming; under this one it
 * is there at once (none in 120). A thousandth of the camera moves no colour by half a step of 255.
 */
const OVER_CAMERA = 0.999;

/**
 * What the stream shows, on its 1920 x 1080 canvas (see shared/screens/program.ts for the rules). A video input up as the
 * background (Session 50) is in the Slides layout's picture as the hall has it; the Camera layout keeps the
 * stream's own camera (which may be the same input). Whenever the stream shows the hall's picture, in either
 * layout, the picture-in-picture box shows with it (Session 51: the Camera layout's full-frame picture is the
 * hall's own Scene, ./full-frame.ts, a video input behind included while a box is up).
 */
export function ProgramView({
  state: sourceState,
  layout,
  languages,
  movement = 'calm',
  canvas,
  camera,
  translationGroupId,
}: {
  state: EngineState;
  layout: StreamLayout;
  languages: readonly Lang[] | null;
  /** The stream group's Movement in the live Look (Session 27): Calm unless chosen. */
  movement?: Movement;
  canvas: Size;
  camera: MediaStream | null;
  translationGroupId?: string | null;
}) {
  const state = preparedOutputState(sourceState, {
    ...(translationGroupId ? { groupId: translationGroupId } : {}),
    canvas,
    scaling: 'fit',
    blockedAbove: translationTop(
      sourceState,
      sourceState.layers.slide?.slide.height ?? canvas.height,
      'stream',
      layout === 'camera',
    ),
    blockedBelow: translationBottom(
      sourceState,
      sourceState.layers.slide?.slide.height ?? canvas.height,
      'stream',
      layout === 'camera',
    ),
  });
  const captionRoot = useRef<HTMLDivElement>(null);
  const picture = programPicture(state, layout, languages);
  // The Camera layout's full-frame picture draws from the state without what that layout draws itself.
  const hall = useMemo(() => fullFrameState(state), [state]);
  if (picture.kind === 'scene')
    return (
      <div data-testid="program-picture" data-kind="scene">
        <Scene
          state={state}
          translationGroupId={translationGroupId}
          canvas={canvas}
          scaling="fit"
          look={{ ...DEFAULT_LIVE_GROUP_LOOK, languages, movement }}
          place="stream"
        />
      </div>
    );
  return (
    <div
      data-testid="program-picture"
      ref={captionRoot}
      data-kind="camera"
      data-full={picture.full ?? ''}
      style={{
        position: 'relative',
        width: canvas.width,
        height: canvas.height,
        overflow: 'hidden',
        background: '#000000',
      }}
    >
      <CameraVideo stream={camera} />
      {picture.full && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: '#000000',
            ...(camera ? { opacity: OVER_CAMERA } : {}),
          }}
          data-testid="program-full"
        >
          {/* The hall's picture (Session 51): its background and slide with the picture-in-picture box over them,
              as the Slides layout draws them; a video input (Session 50) only with a box up. */}
          <Scene
            state={hall}
            translationGroupId={translationGroupId}
            canvas={canvas}
            scaling="fit"
            look={{ ...DEFAULT_LIVE_GROUP_LOOK, layers: FULL_FRAME_LAYERS, languages, movement }}
            place="stream"
            captions={false}
          />
        </div>
      )}
      {/* The Camera layout's lower third moves as a Look's does (Session 27), on the stream group's Movement. */}
      <MovingLowerThird
        lines={picture.lowerThird}
        shownKey={
          state.layers.slide ? `${state.layers.slide.slide.id}@${String(state.layers.slide.shownAt)}` : null
        }
        shownAt={state.layers.slide?.shownAt ?? 0}
        leaving={state.slideOff}
        canvas={canvas}
        movement={movement}
      />
      {/* A lower third from the Lower Thirds panel, for the stream (Session 44). */}
      <LowerThirdView
        layer={state.layers.lowerThird}
        off={state.lowerThirdOff}
        // The Take's one predecessor, as on the hall's screens (Scene.tsx).
        takeover={state.lowerThirdTakeover ?? null}
        // The Takes into it: a rapid Take carries a running handover on; a hide during one takes both out.
        takeovers={state.lowerThirdTakeovers ?? null}
        canvas={canvas}
        place="stream"
        // The stream group's Movement, as the Slides layout's Scene gives its own (owner, 15 Dec 2026: the screens
        // follow the room's Calm); left out, the view drew Bold in a Calm room.
        movement={movement}
      />
      {picture.messages && (
        <MessageBanner
          messages={state.layers.messages}
          timers={state.timers}
          calendar={state.calendar}
          canvas={canvas}
          at="top"
          movement={movement}
        />
      )}
      {/* Live captions (Session 55, Part 10): on the stream always, over the camera too. */}
      <CaptionsView state={state} canvas={canvas} screen="stream" videoRoot={captionRoot} />
    </div>
  );
}
