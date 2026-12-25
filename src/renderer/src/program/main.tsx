import { startLiveHealth } from '../engine/start-live-health';
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../render/letters/fonts.css';
import '../styles/app.css';
import { groupLookIn } from '../../../shared/controls/looks';
import { programPicture } from '../../../shared/screens/program';
import type { ProgramContext } from '../../../shared/stream/stream';
import { connectEngine, useEngine } from '../engine/engine-store';
import { holdClock } from '../render/timer/clock';
import { hallGoesFirst } from '../render/warm-up/pointed';
import { StreamPictureClock } from '../render/video/start/cue-clock';
import { setPictureClock } from '../render/video/playback';
import { watchGpuRestarts } from '../render/video/media-attempts';
import { preloadFonts } from '../render/letters/fonts';
import { preloadStudioFontsOnceDrawn } from '../render/letters/studio-fonts';
import { preloadTemplateDesignsOnceDrawn29 } from '../render/lower-third/template/template-designs';
import { onceDrawnAndIdle } from '../render/warm-up/once-drawn-idle';
import { loadThreeBackends } from '../render/transition/big-moments/three-effects';
import { readyAuthored, readyFilms } from '../render/lower-third/films-load';
import { PlacedInParent } from '../render/slide/Placed';
import { SceneBoundary } from '../render/SceneBoundary';
import { WarmUp } from '../render/warm-up/LazyWarmUp';
import type { WarmUpEnd } from '../render/warm-up/WarmUp';
import { Preloader } from '../output/Preloader';
import { programInitialPictures } from '../output/initial-picture-preload';
import { applyCameraChoice, listDevices } from './camera';
import {
  repaintUnseen,
  setCaptureSize,
  showOnScreen,
  startCapture,
  stopEncoder,
  stopPreview,
  stopVideoOut,
  warmUpBegan,
  warmUpOver,
} from './capture';
import { useProgram } from './program-store';
import { ProgramView } from './ProgramView';
import { type EarlyReady, streamCueWord } from '../render/video/start/warming-cue';
import { reportRenderError } from '../ui/panels/render-errors';
import { HOLD_WARM_UP, NO_GPU_ENDS_HOLD, SKIP_WARM_UP } from '../render/warm-up/warm-up-mode';
import { setDrawsWithoutChip } from '../render/lower-third/chipless';
import { capabilityChipChanged, effectsChip, followCapability } from '../render/warm-up/capability';
import { ClockStyleContext } from '../render/timer/clock-style';
import { useStopFade } from '../render/video/StopFade';
import { framesOnTime } from '../render/video/start/frames-on-time';
import { reportVideoCue } from '../render/video/start/video-cue-report';
import { watchFrameGrid } from './frame-grid';

/*
 * The stream's page: the Program, drawn off screen at the stream's size.
 * It follows the show engine like an output, opens the camera it is told to,
 * and captures its own picture for the preview and the encoder. It is never shown and takes no input.
 */

const CANVAS = { width: 1920, height: 1080 };
/** The longest this page waits for its frames to come on time once its show is drawn: then it is on screen anyway. */
const ON_SCREEN_MS = 2000;
/** How many times it waits for its frames on time while a slide still waits for its pictures (at least 0.2 s each). */
const WAITING_ROUNDS = 20;
/** A slide of the show still waiting for its pictures (render/slide/SlideLayerView.tsx: fading, its fade not begun). */
const slideWaiting = (): boolean =>
  document.querySelector(
    '[data-testid="program-root"] [data-layer="slide"][data-fading="true"]:not([data-fade-start])',
  ) !== null;

/*
 * Its pictures on its silent graph's clock while the encoder takes them (a22-x86sync, QA23-X86SYNC-1): the stream's
 * sound plays on its own page (x86), pulled by its device, and this page's muted pictures, on Chromium's stand-in clock,
 * fell behind it and were jumped on a busy computer (CI's Mac). Nothing is heard and nothing goes into the stream.
 */
const pictures = new StreamPictureClock();

/** Apply the picture size, its consumers and the camera choice. */
function apply(context: ProgramContext): void {
  useProgram.setState({ context });
  setCaptureSize({ width: context.width, height: context.height });
  if (!context.preview) stopPreview();
  if (!context.capturing) stopEncoder();
  if (!context.videoOut) stopVideoOut();
  pictures.setCapturing(context.capturing);
  inputsInTurn(context);
}

/*
 * Camera choices are opened in order; a queued choice overtaken by a newer context is skipped.
 * The sound renderer serializes its own input choices independently of the camera.
 */
// Wait for the first device list before trying the saved inputs on a newly opened Program.
let inputsDone: Promise<void> = listDevices().catch(() => undefined);
let newestInputs: ProgramContext | null = null;

function inputsInTurn(context: ProgramContext): void {
  newestInputs = context;
  inputsDone = inputsDone
    .then(async () => {
      if (newestInputs !== context) return;
      await applyCameraChoice(context.camera, { width: context.width, height: context.height });
    })
    .catch(() => undefined);
}

function Program() {
  const context = useProgram((s) => s.context);
  const camera = useProgram((s) => s.cameraStream);
  const cameraState = useProgram((s) => s.camera);
  const soundState = useProgram((s) => s.sound);
  const state = useEngine((s) => s.state);
  const rev = useEngine((s) => s.rev);
  // While a cue waits, Main is told this page's frame grid, so a manual Go lands just before one of its frames and
  // the stream starts the cued video within one frame of Go (S5, a21-s5; shared/video-and-sound/video-cue.ts goOnStreamFrame).
  const cueWaits = !!state?.videoCue && !state.videoCue.error;
  useEffect(
    () =>
      cueWaits ? watchFrameGrid((grid) => void window.drashti.stream.page.reportFrames(grid)) : undefined,
    [cueWaits],
  );
  // The stream group's languages and Movement in the live Look (switching the Look changes them on air).
  const streamLook = groupLookIn(state?.look, context?.groupId);
  const languages = streamLook.languages;
  const [fontsReady, setFontsReady] = useState(false);
  // The GPU warmed up, unseen, before the show is first drawn (Session 27): the stream is black meanwhile.
  const [warmed, setWarmed] = useState(SKIP_WARM_UP);
  const warmedUp = useCallback(() => {
    setWarmed(true);
  }, []);
  // Drawn whole (or at its cap, the rest drawn at once), Main is told (K15): a hall screen opened from then draws the
  // show at once, so its own warm-up never holds this page's frames while the stream is live. Any other end says nothing.
  const warmUpEnded = useCallback((how: WarmUpEnd, _ms: number, atOnce?: boolean) => {
    if (how === 'drawn' || (how === 'cap' && atOnce === true))
      void window.drashti.stream.page.reportWarmUp('whole').catch(() => undefined);
  }, []);
  // None where Chromium draws without a graphics chip (Session 58, WU-1, as an output since Session 57): Main says so in
  // this page's context once Chromium has said how it draws, a warm-up begun before then ending there.
  const [noGpu, setNoGpu] = useState(false);
  const toldNoGpu = noGpu || ((!HOLD_WARM_UP || NO_GPU_ENDS_HOLD) && context?.noGpu === true);
  if (!noGpu && toldNoGpu) setNoGpu(true);
  // A warm-up begun before then is stopped, and the show waits for its last step (Session 58, h-black2, fault 2: drawn
  // at once, the show's first frames came with their tiles missing, black then 256-px parts, for up to 3.3 s).
  const [began, setBegan] = useState(false);
  const [stopped, setStopped] = useState(false);
  const warmUpStopped = useCallback(() => {
    setStopped(true);
  }, []);
  // None of its own either once a hall screen on this computer has drawn its warm-up whole at this start, the opening
  // over (Session 60, X21; the owner's answer A): Main says so in this page's context, and what the page draws with is
  // made. Opened mid-show, its own warm-up held the hall's frames (CI's Mac: 1-3 s). Decided before its warm-up begins
  // (it begins only once a context has come): one begun goes on. A test that keeps the warm-up drawn still sees it.
  const [warmedHere, setWarmedHere] = useState(false);
  if (!warmedHere && !warmed && !began && !HOLD_WARM_UP && context?.warmedHere === true) {
    setWarmedHere(true);
    setWarmed(true);
  }
  // A deck's own Wipe draws PowerPoint's band the way this page holds its frames (render/lower-third/chipless.ts, Session 58):
  // told by the context itself, whatever a test does with the warm-up.
  const chipless = context?.noGpu === true;
  useEffect(() => {
    setDrawsWithoutChip(chipless);
    // This page's capability profile follows its chip (render/warm-up/capability.ts, sc-plow).
    capabilityChipChanged();
  }, [chipless]);
  const ready = fontsReady && (warmed || (toldNoGpu && (!began || stopped)));
  if (context?.picture && fontsReady && !ready && !began) setBegan(true);
  // Nothing but black is drawn from here until it is over: an encoder that waits for the show goes on waiting.
  useEffect(() => {
    if (began) warmUpBegan();
  }, [began]);
  // Its warm-up over: an encoder that came meanwhile waits for the show from now (capture.ts warmUpOver; sc-warm,
  // stream-pictures.spec.ts:346: a recording begun as this page comes up gives it its encoder before its warm-up begins).
  useEffect(() => {
    if (ready) warmUpOver();
  }, [ready]);
  // The Lower Thirds studio's fonts once the stream's picture is drawn (Session 55): never with this page's own start.
  useEffect(() => {
    if (!ready) return;
    return preloadStudioFontsOnceDrawn();
  }, [ready]);
  // The alpha.29 templates' designs too, at an idle moment then (template-designs.ts): never with this page's start.
  useEffect(() => {
    if (!ready) return;
    return preloadTemplateDesignsOnceDrawn29();
  }, [ready]);
  // And what draws an effect on the graphics chip, as a hall screen's page does (output/main.tsx): with no warm-up of
  // its own (alpha.31), the first Max lower third or transition on the stream never waits for it. Never for sound alone,
  // nor on a slow computer, which plays none of them.
  const drawsPicture = context?.picture === true;
  useEffect(() => {
    if (!ready || !drawsPicture || chipless) return;
    return onceDrawnAndIdle(() => {
      if (effectsChip()) void loadThreeBackends().catch(() => undefined);
    });
  }, [ready, drawsPicture, chipless]);
  // And the lower thirds with a story of their own, as a hall screen's page does.
  useEffect(() => {
    if (!ready || !drawsPicture || chipless) return;
    return onceDrawnAndIdle(readyFilms);
  }, [ready, drawsPicture, chipless]);
  // The older ones need no chip, and a slow computer's page the longest to read their code.
  useEffect(() => {
    if (!ready || !drawsPicture) return;
    return onceDrawnAndIdle(readyAuthored);
  }, [ready, drawsPicture]);
  // Tests only: the clock held at one moment, as the outputs' are, so the stream's picture can be compared
  // with the hall's part-way through a transition (Session 27).
  useEffect(() => window.drashti.output.onTestClock(holdClock), []);
  useEffect(() => {
    void preloadFonts().then(() => {
      setFontsReady(true);
      connectEngine('silent');
    });
    // Videos that failed with a GPU process that stopped play again once another starts (ROB-5).
    watchGpuRestarts();
    navigator.mediaDevices.addEventListener('devicechange', () => {
      void listDevices().then(() => {
        const c = useProgram.getState().context;
        if (c) apply(c);
      });
    });
    window.drashti.stream.page.onContext((next) => {
      apply(next);
    });
    void window.drashti.stream.page.context().then((c) => {
      if (c) apply(c);
    });
  }, []);
  // The stream starts from the first frame that shows the show (Session 58, h-black2): once the show is drawn here
  // (Drashti stopped: its black), a slide that waits for its pictures (render/slide/SlideLayerView.tsx, 3 s at most) among it,
  // and this page's frames have come on time since (an unseen spot repainted at each, so each is a frame drawn:
  // frames-on-time.ts), it is on screen, and the encoder takes the page's frames from then (capture.ts showOnScreen).
  const showDrawn = Boolean(state && ready && context?.picture);
  useEffect(() => {
    if (!showDrawn) return;
    const run = { live: true };
    let request = 0;
    const drawnFrames = () =>
      framesOnTime({
        maxMs: ON_SCREEN_MS,
        each: () => {
          repaintUnseen();
        },
        live: () => run.live,
        keep: (r) => {
          request = r;
        },
      });
    void (async () => {
      for (let round = 0; slideWaiting() && round < WAITING_ROUNDS; round++) await drawnFrames();
      await drawnFrames();
      if (run.live) showOnScreen();
    })();
    return () => {
      run.live = false;
      cancelAnimationFrame(request);
    };
  }, [showDrawn]);
  // Drashti stopped (Session 54): the stream's picture fades to black with the screens.
  const stop = useStopFade(state?.stopped);
  // A cue this page draws none of is said ready at once (render/video/start/warming-cue.ts streamCueWord): its warm-up drawn in
  // place of the show (audm, alpha.29), a Camera layout with nothing full frame (bh-video K19), or no picture wanted of it.
  // Drawing it (a Scene with the background in it, as below) before a Go, it takes that back (U4): its own first frame
  // says it. With a hall screen warmed up here there is no warm-up of its own: its first frame says it, as before.
  // Main keeps it counted ready meanwhile, and the operator's Go waits for that first frame, a bounded while (alpha.30,
  // show-engine.ts GO_WAITS_FOR_PRIMING_MS): in alpha.29 a Go then was refused (O43), and this take-back was left out.
  const earlyReady = useRef<EarlyReady>(null);
  const videoCue = state?.videoCue;
  const picture = state && context ? programPicture(state, context.layout, languages) : null;
  const drawsCue = Boolean(
    ready &&
    context?.picture &&
    !stop.black &&
    picture &&
    (picture.kind === 'scene' || picture.full !== null),
  );
  const undrawn = Boolean(context) && fontsReady && !drawsCue;
  useEffect(() => {
    const now = streamCueWord(earlyReady.current, videoCue, undrawn);
    earlyReady.current = now.early;
    if (now.say !== null && now.early) reportVideoCue(now.early.cueId, 'picture', now.say);
  }, [videoCue, undrawn]);
  return (
    <div
      className="relative h-full w-full bg-black"
      data-testid="program-root"
      data-layout={context?.layout ?? ''}
      data-languages={languages?.join(',') ?? 'all'}
      data-movement={streamLook.movement}
      data-camera={cameraState}
      data-sound={soundState}
      // Ready to draw the show: its fonts loaded, and the GPU warmed up (WarmUp), or none needed: a hall screen here drew
      // its warm-up whole at this start (Session 60, X21), or no graphics chip.
      data-fonts={ready ? 'ready' : 'loading'}
      data-warm-up={warmedHere ? 'not-needed' : warmed ? 'done' : noGpu ? 'skipped' : 'warming'}
    >
      {context?.picture && fontsReady && !ready && (
        <PlacedInParent content={CANVAS} mode="fit" className="absolute inset-0">
          <WarmUp
            page="stream"
            canvas={CANVAS}
            scaling="fit"
            hold={HOLD_WARM_UP}
            stop={toldNoGpu}
            onDone={warmedUp}
            onEnded={warmUpEnded}
            onStopped={warmUpStopped}
          />
        </PlacedInParent>
      )}
      {state && ready && context?.picture && !stop.black && (
        // The stream's picture: black if it fails as it draws, until the next change (Session 23).
        <SceneBoundary resetKey={rev}>
          {/* Main's way of writing the time (Sessions 31–36, I18N-8), for clocks in messages. */}
          <ClockStyleContext.Provider value={context.clockStyle ?? null}>
            <PlacedInParent content={CANVAS} mode="fit" className="absolute inset-0">
              <ProgramView
                state={state}
                layout={context.layout}
                languages={languages}
                movement={streamLook.movement}
                canvas={CANVAS}
                camera={camera}
                translationGroupId={context.groupId}
              />
            </PlacedInParent>
          </ClockStyleContext.Provider>
        </SceneBoundary>
      )}
      {stop.cover}
      {/* What Next shows, loaded ahead as the hall's screens load it, by the same Preloader (Session 58, Q57-35): a slide
          cut in on the stream is drawn with its pictures at once (it is drawn only once they can be:
          render/slide/SlideLayerView.tsx); with Next's slide's first deck clip and the pointed slide's (C3), so a deck slide
          comes in on the stream on time as on the hall's screens. Each loaded once. */}
      {state && context?.picture && (
        <Preloader
          next={state.next}
          canvas={CANVAS}
          pictures={state.pictures}
          sceneReady={ready}
          currentPictures={() =>
            stop.black ? null : programInitialPictures(state, context.layout, languages)
          }
        />
      )}
    </div>
  );
}

// Listen for the preview's and the encoder's ports before anything else: the main process sends
// them as soon as the page has loaded, which can be before React has run its effects (a port
// that arrives with no one listening is lost, and the stream would wait for frames for ever).
startCapture();
// Before any picture plays: each is given to the stream's picture clock as its playback starts.
setPictureClock((v) => pictures.take(v));
hallGoesFirst();
// How much this computer can draw, read once it is idle (render/warm-up/capability.ts, sc-plow).
followCapability();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
const sendError = (report: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(report);
createRoot(root, {
  onUncaughtError: reportRenderError('stream’s page', 'uncaught', sendError),
  onCaughtError: reportRenderError('stream’s page', 'caught', sendError),
}).render(
  <StrictMode>
    <Program />
  </StrictMode>,
);

startLiveHealth();
