import { WindowTilesUnder } from '../../ui/panels/window-tiles-under';
import { PreparedTranslationStatus } from '../tools/PreparedTranslationStatus';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePractice, useShowRev, useShowState } from '../../practice/practice-store';
import { makeFirstKinds } from '../../render/warm-up/first-kinds';
import { preloadFonts, preloadWholeFonts } from '../../render/letters/fonts';
import { tellHands } from '../../render/warm-up/hands-off';
import { FIRST_TURN_MS, stillTurn } from '../../render/warm-up/still-turn';
import { onceDrawnAndIdle } from '../../render/warm-up/once-drawn-idle';
import { preloadStudioFontsOnceDrawn } from '../../render/letters/studio-fonts';
import { preloadTemplateDesignsOnceDrawn29 } from '../../render/lower-third/template/template-designs';
import { PlacedInParent } from '../../render/slide/Placed';
import { Scene } from '../../render/Scene';
import { type PipBand, PIP_NO_BAND } from '../../render/pip-box/pip';
import { SceneBoundary } from '../../render/SceneBoundary';
import { LIVE_WAITS, openingGone } from '../../opening/opening-gone';
import { WarmUp } from '../../render/warm-up/LazyWarmUp';
import type { WarmUpEnd } from '../../render/warm-up/WarmUp';
import { loadOnceDrawnAndIdle } from '../../render/warm-up/once-drawn-idle';
import { pauseClock } from '../../render/timer/clock';
import { useFirstGroupLook, useScreens } from '../../screens/screens-store';
import { LANG_NAMES } from '../../../../shared/slides/themes';
import type { EngineState, RepeatRun, TimerShow } from '../../../../shared/engine/state';
import { wallpaperMissingLive } from '../../../../shared/wallpapers/wallpaper-missing';
import { useWallpapers } from '../../wallpapers/wallpaper-store';
import { LOWER_THIRD_MAX_LINES, lowerThirdOf } from '../../../../shared/screens/program';
import { useStream } from '../../stream/stream-store';
import { missingFontsOf } from '../../render/letters/font-probe';
import { stopRepeat } from '../../playlists/rows/repeat-actions';
import { Badge } from '../../ui/drawing/Badge';
import { Button } from '../../ui/buttons/Button';
import { cx } from '../../ui/drawing/cx';
import { LIVE_CORNERS, LIVE_CORNERS_BOX, liveCornerClass } from '../../ui/drawing/signature';
import './live-corners.css';
import { AlertTriangle, Eraser, Repeat2, Square, Timer } from '../../ui/drawing/icons';
import { dispatch } from '../actions';
import { connectDrawingMode, useDrawingMode } from '../layout/drawing-mode';
import { ZoomablePreview } from './LiveZoom';
import { useNow } from '../../render/timer/useNow';
import { useWhatIsThis } from '../../help/WhatIsThis';
import { HOLD_WARM_UP, NO_GPU_ENDS_HOLD, SKIP_WARM_UP } from '../../render/warm-up/warm-up-mode';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import { PipDragHandle, PipLiveStrip } from '../pip/PipLive';
import { PanelKindKeeper, PanelWarmUp } from '../start/PanelWarmUp';
import { useInputNamed } from '../../video-inputs/video-inputs-store';
import { notOnScreensNow } from '../../../../shared/screens/not-on-screens';
import { connectNotOnScreens, useNotOnScreens } from '../top-bar/not-on-screens-store';

/**
 * What the audience sees, drawn by the same Scene component the outputs use,
 * on the canvas of the first screen (1920 x 1080 when none is set up). The
 * picture is for the eyes; the header and the window's title say it in words.
 * A kirtan's slide shows the languages of the first audience group, and
 * says so under the picture (each group can show its own).
 */
/**
 * How many of the live slide's lines a lower third shows, where one is drawn now (the stream's Camera and
 * words, or a key and fill group, which draws slides as a lower third: Session 55), when it is fewer than the slide has
 * (Sessions 31–36, SLD-8: "Lower third shows 6 of 8 lines").
 */
function useLowerThirdShort(state: EngineState | null): { shown: number; total: number } | null {
  const groups = useScreens((s) => s.snapshot?.groups);
  const stream = useStream((s) => s.status);
  const slide = state?.layers.slide?.slide;
  if (!state || !slide) return null;
  const places = (groups ?? []).flatMap((g) => {
    const look = state.look.groups[g.id];
    if (g.role === 'stream')
      return stream?.programOn && stream.layout === 'camera' ? [look?.languages ?? null] : [];
    return look?.slides === 'lowerThird' ? [look.languages] : [];
  });
  const total = Math.max(0, ...places.map((languages) => lowerThirdOf(slide, languages).total));
  return total > LOWER_THIRD_MAX_LINES ? { shown: LOWER_THIRD_MAX_LINES, total } : null;
}

/**
 * The LIVE word (the LIVE column audit's L10, O2): the column's own label size (12 px; at 11 px it was the column's
 * smallest word, so the column read the levels first), its words' colour while lit and muted while not, changing in the
 * same frame as the frame does, never faded. Its red is its dot's (liveDotClass): the frame's red is 3:1, a frame's
 * colour, not a word's.
 */
export const LIVE_WORD = 'relative flex-1 text-xs font-bold tracking-wider uppercase';
export const liveWordClass = (lit: boolean): string => cx(LIVE_WORD, lit ? 'text-fg' : 'text-muted');

/**
 * LIVE's dot before its word, as Up next's bhagwa dot is before its own (ui/drawing/signature.ts UP_NEXT_DOT): the frame's red
 * while something is on the screens, its quiet edge while nothing is, in the same frame as the frame and its corners.
 */
export const liveDotClass = (lit: boolean): string =>
  cx(
    'mr-1.5 inline-block size-1.5 rounded-full align-middle forced-colors:hidden',
    lit ? 'bg-live-edge' : 'bg-line-strong',
  );

/** A hall screen's warm-up, one opened meanwhile too, goes before LIVE's. Main not answering holds nothing. */
const hallsFirst = () => window.drashti.app.liveWarmUp('turn').catch(() => undefined);

/**
 * LIVE's picture. The time bar for what plays is under Next and Back instead (operator/App.tsx), so they never move when
 * something starts playing (Session 54's review).
 */
export function LivePreview({
  oops = null,
}: {
  /**
   * At the end of the LIVE word's line: Oops in the practice show (alpha.28 UI P5, Direction A; operator/keys/NextBack.tsx),
   * the live zoom's buttons in the show (operator/live/PersistentLive.tsx).
   */
  oops?: ReactNode;
} = {}) {
  // The show, or the practice show while it is on (Session 26g: drawn here, never on a screen).
  const state = useShowState('live');
  const rev = useShowRev('live');
  const practising = usePractice((s) => s.on);
  const help = useWhatIsThis('live');
  // As the first audience group shows it in the live Look (its layers, languages and slide style).
  const audience = useFirstGroupLook('audience');
  const translationGroupId = useScreens(
    (value) => value.snapshot?.groups.find((group) => group.role === 'audience')?.id,
  );
  const audienceOutputId = useScreens(
    (value) => value.snapshot?.groups.find((group) => group.role === 'audience')?.screens[0]?.id,
  );
  const first = useScreens((s) => s.snapshot?.groups.flatMap((g) => g.screens)[0]);
  useEffect(() => {
    connectDrawingMode();
    connectNotOnScreens();
    // Once drawn: each face asked for has the whole window's styles worked out again (its own came first, main.tsx).
    return onceDrawnAndIdle(() => void preloadFonts());
  }, []);
  const canvas = { width: first?.canvasWidth ?? 1920, height: first?.canvasHeight ?? 1080 };
  const scaling = first?.scaling ?? 'fit';
  const blackout = state?.blackout ?? false;
  // The picture-in-picture box alone is something on the screens too (Session 50).
  const somethingUp = state
    ? state.layers.slide !== null || state.layers.background !== null || state.layers.pip !== null
    : false;
  // LIVE's frame red (and its viewfinder's corners): something on the screens, and not Black-out.
  const lit = somethingUp && !blackout;
  // The GPU warmed up, unseen, under what LIVE draws from its first frame (Session 27, render/warm-up/WarmUp.tsx; alpha.33:
  // LIVE stood black for 13 s at each start on an older iMac, its wallpaper in the hall). Only a test that keeps the
  // warm-up drawn has it in the show's place, until anything is up.
  const drawsSomething =
    state !== null && (somethingUp || state.layers.messages.length > 0 || state.wallpaper);
  const [warmed, setWarmed] = useState(SKIP_WARM_UP);
  const warmedUp = useCallback(() => {
    setWarmed(true);
  }, []);
  if (HOLD_WARM_UP && drawsSomething && !warmed) setWarmed(true);
  // The page hears Main's GPU choice even when a test asks LIVE to keep warming.
  const chipless = useDrawingMode((s) => s.chipless);
  const noGpu = chipless && (!HOLD_WARM_UP || NO_GPU_ENDS_HOLD);
  // A warm-up begun before then is stopped, and the show waits for its last step (Session 58, h-black2, fault 2: drawn
  // at once, the show's first frames came with their tiles missing, black then 256-px parts, for up to 3.3 s).
  const [began, setBegan] = useState(false);
  const [stopped, setStopped] = useState(false);
  const warmUpStopped = useCallback(() => {
    setStopped(true);
  }, []);
  // The Stream panel's warm-up ends as the picture's frames do, before the warm-up's last step (a28-fix-cover-pipelines):
  // its own layers in the LIVE box have the box's rounded clip drawn apart from the picture, as it never is on air, and
  // that step draws the first Cover's shade under that clip as the show will (render/warm-up/WarmUp.tsx settleNativeCover).
  const [panelWarmUp, setPanelWarmUp] = useState<'to-come' | 'drawn' | 'over'>(
    HOLD_WARM_UP ? 'drawn' : 'to-come',
  );
  const panelWarmUpEnded = useCallback((_how: WarmUpEnd, _ms: number, _atOnce?: boolean, whole?: boolean) => {
    setPanelWarmUp('over');
    // Drawn whole, it is kept for the next start (Main's outputs/warm-up/warmed-before.ts).
    if (whole === true) void window.drashti.app.liveWarmUp('whole').catch(() => undefined);
  }, []);
  const panelWarmUpComes = useCallback(() => {
    setPanelWarmUp('drawn');
  }, []);
  // None at a start whose drawing an earlier one already made (alpha.31): asked before it begins, and not begun until
  // answered, once the hall's screens have warmed up. Asked once the window has drawn and is idle, as the warm-up itself
  // comes (LazyWarmUp.tsx): the hall's have begun theirs by then. A test that keeps the warm-up drawn still sees it.
  const [asked, setAsked] = useState(HOLD_WARM_UP);
  // Nor before the opening has gone (opening/opening-gone.ts), nor while somebody is at work in the window: it gives way
  // to them to its end (render/warm-up/still-turn.ts).
  const box = useRef<HTMLDivElement>(null);
  const [tilesUnder, setTilesUnder] = useState<HTMLElement | null>(null);
  const scene = useCallback(
    () => box.current?.querySelector<HTMLElement>('[data-testid="scene"]') ?? null,
    [],
  );
  useEffect(() => {
    if (HOLD_WARM_UP) return;
    let live = true;
    // Looked for now, while it is over the window: with a hall screen's warm-up before this one, the answer comes later.
    const opened = tellHands();
    const gone = openingGone().then(opened);
    const answered = async (counts: boolean) => {
      if (!counts) {
        await gone;
        await stillTurn(scene, FIRST_TURN_MS);
      }
      if (!live) return;
      if (counts) setWarmed(true);
      setAsked(true);
    };
    void loadOnceDrawnAndIdle(() => Promise.resolve())
      .then(() => window.drashti.app.liveWarmUp('asks'))
      .then(answered, () => answered(false));
    return () => {
      live = false;
    };
  }, [scene]);
  const warming =
    !warmed && !(HOLD_WARM_UP && drawsSomething) && !practising && !(noGpu && (!began || stopped));
  // The show waits for a held one alone.
  const inPlace = HOLD_WARM_UP && warming;
  if (warming && asked && !began) setBegan(true);
  // Release the warm-up's clock before rendering the show's children into the existing preview box.
  // On a cut the warm-up's passive cleanup can run after the show's first render (NG-1).
  const [showReady, setShowReady] = useState(!inPlace);
  // The band of standard messages LIVE's picture draws (alpha.28): the box's handle is where the box is drawn, clear of it.
  const [band, setBand] = useState<PipBand>(PIP_NO_BAND);
  useLayoutEffect(() => {
    if (inPlace || showReady) return;
    pauseClock(null);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- commit the warm-up's removal before drawing from the live clock
    setShowReady(true);
  }, [inPlace, showReady]);
  const showing = !inPlace && showReady;
  // The Lower Thirds studio's fonts once the LIVE picture draws the show (Session 55): never with the window's start.
  // This window's own whole before them, or each of theirs lays the whole window out again (render/letters/fonts.ts).
  // With nothing up they wait for the warm-up still, as ever.
  const settled = !warming || drawsSomething;
  useEffect(() => {
    if (!settled) return;
    return preloadStudioFontsOnceDrawn(preloadWholeFonts);
  }, [settled]);
  // The alpha.29 templates' designs too, at an idle moment then (template-designs.ts): never with the window's start.
  useEffect(() => {
    if (!settled) return;
    return preloadTemplateDesignsOnceDrawn29();
  }, [settled]);
  // Then what the graphics chip has not drawn yet, while nothing at all is up or streamed (first-kinds.ts).
  const streamed = useStream((s) => s.status?.programOn ?? false);
  const nothingUp =
    state !== null &&
    !drawsSomething &&
    state.layers.lowerThird === null &&
    !state.layers.timer &&
    !streamed &&
    !practising;
  useEffect(() => {
    if (warming || !nothingUp || chipless || SKIP_WARM_UP) return;
    return makeFirstKinds();
  }, [warming, nothingUp, chipless]);
  // Keep the frame at the controls' full width and always 16:9: alpha.28's UI (Direction A, ui29 R1 and P4e, the owner's
  // "Compact LIVE block") gave the owner's 1280 × 720 its whole picture back, and CI's 1024 × 645 and Windows' unsized
  // 1008 × 681 too, the block round it compact there (ui-live-size.spec.ts). alpha.25's 112 px strip is gone.
  const pictureBox = 'relative aspect-video w-full';
  const picture = (
    <>
      {/* The same scene as the outputs: if it fails as it draws, the preview is black (the rest of
            the window carries on) and tries again with the next change (Session 23). */}
      <SceneBoundary resetKey={rev} fallbackClassName={cx(pictureBox, 'bg-black')}>
        <PlacedInParent sameFrame content={canvas} mode="fit" className={pictureBox}>
          {/* Marked as to come meanwhile: the opening never holds for it. */}
          {warming && !asked && <div hidden data-warm-up={LIVE_WAITS} />}
          {warming && asked && (
            // Its covers in a box of their own, under the show.
            <div className="absolute inset-0 isolate">
              <WindowTilesUnder.Provider value={tilesUnder}>
                <WarmUp
                  page="live"
                  canvas={canvas}
                  scaling={scaling}
                  hold={HOLD_WARM_UP}
                  stop={noGpu}
                  chipless={chipless}
                  gives={!HOLD_WARM_UP}
                  show={scene}
                  after={hallsFirst}
                  onNative={panelWarmUpComes}
                  onDone={warmedUp}
                  onEnded={panelWarmUpEnded}
                  onStopped={warmUpStopped}
                />
              </WindowTilesUnder.Provider>
            </div>
          )}
          {state && showing && (
            <Scene
              state={state}
              canvas={canvas}
              scaling={scaling}
              annotate
              // Its own work for a cue's Go moment after its cued picture's start, which it tells (QA23-CUELIVE-1).
              cueStartFirst
              cueStartTeller
              translationGroupId={translationGroupId}
              translationOutputId={audienceOutputId}
              {...(audience ? { look: audience.look } : {})}
              onBand={setBand}
            />
          )}
          {/* The picture-in-picture box, to drag anywhere on the screen (Session 50): the show's, never practice's. */}
          {state && showing && !practising && (
            <PipDragHandle
              state={state}
              canvas={canvas}
              look={audience?.look ?? DEFAULT_LIVE_GROUP_LOOK}
              band={band}
            />
          )}
        </PlacedInParent>
      </SceneBoundary>
    </>
  );
  return (
    // Its top and the gap under the LIVE word give where LIVE's room is short (LiveColumn.tsx GIVE_SLOTS).
    <section
      aria-labelledby="live-preview-title"
      className="operator-live-preview space-y-2"
      data-live-give="top"
    >
      <div
        className="@container/live-line group/live-line mb-[calc(0.5rem_-_var(--live-give-gap,0px))] flex h-6 items-center gap-2"
        data-covered={blackout ? '' : undefined}
        data-live-give="gap"
      >
        {/* LIVE (Session 26a: it said "On the screens now", with a Next preview under it). */}
        <h2 id="live-preview-title" className={liveWordClass(lit)} data-lit={lit ? 'true' : 'false'}>
          <span aria-hidden="true" data-testid="live-dot" className={liveDotClass(lit)} />
          LIVE
          {/* The Stream panel's primary kept in the GPU's cache, unseen (Session 60, X21: operator/start/PanelWarmUp.tsx). */}
          {!chipless && <PanelKindKeeper />}
        </h2>
        {/* Oops at the line's end (alpha.28 UI P5): the ? that comes with Help, and Black-out, never move it. */}
        {/* LIVE is said once, by the top bar's badge (alpha.24, uitop): here its red frame says it; Black-out in words. */}
        {blackout && <Badge tone="live">Black-out</Badge>}
        {help.button}
        {oops}
      </div>
      {/* LIVE's own rows (Repeat Slides, a timer alone, the audience's timer) and lines are under the show controls
          since alpha.24 (lead 2's liverows: LiveLines below), as the cued video's card and the live zoom's buttons are
          (cuestill), so the picture, Back, Next and Oops never move as one comes or goes. */}
      {/* The frame and its viewfinder's four corners (alpha.28, P12 Signature 3, the owner's "viewfinder corners on
          LIVE"): just outside the frame's edge, never over the picture, LIVE's red while something is on the screens
          and the frame's quiet edge while nothing is, changing in the same frame as the screens (ui/drawing/signature.ts).
          The same in the compact LIVE block below 700 px tall: the frame is the same there. */}
      <div className="relative">
        <div
          className={cx(
            // The live border and its red underglow come and go in the same frame as the screens: no fade.
            // Its full-width frame stays aligned with Back and Next, and Up next's line under them, in every window.
            'relative overflow-hidden rounded-lg border-2 bg-black',
            lit ? 'border-live-edge shadow-live' : 'border-line-strong shadow-card',
          )}
          ref={box}
          data-testid="live-preview"
          data-show-control
          data-a11y-picture
          aria-hidden="true"
        >
          {/* The Stream panel's own drawing, warmed with the picture's, unseen under it, at its own size on whole pixels
            (Session 60, X21: operator/start/PanelWarmUp.tsx); gone at once where Chromium draws without a graphics chip
            (nothing to warm: the warm-up's last step there draws nothing but black), and before that last step. */}
          {!HOLD_WARM_UP && warming && asked && panelWarmUp === 'drawn' && !chipless && <PanelWarmUp />}
          {!HOLD_WARM_UP && warming && asked && (
            <div ref={setTilesUnder} className="absolute inset-0 isolate" />
          )}
          {practising ? (
            picture
          ) : (
            <ZoomablePreview canvas={canvas} scaling={scaling}>
              {picture}
            </ZoomablePreview>
          )}
          {/* A held one's over it, as its picture is black (a test's alone). */}
          {inPlace && asked && panelWarmUp === 'drawn' && !chipless && <PanelWarmUp />}
        </div>
        <span
          aria-hidden="true"
          data-testid="live-corners"
          data-lit={lit ? 'true' : 'false'}
          className={LIVE_CORNERS_BOX}
        >
          {LIVE_CORNERS.map((corner) => (
            <span key={corner} data-corner={corner} className={liveCornerClass(corner, lit)} />
          ))}
        </span>
      </div>
    </section>
  );
}

/**
 * LIVE's own rows and lines (alpha.24, lead 2's liverows; a25 list item 27): Repeat Slides going round, a timer alone,
 * the audience's timer, the prepared translation's word, the picture-in-picture strip, and the lines that say what the
 * screens do not show as LIVE does (a font, a video input or a file missing, "Starting on …", what a screen could not
 * play, the languages, the lower third's lines) and the slide's time left. Under the show controls (operator/App.tsx,
 * simple/SimpleApp.tsx, practice/PracticeShow.tsx): until alpha.24 the rows came above LIVE's picture and the rest
 * between it and Next and Back, so each moved the picture, Back, Next and Oops (and the cued video's Go) as it came
 * and went. Gone while it has none, so it keeps no room at rest.
 */
export function LiveLines({ part = 'all' }: { part?: 'all' | 'warnings' | 'details' } = {}) {
  const state = useShowState();
  const lowerThirdShort = useLowerThirdShort(state);
  const live = state?.layers.slide?.slide;
  // Fonts the live slide names that this computer does not have (Sessions 31–36, I18N-1).
  const missingFonts = live
    ? [
        ...new Set(
          live.elements.flatMap((e) => (e.kind === 'text' && e.text.trim() !== '' ? missingFontsOf(e) : [])),
        ),
      ]
    : [];
  // The live slide's background cue named a video input this computer had none of (Session 51): said while Media
  // still has none of that name, never after one is added or named so (the slide's word stays until its cues run
  // again), and not before the window has read the list.
  const inputMissing = state?.layers.slide?.inputMissing ?? null;
  const stillMissing = useInputNamed(inputMissing) === null && inputMissing !== null;
  // Its background cue's file was missing as it went up (Session 52), named as the library names it: said while the
  // slide is up, until its cues run again. Its sound cue's file the same (Session 53).
  const fileMissing = state?.layers.slide?.fileMissing ?? null;
  const soundMissing = state?.layers.slide?.soundMissing ?? null;
  // The chosen wallpaper's pictures gone from the library (QA24-WALLBLACK-1): why LIVE is black with nothing up (or
  // under the Wallpaper), said while it is (the show's, never practice's).
  const chosenWallpaper = useWallpapers(
    (s) => s.view?.wallpapers.find((w) => w.id === s.view?.chosenId) ?? null,
  );
  const practising = usePractice((s) => s.on);
  // The videos up that one of this computer's screens could not play (alpha.23, a22-halldrop): LIVE shows them, the
  // screens named do not, so it says so while each stays up (the show's, never practice's).
  const notOnList = useNotOnScreens((s) => s.list);
  const notOn = practising ? [] : notOnScreensNow(notOnList, state);
  const wallpaperGone = !practising && state !== null ? wallpaperMissingLive(state, chosenWallpaper) : null;
  const audience = useFirstGroupLook('audience');
  const shownAs = audience?.look.languages
    ? { name: audience.name, languages: audience.look.languages }
    : null;
  return (
    <div
      className="space-y-2 px-3 pt-2 empty:hidden"
      data-testid={part === 'details' ? 'live-detail-lines' : 'live-lines'}
    >
      {part !== 'warnings' && (
        <>
          {state?.repeat && <Repeating run={state.repeat} />}
          {state?.layers.slide?.timer && <TimerAlone shown={state.layers.slide.timer} />}
          {state?.layers.timer && <AudienceTimerUp state={state} />}
          <PreparedTranslationStatus state={state} />
          <PipLiveStrip />
          {shownAs && state?.layers.slide?.slide.kirtan && (
            <p className="text-xs text-muted" data-testid="preview-languages">
              As “{shownAs.name}” shows it: {shownAs.languages.map((l) => LANG_NAMES[l]).join(', ')}
            </p>
          )}
        </>
      )}
      {part !== 'details' && (
        <>
          {missingFonts.length > 0 && (
            <WarnLine testId="live-missing-font">
              Font not on this computer: {missingFonts.join(', ')}
            </WarnLine>
          )}
          {/* The live slide named a video input this computer has none of (Session 51). */}
          {stillMissing && (
            <WarnLine testId="live-input-missing">
              Video input not on this computer: “{inputMissing}”. The background stays as it was.
            </WarnLine>
          )}
          {/* The live slide's background file is missing (Session 52): not found at import, or deleted from the library. */}
          {fileMissing !== null && (
            <WarnLine testId="live-file-missing">
              File missing: “{fileMissing}”. The background stays as it was.
            </WarnLine>
          )}
          {/* The chosen wallpaper's pictures are missing (QA24-WALLBLACK-1): the screens show black with nothing up. */}
          {wallpaperGone !== null && <WarnLine testId="live-wallpaper-missing">{wallpaperGone}</WarnLine>}
          {/* The live slide's sound file is missing (Session 53): nothing went on the audio layer for it. */}
          {soundMissing !== null && (
            <WarnLine testId="live-sound-missing">
              File missing: “{soundMissing}”. The sound stays as it was.
            </WarnLine>
          )}
          {/* While a screen waits for a video's first frame (the owner's QA23-HALLDROP-1 (a)). */}
          {notOn.flatMap((e) =>
            e.starting ? (
              <p
                key={`${e.mediaId}@${String(e.startedAt)}:starting`}
                className="text-xs text-muted"
                data-testid="live-starting"
              >
                {e.starting}
              </p>
            ) : (
              []
            ),
          )}
          {notOn.flatMap((e) =>
            e.lines.map((line) => (
              <WarnLine key={`${e.mediaId}@${String(e.startedAt)}:${line}`} testId="live-not-on-screens">
                {line}
              </WarnLine>
            )),
          )}
          {lowerThirdShort && (
            <WarnLine testId="preview-lower-third">
              Lower third shows {lowerThirdShort.shown} of {lowerThirdShort.total} lines
            </WarnLine>
          )}
        </>
      )}
      {part !== 'warnings' && state?.autoAdvance && <TimeLeft count={state.autoAdvance} />}
    </div>
  );
}

/**
 * A line under LIVE that says what the screens do not show as LIVE does (the LIVE column audit's L11): its warning sign
 * before its words, as the slide's time left has its timer, so it never rests on colour alone. The sign is 13 px in the
 * line's 16 px, so the line is no taller; its words are as they were.
 */
function WarnLine({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-warning-fg" data-testid={testId}>
      <AlertTriangle size={13} aria-hidden="true" className="mt-px shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Repeat Slides going round (Session 26d): which, and Stop (Esc does the same), the slide staying up. */
function Repeating({ run }: { run: RepeatRun }) {
  return (
    <div
      role="status"
      data-testid="live-repeating"
      className="flex min-h-9 items-center gap-2 rounded-md border border-line bg-panel-2 py-1 pr-1 pl-2 text-xs"
    >
      <Repeat2 size={14} aria-hidden="true" className="shrink-0 text-muted" />
      <span className="min-w-0 flex-1 truncate" title={run.name}>
        <span className="font-bold">Repeating</span> · {run.name}
      </span>
      <Button size="sm" icon={Square} data-testid="live-repeat-stop" onClick={() => void stopRepeat()}>
        Stop (Esc)
      </Button>
    </div>
  );
}

/** A timer shown alone in the slide's place (Session 50): which, and Take off (Clear slide does the same). */
function TimerAlone({ shown }: { shown: TimerShow }) {
  return (
    <div
      role="status"
      data-testid="live-timer"
      className="flex min-h-9 items-center gap-2 rounded-md border border-line bg-panel-2 py-1 pr-1 pl-2 text-xs"
    >
      <Timer size={14} aria-hidden="true" className="shrink-0 text-muted" />
      <span className="min-w-0 flex-1 truncate" title={shown.name}>
        <span className="font-bold">Timer</span> · {shown.name}
      </span>
      {/* A show control (the release lead's bug hunt, S3-1): it changes what the hall sees, at once, never moving. */}
      <Button
        size="sm"
        icon={Eraser}
        instant
        data-testid="live-timer-off"
        onClick={() => void dispatch({ type: 'clearLayer', layer: 'slide' })}
      >
        Take off
      </Button>
    </div>
  );
}

/** A timer for the audience up (Session 55, Part 15): which, and Hide. */
function AudienceTimerUp({ state }: { state: EngineState }) {
  const up = state.layers.timer;
  const name = up ? (state.timers.find((t) => t.id === up.timerId)?.name ?? 'Timer') : '';
  return (
    <div
      role="status"
      data-testid="live-audience-timer"
      className="flex min-h-9 items-center gap-2 rounded-md border border-line bg-panel-2 py-1 pr-1 pl-2 text-xs"
    >
      <Timer size={14} aria-hidden="true" className="shrink-0 text-muted" />
      <span className="min-w-0 flex-1 truncate" title={name}>
        <span className="font-bold">Timer for the audience</span> · {name}
      </span>
      {/* A show control (the release lead's bug hunt, S3-1): it changes what the hall sees, at once, never moving. */}
      <Button
        size="sm"
        icon={Eraser}
        instant
        data-testid="live-audience-timer-off"
        onClick={() => void dispatch({ type: 'hideAudienceTimer' })}
      >
        Hide
      </Button>
    </div>
  );
}

/** The slide moves on by itself: how long it has left, in words and as a bar. */
function TimeLeft({ count }: { count: { startedAt: number; durationMs: number } }) {
  const now = useNow(250);
  const left = Math.max(0, count.startedAt + count.durationMs - now);
  const seconds = Math.ceil(left / 1000);
  const done = Math.min(1, Math.max(0, 1 - left / count.durationMs));
  return (
    <div
      role="timer"
      data-testid="auto-advance"
      data-left={seconds}
      aria-label={`Moves on by itself in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`}
      className="space-y-1"
    >
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Timer size={13} aria-hidden="true" />
        Moves on by itself in <span className="font-bold text-fg tabular-nums">{formatSeconds(seconds)}</span>
      </p>
      <div className="h-1 overflow-hidden rounded-full bg-panel-3" aria-hidden="true">
        {/* Drawn by its transform, not its width (the LIVE column audit's L15): four steps a second, no layout. */}
        <div
          className="h-full w-full origin-left bg-accent"
          style={{ transform: `scaleX(${String(done)})` }}
        />
      </div>
    </div>
  );
}

/** 0:07, 1:30. */
const formatSeconds = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
