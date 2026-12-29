import { startLiveHealth } from '../engine/start-live-health';
import { StrictMode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../render/letters/fonts.css';
import '../styles/app.css';
import { groupLookIn } from '../../../shared/controls/looks';
import type { OutputWarmUpEnd, SlowVideoReport } from '../../../shared/screens/screens';
import { setSlowVideoTeller } from '../render/video/slow-video';
import {
  blends,
  nothingSet,
  shownQuad,
  warpKeepsAxes,
  warpTransform,
} from '../../../shared/screens/screen-geometry';
import { stageDrawsHall, stageShows } from '../../../shared/stage/stage-layouts';
import { connectEngine, useEngine } from '../engine/engine-store';
import { engineNow, holdClock } from '../render/timer/clock';
import { preloadFonts } from '../render/letters/fonts';
import { preloadStudioFontsOnceDrawn } from '../render/letters/studio-fonts';
import { preloadTemplateDesignsOnceDrawn29 } from '../render/lower-third/template/template-designs';
import { onceDrawnAndIdle } from '../render/warm-up/once-drawn-idle';
import { loadThreeBackends } from '../render/transition/big-moments/three-effects';
import { readyAuthored, readyFilms } from '../render/lower-third/films-load';
import { PlacedInParent } from '../render/slide/Placed';
import { SceneBoundary } from '../render/SceneBoundary';
import { StageScreen } from '../render/stage-screen/StageScreen';
import { WarmUp } from '../render/warm-up/LazyWarmUp';
import type { WarmUpEnd } from '../render/warm-up/WarmUp';
import { HallScene } from './HallScene';
import { KeepQuestion } from './KeepQuestion';
import { SwitchQuestion } from './SwitchQuestion';
import { connectOutput, useOutput } from './output-store';
import { hearHands } from '../render/warm-up/hands-off';
import { hearPointing } from '../render/warm-up/pointed';
import { FIRST_TURN_MS, stillTurn } from '../render/warm-up/still-turn';
import { Preloader } from './Preloader';
import { initialPicturesFor } from './initial-picture-preload';
import { hallView } from '../render/stage-screen/audience-picture';
import { DisplayNumber } from './SetupCards';
import { reportRenderError } from '../ui/panels/render-errors';
import { HOLD_WARM_UP, NO_GPU_ENDS_HOLD, SKIP_WARM_UP } from '../render/warm-up/warm-up-mode';
import { cueSaidWhileWarming, keyedCovered } from '../render/video/start/warming-cue';
import { reportVideoCue } from '../render/video/start/video-cue-report';
import { setDrawsWithoutChip } from '../render/lower-third/chipless';
import { capabilityChipChanged, effectsChip, followCapability } from '../render/warm-up/capability';
import { ClockStyleContext } from '../render/timer/clock-style';
import { LiveHere, StagePreviewPage } from '../render/slide/live-here';
import { useStopFade } from '../render/video/StopFade';
import { AUDIENCE_TRACKS, startMotionProbeIfAsked } from '../render/transition/big-moments/motion-probe';
import { useElementSize } from '../render/slide/useElementSize';
import { CanvasClip, OwnLayers } from '../render/slide/canvas-clip';
import { BlendRamps } from './BlendRamps';
import { GeometryGrid } from './GeometryGrid';
import { PictureFrame } from './PictureFrame';
import { DECK_CLIP_SELECTOR, deckClipWaiting, reportedDeckClips, reportedVideos } from './report-videos';
import { hearFrameAsks, lateFrameCounter } from './frame-demand';

function IdentifyOverlay() {
  const identify = useOutput((s) => s.identify);
  useEffect(() => {
    if (!identify) return;
    // Identify's card (setting up, never the show) goes after its few seconds, by this computer's clock.
    // eslint-disable-next-line no-restricted-syntax -- Identify's card, never a frame of the show
    const t = setTimeout(
      () => {
        useOutput.setState({ identify: null });
      },
      // eslint-disable-next-line no-restricted-properties -- Identify's card, never a frame of the show
      Math.max(0, identify.until - Date.now()),
    );
    return () => {
      clearTimeout(t);
    };
  }, [identify]);
  if (!identify) return null;
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 border-[1.5vmin] border-accent bg-black/80">
      <div className="text-[10vmin] font-bold text-white" data-testid="identify-name">
        {identify.name}
      </div>
      <div className="text-[5vmin] text-muted">{identify.groupName}</div>
    </div>
  );
}

/**
 * Record, on the output root, the last engine revision that reached a painted
 * frame and how long after the main process sent it (same machine clock).
 * Tests read these to check that outputs update within a frame.
 */
function usePaintTiming(root: React.RefObject<HTMLDivElement | null>, drawing: boolean) {
  const rev = useEngine((s) => s.rev);
  const sentAt = useEngine((s) => s.sentAt);
  useLayoutEffect(() => {
    if (rev < 0 || !drawing) return;
    // When the change was drawn into the page, before its frame (Sessions 31–36): the paint log splits how
    // long it took into the message and the render, and the wait for the next frame.
    const committedAt = engineNow();
    const frame = requestAnimationFrame(() => {
      const el = root.current;
      if (!el) return;
      // The engine's clock (Main's, on a node), as sentAt is: Main and its nodes compare alike.
      const paintedAt = engineNow();
      paintedRevNow = rev;
      el.dataset['paintedRev'] = String(rev);
      commandMsNow = Math.max(0, paintedAt - sentAt);
      el.dataset['latencyMs'] = String(commandMsNow);
      // A short history, so a test can match every command to the frame that showed it.
      const log = (window.drashtiPaintLog ??= []);
      // wallAt: this computer's own clock, so tests on one computer can compare Main's and a node's frames.
      // eslint-disable-next-line no-restricted-properties -- the paint log's own record of this computer's time, for tests and the start's phase lines; draws nothing
      const wallAt = Date.now();
      const entry: PaintEntry = { rev, sentAt, committedAt, paintedAt, wallAt };
      log.push(entry);
      if (log.length > 20_000) log.splice(0, log.length - 20_000);
      // The frame after it (Sessions 31–36, PERF-2): how long the change's own frame took to draw.
      requestAnimationFrame(() => {
        entry.nextAt = engineNow();
      });
      if (firstPaintNow === null) {
        firstPaintNow = { rev, wallAt };
        // Said at once, not at the next heartbeat: the opening waits for the screens' first frames (Session 55).
        reportNow();
      }
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [rev, sentAt, root, drawing]);
}

/** The show's own picture on this page (render/Scene.tsx). */
const sceneOf = (page: HTMLElement | null): HTMLElement | null =>
  page?.querySelector<HTMLElement>('[data-testid="scene"]') ?? null;

/** Tests only: an element that throws as it renders (Session 23; a packaged Drashti never asks for it). */
function ThrowForTests(): never {
  throw new Error('A test asked this output to fail as it drew');
}

/** The revision this window last painted, and frames that came late, for its reports. */
let paintedRevNow = -1;
let commandMsNow = 0;
/** This page's first painted frame (its revision, this computer's time), for the start's phase lines. */
let firstPaintNow: { rev: number; wallAt: number } | null = null;
/** How this page's warm-up ended and how long it took, for the log (Session 58, WU-2): with each report from then. */
let warmUpNow: OutputWarmUpEnd | null = null;
/**
 * This page was loaded again in its window (sc-warm; GitHub's Mac, screen-keeps-failing:85): Main's watchdog loads a
 * screen's page again when it crashed, hung or kept failing as it drew. It warmed its GPU up again before it drew the
 * show, black meanwhile: on a slow computer up to the warm-up's cap and settle (black 9.1 s there, against 8 s). The
 * drawing pipelines the screen's first warm-up made as it opened are kept by the GPU process, so a page loaded again
 * draws the show as soon as its fonts are in, with no warm-up of its own. A test that keeps the warm-up drawn still
 * sees it.
 */
const LOADED_AGAIN =
  !HOLD_WARM_UP &&
  (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ===
    'reload';
/** Send this page's report now (set by useFrameReports while it runs). */
let reportNow: () => void = () => undefined;
/** A large background found losing frames on this page (s60-video4k3, render/video/slow-video.ts), sent with each report. */
let slowVideoNow: SlowVideoReport | null = null;
setSlowVideoTeller((slow) => {
  slowVideoNow = slow;
  reportNow();
});
/** A deck clip this page last reported had no first frame yet (alpha.28): it reports again as soon as one comes. */
let deckClipWaitingNow = false;
// So LIVE's "Starting on the screen …" goes as soon as this screen has the deck clip's first frame, not at the next
// report (the owner's "Measure, then show"). A media element's events do not bubble: heard on their way down.
const deckClipReady = (e: Event) => {
  if (deckClipWaitingNow && e.target instanceof HTMLVideoElement && e.target.matches(DECK_CLIP_SELECTOR))
    reportNow();
};
document.addEventListener('loadeddata', deckClipReady, true);
document.addEventListener('canplay', deckClipReady, true);
const late: number[] = [];
/** Wake the late-frame count (useFrameReports): set while it runs. */
let wakeLateCount: () => void = () => undefined;
// Every ask for a frame on this page is heard first (sc-pout, output/frame-demand.ts): the late-frame count looks only
// while frames are wanted, and the page asks for none while its picture is still.
const frameAsks = hearFrameAsks(window, () => {
  wakeLateCount();
});

/**
 * Count frames that come more than one and a half frame times after the
 * one before, and tell the main process every few seconds (the screens
 * dashboard shows them). A window nobody can see draws few frames: those
 * are not counted (a gap over a second is not a dropped frame), nor are the GPU's warm-up's (WarmUp).
 * Counted only while frames are wanted (sc-pout): a still picture asks for none (output/frame-demand.ts).
 */
function useFrameReports(refreshHz: number, drawing: boolean) {
  // The report goes every 2 s from the start, warming up or not (Session 27): it is the heartbeat the main
  // process watches, and a slow computer's warm-up can last past its grace (an output reloaded again and
  // again under Rosetta). Late frames are counted only once the show is drawn.
  useEffect(() => {
    const send = () => {
      // eslint-disable-next-line no-restricted-properties -- a frame reporter's own clock: it draws nothing
      const since = performance.now() - 60_000;
      while (late.length > 0 && (late[0] ?? 0) < since) late.shift();
      // Fonts the words up now name that this computer does not have (Sessions 31–36, I18N-1).
      const missingFonts = [
        ...new Set(
          [...document.querySelectorAll<HTMLElement>('[data-missing-font]')].flatMap((e) =>
            (e.dataset['missingFont'] ?? '').split(', '),
          ),
        ),
      ].filter((n) => n !== '');
      // The deck clips on it and how ready each is (alpha.28): LIVE says it is starting here while one has no frame.
      const deckClips = reportedDeckClips(document.querySelectorAll<HTMLVideoElement>(DECK_CLIP_SELECTOR));
      deckClipWaitingNow = deckClipWaiting(deckClips);
      // Its first painted frame: the start's last phase line (Sessions 31–36, PERF-1).
      void window.drashti.output
        .report({
          droppedFrames: late.length,
          commandMs: commandMsNow,
          paintedRev: paintedRevNow,
          warming: !drawing,
          missingFonts,
          firstPaint: firstPaintNow,
          warmUp: warmUpNow,
          slowVideo: slowVideoNow,
          // Measuring only (a-heartlog): Main logs them once for a page found behind its show.
          videos: reportedVideos(document.querySelectorAll('video')),
          deckClips,
        })
        .catch(() => undefined);
    };
    reportNow = send;
    // The first at once, as the page loads (sc-warm): Main hears it is warming up before its warm-up's first commit,
    // which on a slow computer can hold the page for seconds, so it is judged as warming, never restarted for it.
    send();
    // eslint-disable-next-line no-restricted-syntax -- reports every 2 s: draws nothing
    const report = setInterval(send, 2000);
    return () => {
      clearInterval(report);
      reportNow = () => undefined;
    };
  }, [drawing]);
  useEffect(() => {
    if (!drawing) return;
    const frameMs = 1000 / (refreshHz > 0 ? refreshHz : 60);
    // Counting late frames for the screens dashboard while frames are wanted (output/frame-demand.ts): lengths of time
    // on this computer, drawing nothing.
    const counter = lateFrameCounter(
      {
        request: frameAsks.own,
        cancel: (id) => {
          cancelAnimationFrame(id);
        },
        // eslint-disable-next-line no-restricted-properties -- a frame reporter's own clock: it draws nothing
        now: () => performance.now(),
      },
      frameMs,
      (t) => {
        late.push(t);
        window.drashtiLateFrames = (window.drashtiLateFrames ?? 0) + 1;
      },
    );
    wakeLateCount = () => {
      counter.wake();
    };
    // A new revision wakes it as it comes, before it is drawn: a change that took long to draw is counted.
    const offRev = useEngine.subscribe((s, was) => {
      if (s.rev !== was.rev) counter.wake();
    });
    counter.wake();
    return () => {
      wakeLateCount = () => undefined;
      offRev();
      counter.stop();
    };
  }, [refreshHz, drawing]);
}

function Output() {
  const context = useOutput((s) => s.context);
  const state = useEngine((s) => s.state);
  const rev = useEngine((s) => s.rev);
  const [fontsReady, setFontsReady] = useState(false);
  // The GPU warmed up, unseen, before the show is first drawn (Session 27; stage screens only cut); already, for a page
  // loaded again.
  const [warmed, setWarmed] = useState(SKIP_WARM_UP || LOADED_AGAIN);
  const warmedUp = useCallback(() => {
    setWarmed(true);
  }, []);
  // How it ended and how long it took, said once in Main's log (Session 58, WU-2): cut short, why, as the context says.
  const warmUpEnded = useCallback((how: WarmUpEnd, ms: number, atOnce?: boolean, whole?: boolean) => {
    const told = useOutput.getState().context;
    const why = told?.noGpu === true ? 'no-gpu' : told?.role === 'stage' ? 'stage' : 'other';
    warmUpNow = {
      how,
      ms: Math.round(ms),
      // eslint-disable-next-line no-restricted-properties -- when this page's warm-up ended, for the log once: draws nothing
      at: Date.now(),
      ...(how === 'cut' ? { why } : {}),
      // At its cap, the rest of it drawn at once (render/warm-up/WarmUp.tsx), for Main's log.
      ...(atOnce === true ? { atOnce: true as const } : {}),
      // Every pass of it drawn, for the next start (Main's outputs/warm-up/warmed-before.ts).
      ...(whole === true ? { whole: true as const } : {}),
    };
    reportNow();
  }, []);
  // None where Chromium draws without a graphics chip (Session 57): Main says so in this screen's context once
  // Chromium has said how it draws, a warm-up begun before then ending there, and it holds from then. A test that
  // keeps the warm-up drawn still sees it, unless it held it only until then (DRASHTI_TEST_GPU_SAID=late).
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
  // A deck's own Wipe draws PowerPoint's band the way this screen holds its frames (render/lower-third/chipless.ts, Session 58):
  // told by the context itself, whatever a test does with the warm-up.
  const chipless = context?.noGpu === true;
  useEffect(() => {
    setDrawsWithoutChip(chipless);
    // This screen's capability profile follows its chip (render/warm-up/capability.ts, sc-plow).
    capabilityChipChanged();
  }, [chipless]);
  const [testThrow, setTestThrow] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      window.drashti.output.onTestThrow(() => {
        setTestThrow(true);
      }),
    [],
  );
  // Tests only: the clock held at one moment, so two screens can be compared (Session 26d).
  useEffect(() => window.drashti.output.onTestClock(holdClock), []);
  const stage = context?.role === 'stage';
  // None of its own once a hall screen here has drawn its warm-up whole since the GPU process last started (Main's
  // warmedHere: bh-outputs, the lead's ruling of 16 Dec, X21 extended to the outputs, main/outputs/warm-up/outputs-warm.ts): a
  // projector turned on again, a screen moved, or a Stage screen given the Audience job draws the show at once, never
  // black 3-7 s while it warms up. Read as its warm-up would begin (never as a stage screen, which draws none): one begun
  // goes on. A test that keeps the warm-up drawn still sees it.
  const [warmedHere, setWarmedHere] = useState(false);
  const takesWarmedHere =
    !warmedHere && !warmed && !began && !stage && !HOLD_WARM_UP && context?.warmedHere === true;
  if (takesWarmedHere) setWarmedHere(true);
  const drawsAtOnce = warmedHere || takesWarmedHere;
  // The show from its first frame, whatever is left to warm up (alpha.33): on an older iMac the hall stood black for
  // some five seconds more at each start. A test that keeps the warm-up drawn still sees it in the show's place.
  const ready =
    fontsReady && (!HOLD_WARM_UP || warmed || drawsAtOnce || stage || (toldNoGpu && (!began || stopped)));
  if (context && fontsReady && !ready && !began) setBegan(true);
  // So it is drawn beside the show, once the operator window is open and nobody has pressed there for a moment, a
  // little at a time (render/warm-up/still-turn.ts); one at a time among the pages here (warmUpWaits).
  const toWarm =
    ready && context !== null && !warmed && !drawsAtOnce && !stage && !toldNoGpu && !context.warmUpWaits;
  useEffect(() => {
    if (!toWarm || began) return;
    let live = true;
    void hearHands()
      .then(() => stillTurn(() => sceneOf(rootRef.current), FIRST_TURN_MS))
      .then(() => {
        if (live) setBegan(true);
      });
    return () => {
      live = false;
    };
  }, [toWarm, began]);
  // A cue that comes while this screen draws its warm-up in place of the show (below) is said ready at once
  // (bh-cue-main F2, alpha.29; as the stream's page since audm): it is black until then and joins the show where the
  // engine's clock is, so a screen opened mid-show never holds Go or a crossfade for its warm-up
  // (render/video/start/warming-cue.ts). Warm already, loaded again (LOADED_AGAIN) or a Stage screen: its first frame says it.
  // So is one a key and fill group's screen draws none of under Blackout or the Wallpaper (K27, alpha.29: K19's hall
  // twin): render/Scene.tsx draws nothing of the show there (`off`), so its first frame never came and Go was refused
  // until Cancel. Such a pair draws no background (looks.ts roleLook), so never the video; one whose Look draws it joins
  // where the engine's clock is once Go takes the cover off. Only that role, and only under a cover: otherwise its own
  // first frame says it, as before (render/video/start/warming-cue.ts keyedCovered).
  const cueWhileWarming = cueSaidWhileWarming(
    state?.videoCue,
    Boolean(context && fontsReady && (!ready || keyedCovered(context.role, state))),
  );
  useEffect(() => {
    if (cueWhileWarming) reportVideoCue(cueWhileWarming, 'picture', true);
  }, [cueWhileWarming]);
  usePaintTiming(rootRef, ready);
  useFrameReports(context?.display?.refreshHz ?? 60, ready);
  // The Lower Thirds studio's fonts once the show is drawn here (Session 55): never with this screen's own start, which
  // they kept from its screen longer (PERF-1).
  useEffect(() => {
    if (!ready) return;
    return preloadStudioFontsOnceDrawn();
  }, [ready]);
  // The alpha.29 templates' designs too, at an idle moment then (template-designs.ts): the first template on this
  // screen never loads them during its own entrance, and never with this screen's own start.
  useEffect(() => {
    if (!ready) return;
    return preloadTemplateDesignsOnceDrawn29();
  }, [ready]);
  // And what draws an effect on the graphics chip (three-effects.ts), which a warm-up of its own loads: with none
  // (alpha.31), the first Max lower third or transition here never waits for it. A slow computer plays none of
  // them, and keeps the memory.
  useEffect(() => {
    if (!ready || stage || chipless) return;
    return onceDrawnAndIdle(() => {
      if (effectsChip()) void loadThreeBackends().catch(() => undefined);
    });
  }, [ready, stage, chipless]);
  // And the lower thirds with a story of their own: each drawn once, unseen, while the show stands still.
  useEffect(() => {
    if (!ready || stage || chipless) return;
    return onceDrawnAndIdle(readyFilms);
  }, [ready, stage, chipless]);
  // The older ones need no chip, and a slow computer's page the longest to read their code.
  useEffect(() => {
    if (!ready || stage) return;
    return onceDrawnAndIdle(readyAuthored);
  }, [ready, stage]);
  useEffect(() => {
    connectOutput();
    hearPointing();
    // Fonts first, so the first live slide never shows a fallback font.
    void preloadFonts().then(() => {
      setFontsReady(true);
      connectEngine('silent');
    });
  }, []);
  const canvas = { width: context?.canvasWidth ?? 1920, height: context?.canvasHeight ?? 1080 };
  const scaling = context?.scaling ?? 'fit';
  // This screen's geometry (x27): its whole picture zoomed, moved and pinned by its corners as one (the window's own
  // box, measured without the warp), its part of one wide picture, and the ramps over its overlaps. Nothing set: no
  // style, no part, nothing more drawn, the same page as before. The box is always there, so a change never mounts the
  // show again (the screen is never blank while it is adjusted).
  const geometry = context?.geometry ?? null;
  const part = geometry?.part ?? null;
  const windowBox = useElementSize(rootRef);
  const warp = warpTransform(geometry, windowBox);
  const warpStyle = useMemo(
    () => (warp === null ? undefined : { transform: warp, transformOrigin: '0 0' }),
    [warp],
  );
  // Warped out of square (a corner pinned: x27, the owner's Q60-20), the picture draws no clip under its warp: each
  // would make Chromium draw what it holds again, into a surface of its own, every frame (render/slide/canvas-clip.ts). The
  // window outside the picture is covered with black instead, unwarped (PictureFrame). A zoom and a move keep them.
  const clip = warpKeepsAxes(geometry, windowBox);
  const frame = clip ? null : shownQuad(canvas, windowBox, scaling, geometry);
  // With a graphics chip its fading pictures are layers of their own there, rastered once (render/slide/canvas-clip.ts).
  const ownLayers = !clip && !chipless;
  // What this screen shows: its group's settings in the live Look.
  const look = groupLookIn(state?.look, context?.groupId);
  // A key and fill group's screen draws the fill or the key.
  const matte = context?.role === 'keyfill' ? (context.feed ?? 'fill') : null;
  // A node's screen (its context carries how far its clock is from Main's; Main's own never does) draws no video
  // input or window in the picture-in-picture box: they are Main's computer's (Session 50). Nor before it knows.
  // Nor the Stage preview (alpha.23, QA23-STAGE8-1): it names them, as a tablet does, and opens no camera.
  const liveHere = context !== null && context.clockOffsetMs === undefined && context.preview !== true;
  // Drashti stopped (Session 54): black over it all from then, the same on every screen and node.
  const stop = useStopFade(state?.stopped);
  return (
    <div
      ref={rootRef}
      className="relative h-full w-full bg-black"
      data-testid="output-root"
      data-screen={context?.screenId ?? ''}
      // How this screen draws, as its context says (render/lower-third/chipless.ts): exact where a stage screen or a test switch
      // also skips the warm-up (X15, C2's review NIT).
      data-chipless={chipless ? 'true' : 'false'}
      data-role={context?.role ?? 'audience'}
      // What a stage screen shows (Session 55): the chosen layout, Standard, or the audience picture with Stage off.
      data-stage-shows={stage ? stageShows(state?.stage) : undefined}
      data-feed={matte ?? undefined}
      data-look={state?.look.id ?? ''}
      data-languages={look.languages?.join(',') ?? 'all'}
      data-slides={look.slides}
      data-movement={look.movement}
      // Ready to draw the show: its fonts loaded. How its GPU's warm-up stands is data-warm-up's (alpha.33).
      data-fonts={ready ? 'ready' : 'loading'}
      // None of its own once a hall screen here drew its warm-up whole (warmedHere): 'not-needed', as the stream's page.
      data-warm-up={
        stage ? 'none' : warmed ? 'done' : drawsAtOnce ? 'not-needed' : noGpu ? 'skipped' : 'warming'
      }
      // Its geometry (x27), once its context has brought one: none said when nothing is set.
      data-geometry={nothingSet(geometry) ? undefined : 'set'}
      data-grid={context?.grid === true ? 'on' : undefined}
    >
      {context && fontsReady && (ready ? began && !warmed && !stopped && !stage : true) && (
        // The warm-up draws as the show will, warped too (x27): the graphics chip makes those pipelines unseen.
        <PlacedInParent
          content={canvas}
          mode={scaling}
          part={part}
          style={warpStyle}
          clip={clip}
          wholePixels={clip}
          className="absolute inset-0"
        >
          <WarmUp
            page="output"
            canvas={canvas}
            scaling={scaling}
            matte={matte}
            hold={HOLD_WARM_UP}
            stop={toldNoGpu}
            gives={!HOLD_WARM_UP}
            show={() => sceneOf(rootRef.current)}
            onDone={warmedUp}
            onEnded={warmUpEnded}
            onStopped={warmUpStopped}
          />
        </PlacedInParent>
      )}
      {state && ready && !stop.black && (
        <SceneBoundary resetKey={rev}>
          {/* Main's way of writing the time (Sessions 31–36, I18N-8): a node in another time zone shows Main's. */}
          <ClockStyleContext.Provider value={context?.clockStyle ?? null}>
            <LiveHere.Provider value={liveHere}>
              {/* The Stage preview (alpha.23, QA23-STAGE8-1): no video input's capture, no input reports. */}
              <StagePreviewPage.Provider value={context?.preview === true}>
                <PlacedInParent
                  content={canvas}
                  mode={scaling}
                  part={part}
                  style={warpStyle}
                  clip={clip}
                  // The picture fills the screen on whole pixels: no line at its edges (render/slide/whole-pixels.ts).
                  // Not warped out of square: PictureFrame covers round the quad worked out as before.
                  wholePixels={clip}
                  className="absolute inset-0"
                >
                  <CanvasClip.Provider value={clip}>
                    <OwnLayers.Provider value={ownLayers}>
                      {stage ? (
                        <StageScreen
                          state={state}
                          look={look}
                          canvas={canvas}
                          hall={context.hall}
                          translationOutputId={context.screenId}
                          translationGroupId={context.groupId}
                        />
                      ) : (
                        <HallScene
                          state={state}
                          canvas={canvas}
                          scaling={scaling}
                          look={look}
                          matte={matte}
                          translationOutputId={context?.screenId}
                          translationGroupId={context?.groupId}
                        />
                      )}
                    </OwnLayers.Provider>
                  </CanvasClip.Provider>
                  {testThrow && <ThrowForTests />}
                  {/* The edge blend's ramps over everything it shows, and the grid while it is adjusted (x27). */}
                  {geometry && blends(geometry.blend) && (
                    <BlendRamps canvas={canvas} part={part} blend={geometry.blend} />
                  )}
                  {context?.grid === true && (
                    <GeometryGrid canvas={canvas} part={part} blend={geometry?.blend ?? null} />
                  )}
                </PlacedInParent>
              </StagePreviewPage.Provider>
            </LiveHere.Provider>
          </ClockStyleContext.Provider>
        </SceneBoundary>
      )}
      {/* Black over the window outside a picture warped out of square, which draws no clip of its own (x27). */}
      {frame && <PictureFrame quad={frame} box={windowBox} />}
      {stop.cover}
      {/* Stage screens show no pictures, so they load none ahead: but for a layout's audience picture
          (Session 50) and the audience picture with Stage off (Session 55), which load what comes next as the
          hall's screens do. */}
      {state && context && (!stage || stageDrawsHall(state.stage)) && (
        <Preloader
          next={state.next}
          canvas={canvas}
          pictures={state.pictures}
          sceneReady={ready}
          currentPictures={() => {
            if (matte !== null || stop.black) return null;
            if (!stage) return initialPicturesFor(state, look);
            const audience = hallView(state.look, context.hall);
            return audience.kind === 'hall' ? initialPicturesFor(state, audience.look) : null;
          }}
        />
      )}
      <IdentifyOverlay />
      {/* The operator window's "Turn Audience off?" (Session 51), over the picture while this output covers the
          controls; Keep these screens? (Session 50) over everything. */}
      <SwitchQuestion />
      <KeepQuestion />
    </div>
  );
}

// Tests only (a test switch's, never an installed Drashti's): the motion probe's record of this screen's frames.
startMotionProbeIfAsked(AUDIENCE_TRACKS);
// How much this computer's screens can draw, read once it is idle (render/warm-up/capability.ts, sc-plow).
followCapability();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
// The setup wizard's Identify: only a display's number across it, for a few seconds (no show).
const identify = new URLSearchParams(location.search).get('identify');
const sendError = (report: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(report);
createRoot(root, {
  onUncaughtError: reportRenderError('output', 'uncaught', sendError),
  onCaughtError: reportRenderError('output', 'caught', sendError),
}).render(
  <StrictMode>
    {identify ? (
      <DisplayNumber number={identify} label={new URLSearchParams(location.search).get('label') ?? ''} />
    ) : (
      <Output />
    )}
  </StrictMode>,
);

startLiveHealth();
