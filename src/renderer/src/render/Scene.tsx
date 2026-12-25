import { useCuedStart } from './video/start/useCuedStart';
import type { VideoCue, VideoCrossfade } from '../../../shared/video-and-sound/video-cue';
import {
  preparedOutputState,
  translationBottom,
  translationTop,
} from '../../../shared/slides/prepared-output-state';
import type { CSSProperties, ReactNode, ComponentProps } from 'react';
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CalendarDay } from '../../../shared/calendar/calendar';
import { samvatText } from '../../../shared/calendar/calendar';
import type { BackgroundLayer, EngineState, MessageItem, PipLayer } from '../../../shared/engine/state';
import { nothingUpBehindBox } from '../../../shared/engine/state';
import type { GroupLayer, LiveGroupLook, Movement } from '../../../shared/controls/looks';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../shared/controls/looks';
import type { TimerState } from '../../../shared/messages-and-timers/timers';
import type { Size } from '../../../shared/screens/scaling';
import type { ScalingMode } from '../../../shared/screens/screens';
import { BackgroundMedia } from './wallpaper/BackgroundMedia';
import { slotKey } from './wallpaper/background-slots';
import { CanvasClip } from './slide/canvas-clip';
import { useEntrance } from './transition/entrance';
import { NothingUp, nothingUpShows, WallpaperCover } from './wallpaper/NothingUp';
import { LANG_FONT_STACK } from './letters/fonts';
import { OWN_DIRECTION, textLang } from './letters/lang';
import { keyOf, MEDIA_WAIT_MS, SlideLayerView } from './slide/SlideLayerView';
import { SlideLowerThird } from './lower-third/LowerThird';
import { LowerThirdView } from './lower-third/LowerThirdView';
import { knownPictures } from './slide/known-pictures';
import { BackgroundBox, ScreenPictures } from './slide/picture-looks';
import { TimerText } from './timer/TimerText';
import { useLiveHere } from './slide/live-here';
import {
  type PipBand,
  pipMainPlaces,
  pipOnePlayer,
  type PipPicture,
  pipPlayerKey,
  type PipRun,
  pipShownFor,
  pipShowsHere,
  type PipSlot,
} from './pip-box/pip';
import { pipLayoutFrameAt } from './pip-box/pip-layout';
import {
  PipBox,
  type PipHolder,
  pipPlayer,
  PipPlayerSpot,
  PipPlayerView,
  PipShowFrame,
  PipSourcePicture,
  usePipMainDissolve,
  usePipRun,
} from './pip-box/PipLayerView';
import { MESSAGE_BAND, MESSAGE_TEXT } from '../../../shared/screens/safe-areas';
import { bandSidePx } from './slide/title-safe';
import { useHeightOf } from './slide/height-of';
import { AudienceTimerView } from './timer/AudienceTimer';
import { HallMessages } from './slide/HallMessages';
import { CaptionsView } from './captions-line/CaptionsView';

/** A message's words, live timers and today's Samvat date. */
function MessageText({
  message,
  timers,
  calendar,
}: {
  message: MessageItem;
  timers: readonly TimerState[];
  calendar: CalendarDay | null;
}) {
  if (!message.parts) return <>{message.text}</>;
  return (
    <>
      {message.parts.map((part, i) =>
        part.kind === 'text' ? (
          <span key={i}>{part.text}</span>
        ) : part.kind === 'timer' ? (
          <TimerText key={i} timer={timers.find((t) => t.id === part.timerId)} />
        ) : (
          <span key={i} lang={part.lang} data-samvat={part.lang}>
            {samvatText(calendar, part.lang)}
          </span>
        ),
      )}
    </>
  );
}

/** The messages along the bottom of the picture (at the top over a lower third, as in the stream's Camera layout). */
export function MessageBanner({
  messages,
  timers,
  calendar = null,
  canvas,
  at = 'bottom',
  movement = 'calm',
}: {
  messages: MessageItem[];
  timers: readonly TimerState[];
  /** Today's calendar entry, for a message's Samvat field. */
  calendar?: CalendarDay | null;
  canvas: Size;
  at?: 'top' | 'bottom';
  /** How this screen's group moves (Session 27): the banner's entrance. */
  movement?: Movement;
}) {
  const size = Math.round(canvas.height * MESSAGE_TEXT);
  const ref = useRef<HTMLDivElement>(null);
  // In from when the first of its messages went up (Session 27); another joining, or an update, never
  // plays it again. A message put back after a restart has no time: the banner is simply there.
  const times = messages.map((m) => m.shownAt);
  const start = times.some((t) => t === undefined) ? undefined : Math.min(...(times as number[]));
  useEntrance(ref, start, at === 'top' ? 'banner-top' : 'banner', movement, canvas.height / 1080);
  return (
    <div
      ref={ref}
      data-layer="messages"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        [at]: 0,
        padding: `${String(size * 0.5)}px ${String(bandSidePx(canvas, size))}px`,
        background: 'rgba(0, 0, 0, 0.72)',
        color: '#ffffff',
        fontFamily: LANG_FONT_STACK.default,
        fontSize: size,
        fontWeight: 500,
        textAlign: 'center',
        // A long web address has no space to break at: it ran out of the picture (alpha.31).
        overflowWrap: 'anywhere',
      }}
    >
      {messages.map((m, i) => (
        <span key={m.id} data-message={m.id}>
          {i > 0 && '   ·   '}
          {/* Its words' language (Sessions 31–36, I18N-4), by their letters. */}
          <span lang={textLang(m.text)} style={OWN_DIRECTION}>
            <MessageText message={m} timers={timers} calendar={calendar} />
          </span>
        </span>
      ))}
    </div>
  );
}

const FULL = { position: 'absolute', inset: 0 } as const;

/** Room between the standard messages' band and a lower third above it: a share of the picture's height. */
const BAND_GAP = 0.02;
/** The Wallpaper's picture coming, after a clear: drawn already, out of sight until it has come (Q60-31 (3)). */
const FULL_UNSEEN = { position: 'absolute', inset: 0, visibility: 'hidden' } as const;

/**
 * How long what the background drew may stay after it was cleared, while the Wallpaper's picture comes over it
 * (Q60-31 (3), the lead's "at most 1 s"): past it, the Wallpaper shows as it is.
 */
const HOLD_FOR_WALLPAPER_MS = 1000;

/**
 * The background layer as a screen draws it: a colour, a picture or a video. On the main picture, or in the
 * picture-in-picture box when the box and the main picture are swapped (Session 50). Session 50: section 1's video
 * input background is drawn here too, in either place.
 */
function BackgroundPicture({
  background,
  annotate,
  movement,
  onDrawn,
  cue,
  crossfade,
  opaqueCanvas = false,
  cueStartFirst = false,
  cueStartTeller = false,
  covered = false,
}: {
  opaqueCanvas?: boolean;
  covered?: boolean;
  /** The operator window's previews (QA23-CUELIVE-1): their work for a cue's Go moment after LIVE's picture's start. */
  cueStartFirst?: boolean;
  /** LIVE's preview alone: its cued picture says when it has started at Go (render/video/start/cue-started.ts). */
  cueStartTeller?: boolean;
  cue?: VideoCue | null;
  crossfade?: VideoCrossfade | null;
  background: BackgroundLayer | null;
  annotate: boolean;
  movement: Movement;
  /** Told which background is drawn now (the main picture's alone: render/wallpaper/BackgroundMedia.tsx). */
  onDrawn?: (key: string | null) => void;
}) {
  // A scheduled Cue has a decoded frame already, but keeps the previous colour until its Go moment.
  const [keptColor, setKeptColor] = useState<string | null>(
    background?.kind === 'color' ? background.color : null,
  );
  if (background?.kind === 'color' && keptColor !== background.color) setKeptColor(background.color);
  const drawn = useCallback(
    (key: string | null) => {
      if (key !== null) setKeptColor(null);
      onDrawn?.(key);
    },
    [onDrawn],
  );
  const color = background?.kind === 'media' && background.cueId ? keptColor : null;
  return (
    <>
      {color !== null && (
        <div data-cue-underlay="" style={{ position: 'absolute', inset: 0, background: color }} />
      )}
      {background?.kind === 'color' && (
        <div
          data-layer="background"
          style={{ position: 'absolute', inset: 0, background: background.color }}
        />
      )}
      <BackgroundMedia
        layer={background}
        annotate={annotate}
        movement={movement}
        onDrawn={drawn}
        cue={cue}
        crossfade={crossfade}
        opaqueCanvas={opaqueCanvas}
        cueStartFirst={cueStartFirst}
        cueStartTeller={cueStartTeller}
        covered={covered}
      />
    </>
  );
}

/**
 * One of the main picture's pictures (Session 50): always in its own place, so a background or a slide never
 * loads again as the box comes and goes; drawn, or ready unseen while a swap goes out (render/pip-box/pip.ts pipPlaces).
 * Session 52: in a swap, the one that changes there dissolves into the one replacing it in the box's time, never
 * a cut at the middle, the upper of the two added light for light over the other (render/pip-box/pip.ts pipMainPlaces):
 * opacity alone, the two adding up to the whole picture at every moment with nothing laid under them, the same on
 * every screen, a key and fill pair's too. Session 51 moved it with the box, whole on the screen's black.
 */
function MainSlot({
  slot,
  swap,
  children,
}: {
  slot: PipSlot | undefined;
  /**
   * The box up's run (null when this screen draws none), the screen's canvas, and its hold of a swap for its new
   * pictures (pip10).
   */
  swap: { run: PipRun | null; canvas: Size; holder: PipHolder };
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  usePipMainDissolve(ref, swap.run, slot?.dissolve, swap.canvas, swap.holder);
  if (!slot) return null;
  return (
    <div
      ref={ref}
      data-pip-main={slot.picture}
      data-pip-ready={slot.shown ? undefined : ''}
      data-pip-dissolve={slot.dissolve}
      style={{
        ...FULL,
        visibility: slot.shown ? undefined : 'hidden',
        mixBlendMode: slot.adds ? 'plus-lighter' : undefined,
      }}
    >
      {children}
    </div>
  );
}

/**
 * Everything one screen shows, drawn on that screen's canvas (in canvas
 * pixels). Bottom to top: background, slide, the picture-in-picture box (Session 50), a lower third (Session 44,
 * on the pictures it is for), messages, the Wallpaper (Session 55, in the Logo's place), black-out.
 * The operator preview and every output use this same component; the preview sets `annotate` to mark problems the
 * audience never sees. What a screen shows of it is its group's settings (`look`: its layers, languages and slide
 * style, by its role and its languages in Screens). With nothing up, render/wallpaper/NothingUp.tsx says what shows (Part 6's
 * chosen wallpaper; black with none chosen). The announcements ticker along the bottom went after alpha.25.
 */
const SceneBody = memo(function SceneBody({
  state: rawState,
  canvas,
  scaling,
  annotate = false,
  look = DEFAULT_LIVE_GROUP_LOOK,
  matte = null,
  place = 'hall',
  captions = true,
  picturesFirst = place === 'stream',
  cueStartFirst = false,
  cueStartTeller = false,
  engineState,
  onBand,
}: {
  state: EngineState;
  canvas: Size;
  scaling: ScalingMode;
  annotate?: boolean;
  /** This screen's group's settings (every layer and language when left out). */
  look?: LiveGroupLook;
  /**
   * A key and fill pair's half: the fill is the picture, black where empty;
   * the key is white wherever the fill has something, by its opacity, black
   * elsewhere. Black-out and the Wallpaper are for the hall: they take the
   * graphics off (nothing to key).
   */
  matte?: 'fill' | 'key' | null;
  /** Which picture this is, for a lower third (Session 44): a hall screen, or the stream (a key and fill pair feeds it). */
  place?: 'hall' | 'stream';
  /**
   * Draw live captions (Session 55, Part 10) by `place`: the stream always, a hall screen only when chosen. Off where
   * the screen draws its own (a stage screen's audience picture, the stream's Camera layout).
   */
  captions?: boolean;
  /**
   * A slide drawn only once its pictures can be drawn, keeping what is on screen until then (3 s at most): the stream's
   * page (Session 58, Q57-35) and the hall's screens (Session 59, X19, output/HallScene.tsx). Left out: the stream only.
   */
  picturesFirst?: boolean;
  /**
   * The operator window's LIVE preview and Screens previews (QA23-CUELIVE-1): their own React work for a cue's Go
   * moment runs after LIVE's cued picture has started, never ahead of it: LIVE's own slot's activation once its rate is
   * set at Go; the scene's swap and a Screens preview's activation once its first moving frame is shown (golive). On
   * alpha.22's gate 3 (CI's Mac) LIVE's picture set its rate 23-27 ms after Go behind the operator window's work. Every
   * screen as before.
   */
  cueStartFirst?: boolean;
  /**
   * LIVE's preview alone (QA23-CUELIVE-1): its cued picture tells the window when it has started at Go; the window's
   * previews set to `cueStartFirst` wait for that (250 ms past Go at the latest).
   */
  cueStartTeller?: boolean;
  /** The engine's own state that `state` was prepared from (Scene's): LIVE's keeper compares those (QA23-CUELIVE-1). */
  engineState?: EngineState;
  translationOutputId?: string;
  translationGroupId?: string | null;
  /**
   * LIVE's preview (alpha.28): told the band of standard messages this picture draws as it changes, so the box's drag
   * handle is where the box is drawn, clear of it (operator/pip/PipLive.tsx).
   */
  onBand?: (band: PipBand) => void;
}) {
  const state = useCuedStart(rawState, cueStartFirst, engineState ?? rawState);
  const captionRoot = useRef<HTMLDivElement>(null);
  // Clipped at the canvas's edges, but on a screen warped out of square (x27: render/slide/canvas-clip.ts).
  const canvasClip = useContext(CanvasClip);
  const { layers } = state;
  const shown = (layer: GroupLayer) => look.layers.includes(layer);
  // A group's lower third (a key and fill pair's) keeps the bottom: messages go along the top (as in the stream's
  // Camera layout).
  const lowerThirds = look.slides === 'lowerThird';
  const background = shown('background') ? layers.background : null;
  // Key and fill: black-out and the Wallpaper take the graphics off; the key draws every colour white, by its opacity.
  const keyed = matte !== null;
  const off = keyed && (state.blackout || state.wallpaper);
  // What the background draws now, as BackgroundMedia tells it before each painting (Q60-31, the owner's video bug): a
  // new picture or video is waited on until its first frame, what the hall saw staying until then (below).
  const [drawnKey, setDrawnKey] = useState<string | null>(null);
  const wantedKey = background?.kind === 'media' || background?.kind === 'input' ? slotKey(background) : null;
  // Nothing of the background drawn yet (none before it): the screen shows what it shows with nothing up meanwhile.
  const nothingDrawnYet = wantedKey !== null && drawnKey === null;
  // The slide drawn now, as its layer tells before each painting (alpha.31): one coming in waits for its pictures (X19,
  // 3 s at most), and what the hall saw stays until then too, never black. The first one a screen draws is taken as drawn.
  const slideKey = layers.slide !== null && shown('slide') ? keyOf(layers.slide) : null;
  const [drawnSlide, setDrawnSlide] = useState<string | null>(slideKey);
  // Black-out or the Wallpaper that the engine took off as a new background or a slide went up stays until that
  // background's first frame, or until the slide is drawn: never the picture it hid, never black. A key and fill pair
  // draws no cover.
  const coverNow: 'blackout' | 'wallpaper' | null = keyed
    ? null
    : state.blackout
      ? 'blackout'
      : state.wallpaper
        ? 'wallpaper'
        : null;
  const [covers, setCovers] = useState<{
    was: 'blackout' | 'wallpaper' | null;
    key: string | null;
    slide: string | null;
    held: { cover: 'blackout' | 'wallpaper'; until: string } | null;
  }>(() => ({ was: coverNow, key: wantedKey, slide: slideKey, held: null }));
  if (covers.was !== coverNow || covers.key !== wantedKey || covers.slide !== slideKey) {
    let held = covers.held;
    if (held !== null && held.until !== wantedKey && held.until !== slideKey) {
      // Next pressed again while it waits: it waits for the new one, never uncovering what it hid. Gone if taken off.
      const next = held.until === covers.slide ? slideKey : wantedKey;
      held = next === null ? null : { ...held, until: next };
    }
    // Black-out or the Wallpaper pressed while it waits: that one is what the hall sees, and what stays.
    if (held !== null && coverNow !== null) held = { ...held, cover: coverNow };
    if (covers.was !== null && coverNow === null) {
      if (wantedKey !== null && wantedKey !== covers.key) held = { cover: covers.was, until: wantedKey };
      else if (slideKey !== null && slideKey !== covers.slide) held = { cover: covers.was, until: slideKey };
    }
    setCovers({ was: coverNow, key: wantedKey, slide: slideKey, held });
  }
  // The picture-in-picture box (Session 50, render/pip-box/pip.ts): where this group's role shows it (else drawn as if
  // there were none), a video input only on this computer's own pages, and the slides in it only
  // while a slide is up and the group shows the slides.
  const live = useLiveHere();
  const boxHere = (box: PipLayer | null): box is PipLayer =>
    box !== null &&
    pipShownFor(look) &&
    pipShowsHere(box.source, live) &&
    (box.source.kind !== 'slides' || (layers.slide !== null && shown('slide')));
  // Worked out at every drawing from the engine's time, kept while it draws the same (Session 51).
  // A swap held for its new pictures on this screen (pip10): the box and the main picture's dissolve wait together.
  const [run, refreshRun, holder] = usePipRun(layers.pip, state.pipOff, look.movement, canvas);
  const up = boxHere(layers.pip) ? layers.pip : null;
  // A box of the slides comes with its first one, never black and empty; what the hall saw stays until then. A cover
  // does not wait for it.
  const boxComing = up?.source.kind === 'slides' && !up.swapped && drawnSlide === null;
  const slideComing = slideKey !== null && up?.source.kind !== 'slides' && drawnSlide !== slideKey;
  const heldUntil = covers.held?.until;
  const heldCover =
    covers.held !== null &&
    ((heldUntil === wantedKey && drawnKey !== wantedKey) || (heldUntil === slideKey && slideComing))
      ? covers.held.cover
      : null;
  // What the hall sees over the layers: what it hides is never seen going, as the next thing takes it off.
  const hidden = coverNow !== null || heldCover !== null;
  // Over once what it waited for is drawn (or a box has the slides): it never comes back by itself.
  if (
    covers.held !== null &&
    heldCover === null &&
    covers.was === coverNow &&
    covers.key === wantedKey &&
    covers.slide === slideKey
  )
    setCovers({ ...covers, held: null });
  // A cover that waits for a background (one whose file is slow, or cannot come) keeps a slide hidden no longer than a
  // slide waits for its own pictures: then it waits for the slide alone.
  const overSlide = heldCover !== null && heldUntil === wantedKey && slideKey !== null;
  useEffect(() => {
    if (!overSlide) return;
    // eslint-disable-next-line no-restricted-syntax -- decides no frame: only how long a cover may wait over a slide
    const cap = setTimeout(() => {
      setCovers((c) => ({
        ...c,
        held: c.held !== null && c.slide !== null ? { ...c.held, until: c.slide } : null,
      }));
    }, MEDIA_WAIT_MS);
    return () => {
      clearTimeout(cap);
    };
  }, [overSlide, heldUntil]);
  // One player for a video in the box, moved between the box and the main picture (pip10, A wave: PipPlayerView);
  // none where there is no page to move it on (a drawing to markup: the tests'), drawn there as before.
  const [player] = useState(() => (typeof document === 'undefined' ? null : pipPlayer()));
  // Nothing on the main picture: no background drawn (none, or its first frame not come) and no slide (none, or its
  // pictures not come with no slide before it).
  const mainEmpty =
    (background === null || nothingDrawnYet) &&
    (slideKey === null || boxComing || (slideComing && drawnSlide === null));
  // Nothing up on these screens (the box counts), as the scene says it (data-nothing-up): what shows then (Session 55,
  // render/wallpaper/NothingUp.tsx: Part 6's chosen wallpaper; black with none chosen).
  // Q60-51 (the owner's "never black", x52's A11): with the box up over a background whose first frame has not come,
  // what shows with nothing up stays under the box until it does; not with the box swapped into the background's
  // place (its own picture is there). QA24-WALLBLACK-2 (the owner's A, alpha.24): so does a box over nothing else, so
  // the chosen wallpaper stays behind it as it comes and goes, never black: the one rule, shared/engine/state.ts
  // nothingUpBehindBox, which LIVE's line for a missing wallpaper and the PiP preview follow too.
  const nothingUpNow = mainEmpty && nothingUpBehindBox(up) ? nothingUpShows(state) : null;
  // Where it is drawn (QA24-WALLBLACK-2, lead 2's option A): in the main picture's background place, so with a box up
  // it is the background a Swap and a Swap back dissolve (render/pip-box/pip.ts pipMainPlaces), never a cut and never black;
  // kept there unseen while the box is swapped, as the background is (keptBackground), so it is whole at once when it
  // comes back. One place with a box or none, so it is never drawn again as the box comes and goes.
  const nothingDrawn = mainEmpty ? nothingUpShows(state) : null;
  // Back to the Wallpaper (Clear background, a video's end, one that could not play coming off; Q60-31 (3), the
  // lead's): the Wallpaper's picture is read again as it comes back, and the screen showed black meanwhile. Now what the
  // background drew stays, the Wallpaper out of sight over it, until its picture has come (NothingUp's onDrawn), at
  // most HOLD_FOR_WALLPAPER_MS: never black between. Only when something was drawn, and a wallpaper is chosen.
  // Followed by what it holds, not by the object (a page's copy of the state may give the same background anew).
  const backgroundNow = background === null ? null : JSON.stringify(background);
  const [back, setBack] = useState<{
    was: BackgroundLayer | null;
    wasNow: string | null;
    keep: BackgroundLayer | null;
    /** A slide came in the change that took the background off: what it drew stays until that one, or the next, is drawn. */
    slide: boolean;
    n: number;
    done: boolean;
  }>(() => ({ was: background, wasNow: backgroundNow, keep: null, slide: false, n: 0, done: true }));
  if (back.wasNow !== backgroundNow) {
    // None that a cover hid until this change: the hall had not seen it.
    const unseen = covers.was !== null || covers.held !== null;
    const keep = background === null && back.was !== null && drawnKey !== null && !unseen ? back.was : null;
    setBack({
      was: background,
      wasNow: backgroundNow,
      keep,
      // Clear background pressed by itself while a slide waits behind another's words: it goes at once, as pressed.
      slide: slideComing && (drawnSlide === null || slideKey !== covers.slide),
      n: back.n + 1,
      done: keep === null,
    });
  }
  // The slides going into a box: the slide the hall saw on the main picture goes out as the box comes in, never cut to
  // black (alpha.31, render/pip-box/pip.ts pipMainPlaces); one a cover hid until this change is not seen going.
  const slidesBox = up?.source.kind === 'slides' ? up.shownAt : null;
  const [into, setInto] = useState({ box: slidesBox, leaves: false });
  if (into.box !== slidesBox)
    setInto({ box: slidesBox, leaves: drawnSlide !== null && covers.was === null && covers.held === null });
  const holding =
    back.keep !== null && ((slideComing && back.slide) || (!back.done && nothingUpNow === 'wallpaper'));
  // Over once it holds nothing: the background never comes back when a slide drawn since is taken off.
  if (back.keep !== null && !holding && back.wasNow === backgroundNow)
    setBack({ ...back, keep: null, done: true });
  const endHold = useCallback((n: number) => {
    setBack((b) => (b.n === n && !b.done ? { ...b, done: true } : b));
  }, []);
  const holdN = back.n;
  useEffect(() => {
    if (!holding) return;
    // eslint-disable-next-line no-restricted-syntax -- decides no frame: only how long what was up may wait under the Wallpaper
    const cap = setTimeout(() => {
      endHold(holdN);
    }, HOLD_FOR_WALLPAPER_MS);
    return () => {
      clearTimeout(cap);
    };
  }, [holding, holdN, endHold]);
  const wallpaperDrawn = useCallback(() => {
    endHold(holdN);
  }, [endHold, holdN]);
  // The band of standard messages as tall as it is drawn (alpha.27, ui-output12): a long message takes two lines, and a
  // message with its own look in the same row keeps clear of all of it. One line's guess until it is measured.
  // Measured again as the canvas changes, before it is drawn (alpha.28, fix-output-places): its lines change with it,
  // and a ResizeObserver's measure came a frame or more later, the row's band over the band's new line till then.
  const standard = shown('messages') ? layers.messages.filter((m) => !m.look) : [];
  const standardDrawn = useHeightOf(
    captionRoot,
    '[data-layer="messages"]',
    `${String(canvas.width)}x${String(canvas.height)}|${standard.map((m) => `${m.id}:${m.text}`).join('|')}`,
  );
  const standardBand =
    standard.length === 0 ? 0 : standardDrawn > 0 ? standardDrawn : Math.round(canvas.height * MESSAGE_BAND);
  // When the band went up: its first message's time up (none for one put back with no time).
  const bandTimes = standard.flatMap((m) => (m.shownAt === undefined ? [] : [m.shownAt]));
  const bandSince =
    bandTimes.length > 0 && bandTimes.length === standard.length ? Math.min(...bandTimes) : undefined;
  // Along the top over a lower third, else along the bottom: a box in a corner along it keeps clear of it (alpha.28).
  const bandAt = lowerThirds ? 'top' : 'bottom';
  useEffect(() => {
    onBand?.({ at: bandAt, height: standardBand });
  }, [onBand, bandAt, standardBand]);
  // Under Black-out or the Wallpaper, a box moves to its place with no glide, as a lower third does.
  const covered = state.blackout || state.wallpaper;
  const content: CSSProperties = matte === 'key' ? { ...FULL, filter: 'brightness(0) invert(1)' } : FULL;
  // The pictures' looks and the live zoom, as the state carries them (Session 26e): every screen alike.
  // Which can draw no see-through pixel too (X11): a deck's moving slide over one is backed without a chip.
  // One just gone from the state is still drawn while it fades out: it stays as it was (alpha.31, known-pictures.ts).
  const [keptPictures, setKeptPictures] = useState(() => knownPictures(null, state));
  const known = knownPictures(keptPictures, state);
  if (known !== keptPictures) setKeptPictures(known);
  const pictures = useMemo(
    () => ({
      pictures: known.pictures,
      liveZoom: known.zoom,
      ...(known.opaque.length > 0 ? { opaque: known.opaque } : {}),
      // Sound and picture…'s Shape (alpha.20, x55): the videos drawn in a shape of their own.
      videoShapes: known.shapes,
    }),
    [known],
  );
  // The box as drawn: the one up, or the one going out (Take off) over the main picture, already whole again.
  const boxRun = run.layer !== null && boxHere(run.layer) ? run : null;
  // The main picture as the box up has it; while it swaps, as drawn (they change places at the swap's middle),
  // the picture that changes there dissolving into the one replacing it in the box's time (Session 52,
  // render/pip-box/pip.ts pipMainPlaces).
  const upRun = up !== null && run.layer === up ? run : null;
  // In a layout, or moving into or out of one (alpha.28, P10): the pictures stay in their boxes (a swap moves the
  // boxes), the slides made smaller into theirs (PipShowFrame), over the layout's colour.
  const laidRun =
    boxRun !== null && (boxRun.layer?.layout !== undefined || boxRun.from?.layout !== undefined)
      ? boxRun
      : null;
  const inLayout = up?.layout !== undefined || laidRun !== null;
  const main = inLayout
    ? pipMainPlaces(up?.source.kind ?? null, null, false)
    : pipMainPlaces(up?.source.kind ?? null, upRun, up?.swapped ?? false, into.leaves);
  const layoutColour = laidRun
    ? (pipLayoutFrameAt(laidRun, holder.timeOf(laidRun), canvas)?.background ?? null)
    : null;
  const swap = { run: upRun, canvas, holder };
  // While it dissolves, the main picture's pictures blend with each other only, in a group of their own, then go
  // over the screen's black as one, as a slide's dissolve does.
  const dissolving = main.some((s) => s.adds === true);
  const slotOf = (picture: PipPicture) => main.find((s) => s.picture === picture);
  // The box's video as one player (pip10, A wave): the box up's, else the one going out.
  const played = up ?? boxRun?.layer ?? null;
  const playerKey = player !== null && played !== null && pipOnePlayer(played) ? pipPlayerKey(played) : null;
  const playedBy = (layer: PipLayer) => playerKey !== null && pipPlayerKey(layer) === playerKey;
  /** One of the screen's pictures in the box, at the box's size: the slide there as designed, made small. */
  const inBox = (picture: PipPicture, size: Size, seen: boolean): ReactNode => {
    if (picture === 'background')
      return (
        <BackgroundPicture
          background={background}
          annotate={false}
          movement={look.movement}
          covered={hidden}
        />
      );
    if (picture === 'slide')
      return (
        <SlideLayerView
          layer={shown('slide') ? layers.slide : null}
          canvas={size}
          scaling={scaling}
          languages={look.languages}
          slides="designed"
          movement={look.movement}
          // A Timer on the slide in the box counts from the state drawn, as the main picture's does (Session 50).
          timers={state.timers}
          // The stream's page and the hall's screens draw a slide only once its pictures can be drawn (X19).
          picturesFirst={picturesFirst}
          covered={hidden}
          onDrawn={setDrawnSlide}
        />
      );
    const box = boxRun?.layer;
    // A video from Media: the one player, at the box's size here while the box shows it (pip10, A wave).
    if (player && box && playedBy(box)) return <PipPlayerSpot player={player} shown={seen} size={size} />;
    // A video in it between its file's start and end points, the engine's (Session 53).
    return box ? (
      <PipSourcePicture
        source={box.source}
        shownAt={box.shownAt}
        clips={box.clips}
        seeks={box.seeks}
        size={size}
      />
    ) : null;
  };
  return (
    <ScreenPictures.Provider value={pictures}>
      <div
        ref={captionRoot}
        data-testid="scene"
        data-canvas={`${canvas.width}x${canvas.height}`}
        data-look-layers={look.layers.join(',')}
        data-movement={look.movement}
        data-pip={up ? (up.swapped ? 'swapped' : 'up') : 'none'}
        data-nothing-up={nothingUpNow ?? undefined}
        style={{
          position: 'relative',
          width: canvas.width,
          height: canvas.height,
          overflow: canvasClip ? 'hidden' : undefined,
          background: '#000000',
          // Select All with no field focused would tint LIVE's picture, and LIVE is what the hall shows (alpha.31).
          userSelect: 'none',
        }}
      >
        <div data-matte={matte ?? undefined} data-off={off ? 'true' : undefined} style={content}>
          {!off && (
            <>
              <div style={{ ...FULL, isolation: dissolving ? 'isolate' : undefined }}>
                {/* The main picture and the box, alone in a group of their own while a layout orders them (P10). */}
                <div data-pip-stack="" style={{ ...FULL, isolation: laidRun ? 'isolate' : undefined }}>
                  {layoutColour !== null && (
                    <div data-pip-layout-background="" style={{ ...FULL, background: layoutColour }} />
                  )}
                  <PipShowFrame run={laidRun} canvas={canvas} holder={holder}>
                    <MainSlot slot={slotOf('background')} swap={swap}>
                      {/* What shows with nothing up, in the background's place (above), while a background comes (Q60-51):
                      UNDER it (alpha.27, a-noblack), the new picture unseen until drawn and coming in over it, as over
                      the picture before. Drawn over it, the new video was hidden while its first frames came, and CI's
                      Windows showed one black frame as the Wallpaper went (Main's read: 31 of 31 tries). */}
                      {nothingDrawn && (
                        <div
                          data-wallpaper-coming={holding ? 'true' : undefined}
                          style={holding ? FULL_UNSEEN : FULL}
                        >
                          <NothingUp
                            shows={nothingDrawn}
                            state={state}
                            canvas={canvas}
                            onDrawn={wallpaperDrawn}
                          />
                        </div>
                      )}
                      {/* The canvas, for a turned or cropped picture placed from the first frame (Session 55, Part 5). */}
                      <BackgroundBox.Provider value={canvas}>
                        <BackgroundPicture
                          cue={state.videoCue}
                          crossfade={state.videoCrossfade}
                          opaqueCanvas={!keyed}
                          background={holding ? back.keep : background}
                          annotate={annotate}
                          movement={look.movement}
                          onDrawn={setDrawnKey}
                          covered={hidden}
                          cueStartFirst={cueStartFirst}
                          cueStartTeller={cueStartTeller}
                        />
                      </BackgroundBox.Provider>
                    </MainSlot>
                    {/* The box's own picture in the background's place, once swapped (Session 50), a video between its
                    file's start and end points as in the box (Session 53). */}
                    <MainSlot slot={slotOf('source')} swap={swap}>
                      {up &&
                        // A video from Media: the one player, whole here from the swap's middle (pip10, A wave).
                        (player && playedBy(up) ? (
                          <PipPlayerSpot
                            player={player}
                            shown={slotOf('source')?.shown === true}
                            size={canvas}
                          />
                        ) : (
                          <PipSourcePicture
                            source={up.source}
                            shownAt={up.shownAt}
                            clips={up.clips}
                            seeks={up.seeks}
                            size={canvas}
                          />
                        ))}
                    </MainSlot>
                    <MainSlot slot={slotOf('slide')} swap={swap}>
                      <SlideLayerView
                        layer={shown('slide') ? layers.slide : null}
                        canvas={canvas}
                        scaling={scaling}
                        languages={look.languages}
                        slides={look.slides}
                        movement={look.movement}
                        // A timer shown alone fades out as it came on; its Timers' time from this state (Session 50).
                        leaving={shown('slide') ? state.slideOff : null}
                        timers={state.timers}
                        // The stream's page and the hall's screens draw a slide only once its pictures can be drawn (X19).
                        picturesFirst={picturesFirst}
                        covered={hidden}
                        onDrawn={setDrawnSlide}
                      />
                      {lowerThirds && shown('slide') && (
                        <SlideLowerThird
                          layer={layers.slide}
                          slideOff={state.slideOff}
                          languages={look.languages}
                          canvas={canvas}
                          movement={look.movement}
                          covered={hidden}
                        />
                      )}
                    </MainSlot>
                  </PipShowFrame>
                  {player && played !== null && playerKey !== null && (
                    <PipPlayerView key={playerKey} player={player} layer={played} canvas={canvas} />
                  )}
                  {boxRun && (
                    <PipBox
                      run={boxRun}
                      onRun={refreshRun}
                      canvas={canvas}
                      draw={inBox}
                      unseen={boxComing}
                      holder={holder}
                      // In a corner along the band of standard messages, clear of it, keeping its margin (alpha.28).
                      band={{ at: bandAt, height: standardBand }}
                      bandSince={covered ? undefined : bandSince}
                      bandOff={!covered && standard.length === 0 ? state.standardBandOff : undefined}
                    />
                  )}
                </div>
                <LowerThirdView
                  layer={layers.lowerThird}
                  off={state.lowerThirdOff}
                  // The Take's one predecessor (engine state, runtime only): a Pro or Max one takes over from it.
                  takeover={state.lowerThirdTakeover ?? null}
                  // The Takes into it: a rapid Take carries a running handover on; a hide during one takes both out.
                  takeovers={state.lowerThirdTakeovers ?? null}
                  canvas={canvas}
                  // Under Black-out's or the Wallpaper's cover (each drawn below, at once and opaque, over the layers): a
                  // still one's loop waits (sc-pout). Only the Wallpaper's own pictures fade, one into the next.
                  covered={(state.blackout || state.wallpaper || heldCover !== null) && !keyed}
                  // The room's Movement, as the preview and every other layer here (owner ruling 15 Dec 2026).
                  movement={look.movement}
                  place={matte === null ? place : 'stream'}
                  // Clear of the band of standard messages along the bottom, a little above it.
                  lift={
                    !lowerThirds && standardBand > 0 ? standardBand + Math.round(canvas.height * BAND_GAP) : 0
                  }
                  // Moved up to it as the band comes in, and back down as it goes, under no cover (alpha.27).
                  bandSince={!lowerThirds && !state.blackout && !state.wallpaper ? bandSince : undefined}
                  bandOff={
                    !lowerThirds && !state.blackout && !state.wallpaper && standard.length === 0
                      ? state.standardBandOff
                      : undefined
                  }
                />
                {/* A timer for the audience (Session 55, Part 15): over what is up, or over the wallpaper. */}
                <AudienceTimerView
                  state={state}
                  layer={layers.timer}
                  off={state.timerOff}
                  timers={state.timers}
                  canvas={canvas}
                  // In a corner, clear of the band of standard messages along its edge.
                  lift={lowerThirds ? 0 : standardBand}
                  drop={lowerThirds ? standardBand : 0}
                  // An animated one is not drawn under a cover, as the lower third's loop waits.
                  covered={(state.blackout || state.wallpaper || heldCover !== null) && !keyed}
                />
                {/* The band along the bottom: messages with the standard look, as every message was before. */}
                {standard.length > 0 && (
                  <MessageBanner
                    messages={standard}
                    timers={state.timers}
                    calendar={state.calendar}
                    canvas={canvas}
                    at={lowerThirds ? 'top' : 'bottom'}
                    movement={look.movement}
                  />
                )}
                {/* Messages with a look of their own (Session 55): each in its place, coming and going as it says. */}
                {shown('messages') && (
                  <HallMessages
                    messages={layers.messages}
                    leaving={state.messagesOff}
                    timers={state.timers}
                    calendar={state.calendar}
                    canvas={canvas}
                    // Clear of the band of standard messages: above it along the bottom, below it along the top.
                    lift={lowerThirds ? 0 : standardBand}
                    drop={lowerThirds ? standardBand : 0}
                  />
                )}
                {/* Live captions (Session 55, Part 10). */}
                {captions && (
                  <CaptionsView
                    state={state}
                    canvas={canvas}
                    screen={matte === null ? place : 'stream'}
                    videoRoot={captionRoot}
                  />
                )}
              </div>
              {(state.wallpaper || heldCover === 'wallpaper') && !keyed && (
                // The Wallpaper instead of the picture (Session 55, Part 13, in the Logo's place): drawn over the
                // layers, which carry on underneath, so taking it off brings back exactly what was there. Black-out
                // covers it in turn.
                <WallpaperCover state={state} canvas={canvas} />
              )}
            </>
          )}
        </div>
        {(state.blackout || heldCover === 'blackout') && !keyed && (
          <div
            data-layer="blackout"
            data-testid="blackout"
            style={{ position: 'absolute', inset: 0, background: '#000000' }}
          />
        )}
      </div>
    </ScreenPictures.Provider>
  );
});

/** Project checked words before entering the existing scene's memoized drawing paths. */
export const Scene = memo(function Scene(props: ComponentProps<typeof SceneBody>) {
  const sourceHeight =
    props.state.layers.slide?.slide.height ??
    (props.state.next?.kind === 'slide' ? props.state.next.slide.height : props.canvas.height);
  const state = useMemo(
    () =>
      preparedOutputState(props.state, {
        ...(props.translationGroupId ? { groupId: props.translationGroupId } : {}),
        ...(props.translationOutputId ? { outputId: props.translationOutputId } : {}),
        blockedBelow: translationBottom(props.state, sourceHeight, props.place ?? 'hall'),
        blockedAbove: translationTop(props.state, sourceHeight, props.place ?? 'hall'),
        canvas: props.canvas,
        scaling: props.scaling,
      }),
    [
      props.state,
      props.translationGroupId,
      props.translationOutputId,
      sourceHeight,
      props.canvas,
      props.scaling,
      props.place,
    ],
  );
  return <SceneBody {...props} state={state} engineState={props.state} />;
});
