import type { CSSProperties, ReactNode, RefObject } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { PipLayer, PipSource, VideoClips, VideoSeeks } from '../../../../shared/engine/state';
import type { Movement } from '../../../../shared/controls/looks';
import type { MediaElement } from '../../../../shared/slides/model';
import { shapedFrame } from '../../../../shared/video-and-sound/video-shape';
import type { Size } from '../../../../shared/screens/scaling';
import { clockHeld, clockJumps, engineNow, onClockJump } from '../timer/clock';
import { liftGlideOffset, liftGlideTransform, useBandGlide } from '../transition/lift-glide';
import {
  keptPipRun,
  NO_PIP_HOLD,
  type PipHold,
  pipHoldJumped,
  pipHoldNext,
  pipMainOpacity,
  type PipPicture,
  pipPlaces,
  pipPlayerHome,
  type PipBand,
  pipClearOfBand,
  PIP_NO_BAND,
  pipPose,
  pipRect,
  type PipRun,
  pipRunAt,
  pipRunLater,
  pipTime,
  poseTransform,
  samePipRun,
} from './pip';
import { KeptVideo } from '../video/KeptVideo';
import { pipLayoutFrameAt, pipShowTransform } from './pip-layout';
import { ElementView } from '../slide/SlideView';
import { useInputReport, useVideoInput } from '../video/video-input';
import { shapeFor, useVideoShapes } from '../video/video-shape';

/*
 * The picture-in-picture box on a screen (Session 50, render/pip-box/pip.ts): a 16:9 box over the props and under the
 * lower third and messages, with a thin border and rounded corners when chosen (a border-radius
 * clipping it and a border over it: no shadow, no filter). It comes in from when it went up, swaps and moves
 * from its last change, and goes out from when it was taken off, each frame worked out from the engine's clock;
 * only its opacity and transform move, and in a swap the main picture dissolves in its time (Session 52,
 * usePipMainDissolve; Session 51 moved it with the box). Black-out and the logo cover it, as they cover the slide.
 * A video in it plays muted from when it went up, between its file's start and end points (Session 53); a video
 * input is opened as every picture of it is (render/video/video-input.ts), video only.
 */

const FULL: CSSProperties = { position: 'absolute', inset: 0 };
const BLACK: CSSProperties = { ...FULL, background: '#000000' };

/**
 * A screen's hold of the box's swap for its new pictures (pip10, alpha.27, the owner's review item 3; render/pip-box/pip.ts
 * pipHoldNext): one for each screen, kept across its drawings, read by the box and by the main picture's dissolve, so
 * both wait and go on together. Never while the clock is held or paused (a test's moment, the warm-up: drawn exactly
 * as the time says); a jump of the clock ends one.
 */
export interface PipHolder {
  /** The time this page draws a run by: its swap's, held; the engine's otherwise (the box going out included). */
  timeOf: (run: Pick<PipRun, 'phase' | 'layer'> | null) => number;
  /** The time this page works the box up out from (render/pip-box/pip.ts pipTime). */
  now: (layer: PipLayer | null) => number;
  /** After a frame of the box's run: held for its new pictures (`ready`), or not. */
  frame: (run: PipRun, ready: () => boolean) => void;
}

export function pipHolder(): PipHolder {
  let hold: PipHold = NO_PIP_HOLD;
  let jumps = clockJumps();
  const sync = () => {
    const now = clockJumps();
    if (now === jumps) return;
    jumps = now;
    hold = pipHoldJumped(hold);
  };
  const now = (layer: PipLayer | null) => {
    sync();
    return pipTime(hold, layer, engineNow());
  };
  return {
    now,
    timeOf: (run) => (run && run.phase !== 'out' ? now(run.layer) : engineNow()),
    frame: (run, ready) => {
      sync();
      if (!clockHeld()) hold = pipHoldNext(hold, run, engineNow(), ready);
    },
  };
}

/**
 * Whether every picture a screen has ready unseen (render/pip-box/pip.ts pipPlaces: a swap's new ones, the background kept
 * while swapped) is drawn: a video at its place in its file (a new one finds it as it loads: render/video/playback.ts), a
 * picture loaded. One that failed is not waited for.
 */
export function newPicturesDrawn(root: ParentNode | null): boolean {
  if (!root) return true;
  for (const v of root.querySelectorAll<HTMLVideoElement>('[data-pip-ready] video'))
    if (v.error === null && (v.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || v.seeking)) return false;
  for (const img of root.querySelectorAll<HTMLImageElement>('[data-pip-ready] img'))
    if (!img.complete) return false;
  return true;
}

/** The thin border's colour: white, a little see-through. */
const BORDER = 'rgba(255, 255, 255, 0.85)';

/**
 * The box's run on this screen (render/pip-box/pip.ts pipRunAt), worked out from the engine's state and the engine's time
 * at every drawing (Session 51), so whatever draws the screen again draws the box as the time has it, a swap's or a
 * move's middle and each end included. The run is kept while it draws the same (keptPipRun), so nothing drawn from
 * it is drawn again for nothing. `refresh` works it out again now, drawing the screen again only if the box changed:
 * when the clock jumps (a test holding it, the warm-up, a node's offset set), and at the frame a swap or a move
 * reaches its middle or anything its end (PipBox). Before, every clock jump drew the whole screen again.
 */
export function usePipRun(
  layer: PipLayer | null,
  off: { layer: PipLayer; at: number } | null,
  movement: Movement,
  canvas: Size,
): [PipRun, () => void, PipHolder] {
  const { width, height } = canvas;
  // This screen's hold of a swap for its new pictures (pip10): its time for the box.
  const [holder] = useState(pipHolder);
  const latest = pipRunAt(layer, off, movement, holder.now(layer), { width, height });
  const [kept, setKept] = useState(latest);
  const run = keptPipRun(kept, latest);
  if (run !== kept) setKept(run);
  const refresh = useCallback(() => {
    setKept((was) => keptPipRun(was, pipRunAt(layer, off, movement, holder.now(layer), { width, height })));
  }, [layer, off, movement, width, height, holder]);
  useEffect(() => onClockJump(refresh), [refresh]);
  return [run, refresh, holder];
}

const moves = (run: PipRun) =>
  run.phase === 'in' || run.phase === 'out' || run.phase === 'swap' || run.phase === 'move';

export function PipBox({
  run,
  onRun,
  canvas,
  draw,
  holder,
  band = PIP_NO_BAND,
  bandSince,
  bandOff,
  unseen = false,
}: {
  run: PipRun;
  /** This screen's hold of a swap for its new pictures (usePipRun's, pip10). */
  holder: PipHolder;
  /**
   * Works the run out again now (usePipRun's refresh): at the frame a swap or a move reaches its middle, or
   * anything its end, the screen is drawn again as the time then has it.
   */
  onRun: () => void;
  canvas: Size;
  /**
   * One of the screen's pictures (the background, the box's own, the slide), drawn at the box's size: seen now
   * (`shown`), or ready unseen for after a swap's middle.
   */
  draw: (picture: PipPicture, size: Size, shown: boolean) => ReactNode;
  /**
   * The band of standard messages on this screen (alpha.28, a28-output): a box in a corner along it is laid out
   * clear of it, keeping its margin from it (render/pip-box/pip.ts pipRect), where it was drawn partly under it.
   */
  band?: PipBand;
  /**
   * When the band went up and when it went (the engine's clock, as the lower third has them, Scene's): a box up before
   * moves clear of it as it comes in, and back as it goes, as a lower third does (render/transition/lift-glide.ts). Left out: no
   * move.
   */
  bandSince?: number | undefined;
  bandOff?: number | undefined;
  /** A box of the slides whose first one is not drawn yet: it comes with it. */
  unseen?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = canvas;
  const moving = moves(run);
  // The moment this drawing was worked out for (the run with it, by the screen; a swap held for its pictures, held).
  const drawnAt = holder.timeOf(run);
  // In a layout, or moving into or out of one (alpha.28, P10: render/pip-box/pip-layout.ts): laid out by it, never the band's.
  const laid = run.layer?.layout !== undefined || run.from?.layout !== undefined;
  // Clear of the band: laid out there at once, moved there by a transform from where it was drawn (alpha.28).
  const { at, height: bandHeight } = band;
  const edge = run.place && !laid ? pipClearOfBand(run.place, canvas, band) : null;
  const glide = useBandGlide({
    shown: edge !== null && run.layer !== null,
    own: edge?.own ?? 0,
    bottom: edge?.clear ?? 0,
    shownAt: run.layer?.shownAt ?? 0,
    bandSince,
    bandOff,
  });
  const sign = edge?.sign ?? 1;
  const glideDistance = glide?.distance ?? 0;
  const glideStart = glide?.start ?? 0;
  const paint = useCallback(
    (now: number) => {
      const el = ref.current;
      if (!el) return;
      const inLayout = laid ? pipLayoutFrameAt(run, now, { width, height }) : null;
      const pose = inLayout
        ? inLayout.boxPose
        : pipPose(run, now, { width, height }, { at, height: bandHeight });
      const { transform, transformOrigin } = poseTransform(pose);
      // Over the slides or under them, as the layout has it now (a swap changes it halfway).
      el.style.zIndex = inLayout ? '1' : '';
      // Its move clear of the band, by the engine's clock (a swap's hold never holds it), before its own.
      const offset = liftGlideOffset(
        glideDistance !== 0 ? { distance: glideDistance, start: glideStart } : null,
        engineNow(),
      );
      const clear = liftGlideTransform(sign * offset);
      el.style.opacity = pose.opacity >= 1 ? '' : String(pose.opacity);
      el.style.transform = clear && transform ? `${clear} ${transform}` : clear || transform;
      el.style.transformOrigin = transformOrigin;
      // How far into its move it was drawn (ms), for tests (a held clock).
      el.dataset['pipAt'] = moving
        ? String(Math.round(Math.min(Math.max(0, now - run.start), run.length)))
        : '';
    },
    [run, moving, width, height, at, bandHeight, sign, glideDistance, glideStart, laid],
  );
  // Frame by frame from the engine's clock while it moves. At the frame a swap or a move reaches its middle, or it
  // ends, the screen is drawn again at once (flushSync), before that frame is shown: never a frame of the old
  // pictures, place or phase after the time has changed them. Started and stopped as each drawing is put on the
  // page, so no frame paints a move it no longer draws.
  useLayoutEffect(() => {
    if (!moving) return;
    let frame = 0;
    let live = true;
    // A swap's new pictures, ready unseen on this screen (the main picture's and the box's own): drawn yet? (pip10)
    const ready = () => newPicturesDrawn(ref.current?.parentElement ?? null);
    const tick = () => {
      // Held just before a swap's middle until its new pictures are drawn here (pip10, render/pip-box/pip.ts pipHoldNext).
      holder.frame(run, ready);
      const now = holder.timeOf(run);
      if (!samePipRun(pipRunLater(run, now, { width, height }), run)) {
        flushSync(onRun);
        // Drawn again with its next run: that drawing's own loop goes on.
        if (!live) return;
      }
      paint(now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      live = false;
      cancelAnimationFrame(frame);
    };
  }, [moving, run, paint, onRun, width, height, holder]);
  // Its move clear of the band (alpha.28), frame by frame from the engine's clock until it is there, and again when
  // the clock jumps: as the lower third's (render/transition/lift-glide.ts useLiftGlide), with the box's own pose on it.
  useEffect(() => {
    if (glideDistance === 0) return;
    const clearing = { distance: glideDistance, start: glideStart };
    let frame = 0;
    const tick = () => {
      cancelAnimationFrame(frame);
      paint(holder.timeOf(run));
      if (liftGlideOffset(clearing, engineNow()) !== 0) frame = requestAnimationFrame(tick);
    };
    tick();
    const off = onClockJump(tick);
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [glideDistance, glideStart, paint, holder, run]);
  // After every drawing, before it is shown: as at the moment it was worked out for.
  useLayoutEffect(() => {
    paint(drawnAt);
  });
  // The clock held or set (a test, the warm-up, a node's offset): drawn at once where the time puts it while its
  // run is still the same then; else the screen is drawn again with its next run (usePipRun).
  useEffect(
    () =>
      onClockJump(() => {
        const now = holder.timeOf(run);
        if (samePipRun(pipRunLater(run, now, { width, height }), run)) paint(now);
      }),
    [run, paint, width, height, holder],
  );
  const { layer, place } = run;
  if (!layer || !place) return null;
  // In a layout: its box where it goes, its border and corners the layout's (alpha.28, P10).
  const inLayout = laid ? pipLayoutFrameAt(run, drawnAt, canvas) : null;
  const r = inLayout ? inLayout.box : pipRect(place, canvas, band);
  const look = inLayout ? inLayout.boxLook : layer.place;
  const size = { width: r.width, height: r.height };
  const radius = look.rounded ? Math.round(r.height * 0.05) : 0;
  const line = Math.max(2, Math.round(canvas.height * 0.003));
  // Its pictures as drawn now, and while a swap goes out those for after its middle, ready unseen. In a layout the
  // pictures stay in their boxes (a swap moves the boxes).
  const slots = laid
    ? pipPlaces(layer.source.kind, false, false).box
    : pipPlaces(layer.source.kind, run.swapped, layer.swapped).box;
  return (
    <div
      ref={ref}
      data-layer="pip"
      data-testid="pip-box"
      data-pip-source={layer.source.kind}
      data-pip-swapped={run.swapped ? 'true' : 'false'}
      data-pip-phase={run.phase}
      data-pip-motion={layer.place.motion}
      data-pip-corner={place.corner ?? 'none'}
      data-pip-size={place.size}
      data-pip-rect={`${String(r.x)},${String(r.y)},${String(r.width)},${String(r.height)}`}
      data-pip-layout={layer.layout?.id ?? ''}
      style={{
        position: 'absolute',
        left: r.x,
        top: r.y,
        width: r.width,
        height: r.height,
        visibility: unseen ? 'hidden' : undefined,
      }}
    >
      <div
        data-pip-frame=""
        style={{ ...BLACK, overflow: 'hidden', borderRadius: radius > 0 ? radius : undefined }}
      >
        {slots.map((slot) => (
          <div
            key={slot.picture}
            data-pip-slot={slot.picture}
            data-pip-ready={slot.shown ? undefined : ''}
            style={{ ...FULL, visibility: slot.shown ? undefined : 'hidden' }}
          >
            {draw(slot.picture, size, slot.shown)}
          </div>
        ))}
      </div>
      {look.border && (
        <div
          data-pip-border=""
          style={{
            ...FULL,
            borderRadius: radius > 0 ? radius : undefined,
            border: `${String(line)}px solid ${BORDER}`,
          }}
        />
      )}
    </div>
  );
}

/**
 * The slides (the main picture's pictures) in their box of the box up's layout (alpha.28, P10: render/pip-box/pip-layout.ts):
 * made smaller whole into it by a transform, gliding there as the box comes in, back to the whole screen as it goes, and
 * to their new place in a Swap or another layout, frame by frame from the engine's clock; over the box or under it as
 * the layout has it (a swap changes it halfway). With no layout (`run` null, or a box with none) it is the whole
 * screen, untouched: no transform, no clip, no layer.
 */
export function PipShowFrame({
  run,
  canvas,
  holder,
  children,
}: {
  run: PipRun | null;
  canvas: Size;
  holder: PipHolder;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const { width, height } = canvas;
  const laid =
    run !== null && (run.layer?.layout !== undefined || run.from?.layout !== undefined) ? run : null;
  const drawnAt = holder.timeOf(laid);
  const paint = useCallback(
    (now: number) => {
      const el = ref.current;
      if (!el) return;
      const frame = laid ? pipLayoutFrameAt(laid, now, { width, height }) : null;
      if (!frame) {
        el.style.transform = '';
        el.style.transformOrigin = '';
        el.style.zIndex = '';
        el.style.borderRadius = '';
        el.style.overflow = '';
        el.removeAttribute('data-pip-show-rect');
        return;
      }
      const { x, y, scale } = pipShowTransform(frame.show, { width, height });
      const whole = scale >= 1 && x === 0 && y === 0;
      el.style.transform = whole ? '' : `translate(${String(x)}px, ${String(y)}px) scale(${String(scale)})`;
      el.style.transformOrigin = '0 0';
      el.style.zIndex = frame.front === 'slides' ? '2' : '0';
      // Rounded corners and the thin line, as drawn (a share of its drawn height), whatever its scale.
      const drawnHeight = height * scale;
      const radius = frame.showLook.rounded && !whole ? Math.round(drawnHeight * 0.05) / scale : 0;
      el.style.borderRadius = radius > 0 ? `${String(radius)}px` : '';
      el.style.overflow = radius > 0 ? 'hidden' : '';
      const border = line.current;
      if (border) {
        border.style.display = frame.showLook.border && !whole ? '' : 'none';
        border.style.borderRadius = el.style.borderRadius;
        border.style.borderWidth = `${String(Math.max(2, Math.round(height * 0.003)) / scale)}px`;
      }
      const drawn = { x, y, width: Math.round(width * scale), height: Math.round(height * scale) };
      el.dataset['pipShowRect'] =
        `${String(drawn.x)},${String(drawn.y)},${String(drawn.width)},${String(drawn.height)}`;
    },
    [laid, width, height],
  );
  // Frame by frame while it moves, started and stopped as each drawing is put on the page.
  useLayoutEffect(() => {
    if (!laid || !moves(laid)) return;
    const { start, length } = laid;
    let frame = 0;
    const tick = () => {
      const now = holder.timeOf(laid);
      paint(now);
      if (now - start < length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [laid, paint, holder]);
  // After every drawing, before it is shown: as at the moment it was worked out for.
  useLayoutEffect(() => {
    paint(drawnAt);
  });
  // The clock held or set (a test, the warm-up, a node's offset): drawn at once where the time puts it.
  useEffect(
    () =>
      onClockJump(() => {
        paint(holder.timeOf(laid));
      }),
    [laid, paint, holder],
  );
  return (
    <div ref={ref} data-pip-show="" style={FULL}>
      {children}
      {laid && (
        <div
          ref={line}
          data-pip-show-border=""
          style={{ ...FULL, borderStyle: 'solid', borderColor: BORDER, display: 'none' }}
        />
      )}
    </div>
  );
}

/**
 * One of the main picture's two pictures as it dissolves in a swap (Session 52, render/pip-box/pip.ts pipMainOpacity):
 * coming in or going out (`way`, as pipMainPlaces marks it; undefined for a picture not dissolving), its opacity
 * drawn frame by frame from the engine's clock while the box's swap runs (`run`), so it dissolves in the box's
 * time; whole otherwise. Only its opacity: it never shrinks, grows or slides (Session 51's moved with the box).
 * The box draws the screen again at the swap's middle and at its end (PipBox), and so this picture's next part.
 */
export function usePipMainDissolve(
  ref: RefObject<HTMLElement | null>,
  run: PipRun | null,
  way: 'in' | 'out' | undefined,
  canvas: Size,
  /** This screen's hold of a swap for its new pictures (usePipRun's, pip10): the dissolve waits with the box. */
  holder: PipHolder,
): void {
  const { width, height } = canvas;
  const dissolving = way === undefined ? null : run;
  // The moment this drawing was worked out for (the run with it, by the screen; a swap held for its pictures, held).
  const drawnAt = holder.timeOf(dissolving);
  const paint = useCallback(
    (now: number) => {
      const el = ref.current;
      if (!el) return;
      const opacity = dissolving && way ? pipMainOpacity(dissolving, way, now) : 1;
      el.style.opacity = opacity >= 1 ? '' : String(opacity);
      // How far into the swap it was drawn (ms), for tests (a held clock), as the box says it.
      const at = dissolving
        ? Math.round(Math.min(Math.max(0, now - dissolving.start), dissolving.length))
        : null;
      if (at === null) el.removeAttribute('data-pip-at');
      else el.setAttribute('data-pip-at', String(at));
    },
    [ref, dissolving, way],
  );
  // Frame by frame while it dissolves, started and stopped as each drawing is put on the page.
  useLayoutEffect(() => {
    if (!dissolving) return;
    const { start, length } = dissolving;
    let frame = 0;
    const tick = () => {
      const now = holder.timeOf(dissolving);
      paint(now);
      if (now - start < length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [dissolving, paint, holder]);
  // After every drawing, before it is shown: as at the moment it was worked out for (whole once it is over).
  useLayoutEffect(() => {
    paint(drawnAt);
  });
  // The clock held or set: drawn at once where the time puts it while the swap's run is still the same then.
  useEffect(() => {
    if (!dissolving) return;
    return onClockJump(() => {
      const now = holder.timeOf(dissolving);
      if (samePipRun(pipRunLater(dissolving, now, { width, height }), dissolving)) paint(now);
    });
  }, [dissolving, paint, width, height, holder]);
}

/*
 * One player for the box's video on each screen (pip10, alpha.27, A wave; render/pip-box/pip.ts pipOnePlayer). A Swap drew
 * the box's video in the main picture's place with a new player, which found its place in the file from the keyframe
 * before it while the swap stood still at its middle (pipHolder): a 4K with a keyframe every 5 s, 1.2 s on the dev
 * Mac. Now one player draws it, and goes to the place that shows it, at that place's size (the box's, the screen's:
 * a box is always 16:9, a screen not always), moved at the swap's middle so it plays on (Element.moveBefore), nothing
 * loaded again (a new size moves the same video's box: render/slide/SlideView.tsx SlideVideo plays on).
 */

/** A place's offer of a home to the player (PipPlayerSpot): shown now or not, its size; taken back as it goes. */
export interface PipPlayerOffer {
  set: (shown: boolean, size: Size) => void;
  withdraw: () => void;
}

export interface PipPlayer {
  /** The player's own element: the box's video drawn into it (PipPlayerView), put in the place that shows it. */
  readonly home: HTMLDivElement;
  /** A place for it on the page (a box's slot, the main picture's): not showing it until set. */
  offer: (spot: HTMLElement) => PipPlayerOffer;
  /** Where it waits out of sight while no place shows it (PipPlayerView's own); null as that goes. */
  park: (at: HTMLElement | null) => void;
  /** The size of the place it is in (null before its first), told to `listener` as it changes. */
  size: () => Size | null;
  subscribe: (listener: () => void) => () => void;
}

/** Puts `node` in `parent`, a playing video playing on (Element.moveBefore, Chromium 133) where the page can. */
function moveInto(parent: HTMLElement, node: HTMLElement): void {
  if (node.parentNode === parent) return;
  const target = parent as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };
  if (typeof target.moveBefore === 'function' && node.isConnected && parent.isConnected) {
    try {
      target.moveBefore(node, null);
      return;
    } catch {
      // Not movable so (another root): put the plain way below.
    }
  }
  parent.append(node);
}

/** A screen's one player for the box's video: made once for its Scene, its places offered as the box draws. */
export function pipPlayer(): PipPlayer {
  const home = document.createElement('div');
  home.dataset['pipPlayer'] = '';
  Object.assign(home.style, { position: 'absolute', left: '0', top: '0' });
  const offers: { spot: HTMLElement; shown: boolean; size: Size | null }[] = [];
  const listeners = new Set<() => void>();
  let parking: HTMLElement | null = null;
  let size: Size | null = null;
  let sizeKey = '';
  const place = () => {
    const offer =
      offers[pipPlayerHome(offers.map((o) => ({ shown: o.shown, connected: o.spot.isConnected })))];
    const into = offer?.spot ?? parking;
    if (!into) return;
    // Out of sight it keeps its last size: it draws nothing new for nothing.
    const next = offer?.size ?? null;
    const key = next ? `${String(next.width)}x${String(next.height)}` : sizeKey;
    if (next && key !== sizeKey) {
      size = next;
      sizeKey = key;
      home.style.width = `${String(next.width)}px`;
      home.style.height = `${String(next.height)}px`;
      for (const listener of listeners) listener();
    }
    moveInto(into, home);
  };
  return {
    home,
    offer: (spot) => {
      const o: { spot: HTMLElement; shown: boolean; size: Size | null } = { spot, shown: false, size: null };
      offers.push(o);
      return {
        set: (shown, next) => {
          const same = o.size?.width === next.width && o.size.height === next.height;
          if (o.shown === shown && same) return;
          o.shown = shown;
          if (!same) o.size = { width: next.width, height: next.height };
          place();
        },
        withdraw: () => {
          const i = offers.indexOf(o);
          if (i >= 0) offers.splice(i, 1);
          // Out of a place going from the page before it goes (React takes the place off after this), never with it.
          if (home.parentNode === spot) place();
        },
      };
    },
    park: (at) => {
      parking = at;
      if (at) place();
      else home.remove();
    },
    size: () => size,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * The player for the box up (or going out): its video drawn into the player's own element, wherever that is put (a
 * portal), at the size of the place it is in (the screen's until it has one), and the place it waits out of sight.
 * Keyed by its box (render/pip-box/pip.ts pipPlayerKey): a file put up anew is a new player.
 */
export function PipPlayerView({
  player,
  layer,
  canvas,
}: {
  player: PipPlayer;
  layer: PipLayer;
  canvas: Size;
}) {
  const park = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    player.park(park.current);
    return () => {
      player.park(null);
    };
  }, [player]);
  // The size of the place it is in, followed in layout effects so the frame that shows it in a new place is drawn at
  // that place's size (a store hook would learn of its first place only after that frame).
  const [placed, setPlaced] = useState(player.size);
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- its first place was given after this drawing began
    setPlaced(player.size());
    return player.subscribe(() => {
      setPlaced(player.size());
    });
  }, [player]);
  const size = placed ?? canvas;
  return (
    <>
      <div ref={park} data-pip-player-park="" style={{ ...FULL, visibility: 'hidden' }} />
      {createPortal(
        <PipSourcePicture
          source={layer.source}
          shownAt={layer.shownAt}
          clips={layer.clips}
          seeks={layer.seeks}
          size={size}
        />,
        player.home,
      )}
    </>
  );
}

/** A place for the one player (a box's slot, the main picture's): it goes there while the place shows it (`shown`). */
export function PipPlayerSpot({ player, shown, size }: { player: PipPlayer; shown: boolean; size: Size }) {
  const ref = useRef<HTMLDivElement>(null);
  const offer = useRef<PipPlayerOffer | null>(null);
  useLayoutEffect(() => {
    const spot = ref.current;
    if (!spot) return;
    const o = player.offer(spot);
    offer.current = o;
    return () => {
      offer.current = null;
      o.withdraw();
    };
  }, [player]);
  const { width, height } = size;
  useLayoutEffect(() => {
    offer.current?.set(shown, { width, height });
  }, [shown, width, height, player]);
  return <div ref={ref} data-pip-player-spot="" style={FULL} />;
}

/**
 * The box's own picture at a size (the box's; or the screen's, in the background's place, once swapped): a
 * picture or a video from Media fitted inside it with black around (a video plays muted from when the box went up,
 * round and round, between its file's start and end points since Session 53), a video input, or another app's
 * window, both fitted inside, live and silent.
 */
export function PipSourcePicture({
  source,
  shownAt,
  clips,
  seeks,
  size,
}: {
  source: PipSource;
  shownAt: number;
  /** Its video's start and end points, the engine's (the box's clips, Session 53). */
  clips: VideoClips | undefined;
  /** Where the time bar moved or paused its video, the engine's (the box's seeks, Session 54). */
  seeks?: VideoSeeks | undefined;
  size: Size;
}) {
  switch (source.kind) {
    case 'media':
      return (
        <PipMedia
          mediaId={source.mediaId}
          media={source.media}
          shownAt={shownAt}
          clips={clips}
          seeks={seeks}
          size={size}
        />
      );
    case 'input':
      return <PipInputPicture inputId={source.inputId} device={source.device} shownAt={shownAt} />;
    case 'slides':
      return null;
  }
}

function PipMedia({
  mediaId,
  media,
  shownAt,
  clips,
  seeks,
  size,
}: {
  mediaId: string;
  media: 'image' | 'video';
  shownAt: number;
  clips: VideoClips | undefined;
  seeks: VideoSeeks | undefined;
  size: Size;
}) {
  const { width, height } = size;
  // A video with a Shape of its own (Sound and picture…, alpha.20, x55): fitted in the box in that shape, the picture
  // stretched to it; a new shape moves the same video's box, never loading it again.
  const shapes = useVideoShapes();
  const shape = media === 'video' ? shapeFor(shapes, mediaId, 'fit') : null;
  // As a slide's picture or video is drawn (its look, a node's copy, a phone's preview), filling the box; a video
  // between its file's points as a slide's is (Session 53), new ones moving it at once without a reload, as the time
  // bar's moves and pauses do (Session 54).
  const el = useMemo<MediaElement>(
    () => ({
      id: 'pip-media',
      kind: media,
      mediaId,
      frame: shape === null ? { x: 0, y: 0, width, height } : shapedFrame(shape, { width, height }, 'fit'),
      fit: shape === null ? 'fit' : 'stretch',
      loop: true,
    }),
    [media, mediaId, width, height, shape],
  );
  return (
    <div data-pip-picture="media" style={BLACK}>
      <ElementView el={el} startedAt={shownAt} clips={clips} seeks={seeks} />
    </div>
  );
}

/**
 * A video input in the box: the page's one capture of it (render/video/video-input.ts, shared with the background's
 * and Media's pictures of it), keeping its last picture when it stops; nothing where this computer does not have
 * it (a node's screens). The notice and Clear the input are the background's: the box says only how it stands,
 * for restart recovery's check (Session 51: put back with no camera of its name here, the box comes off).
 */
function PipInputPicture({ inputId, device, shownAt }: { inputId: string; device: string; shownAt: number }) {
  const capture = useVideoInput({ inputId, device });
  useInputReport(inputId, `box:${inputId}@${String(shownAt)}`, capture.state, true, capture.reason, true);
  return (
    <div data-pip-picture="input" data-input-id={inputId} data-input-state={capture.state} style={BLACK}>
      {capture.state !== 'absent' && (
        <KeptVideo stream={capture.stream} live={capture.state === 'live'} fit="contain" />
      )}
    </div>
  );
}
