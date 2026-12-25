import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { CalendarDay } from '../../../../shared/calendar/calendar';
import { samvatText } from '../../../../shared/calendar/calendar';
import type { MessageItem } from '../../../../shared/engine/state';
import type {
  LowerThirdAnimation,
  Pose,
} from '../../../../shared/lower-thirds/designs/lower-third-animations';
import {
  isDragged,
  type MessageLook,
  messageBoxStyle,
  messageTextAlign,
  messageTextPx,
  withOpacity,
} from '../../../../shared/messages-and-timers/message-look';
import type * as MessageMotion from '../../../../shared/messages-and-timers/message-motion';
import type { Size } from '../../../../shared/screens/scaling';
import { detectLang } from '../../../../shared/words/text-runs';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { engineNow, onClockJump } from '../timer/clock';
import { fontFamilyFor } from '../letters/fonts';
import { textLang } from '../letters/lang';
import { useMessageMotion } from './message-motion-load';
import { TimerText } from '../timer/TimerText';
import { useHeightOf } from './height-of';
import { bandSidePx } from './title-safe';

/*
 * The hall's messages with a look of their own (Session 55, Part 15, shared/messages-and-timers/message-look.ts): each where its look puts
 * it (one of nine places, or where it was dragged; several in one place one above another), in its font, size,
 * colour and weight, with a band across or a box round its words, or nothing, behind them; coming in from when it
 * went up and going out from when it was taken off (or its time was up), each frame worked out from the engine's
 * clock by its animation (the Lower Thirds', shared/lower-thirds/designs/lower-third-animations.ts), so every screen draws the same frame;
 * only opacity, transform and clip-path move. A slide in from an edge of the picture travels from just past that edge,
 * measured on this picture. Messages with the standard look stay in the band along the bottom (Scene.tsx's
 * MessageBanner), as every message did before. The Messages panel's small picture draws the same.
 *
 * What it moves with comes once the page has drawn (message-motion-load.ts). A message shown before then stands at
 * once, whole, without coming in, and one taken off before then is simply gone: never late, never empty, on a node or a
 * phone that cannot load it either.
 */

type Phase = 'in' | 'still' | 'out' | 'gone';

/** What a message moves with: its animation, and what works out its frames. */
interface Moving {
  motion: typeof MessageMotion;
  a: LowerThirdAnimation;
}

/** What a message's words move as: its lines, words or letters (a timer or a date is one unit each). */
interface Piece {
  node: ReactNode;
  unit: number | null;
}

/** The message's words, live timers and today's Samvat date, cut into what its animation moves (nothing yet: whole). */
function piecesOf(
  message: MessageItem,
  moving: Moving | null,
  timers: readonly TimerState[],
  calendar: CalendarDay | null,
): { pieces: Piece[]; units: number } {
  const parts = message.parts ?? [{ kind: 'text' as const, text: message.text }];
  let units = 0;
  const pieces: Piece[] = [];
  parts.forEach((part, i) => {
    if (part.kind === 'text') {
      if (!moving) {
        pieces.push({ node: part.text, unit: null });
        return;
      }
      const cut = moving.motion.cutIntoUnits([part.text], moving.a);
      for (const p of cut.pieces[0] ?? [])
        pieces.push({ node: p.text, unit: p.unit === null ? null : units + p.unit });
      units += cut.units;
      return;
    }
    const node =
      part.kind === 'timer' ? (
        <TimerText key={`t${String(i)}`} timer={timers.find((t) => t.id === part.timerId)} />
      ) : (
        <span key={`s${String(i)}`} lang={part.lang} data-samvat={part.lang}>
          {samvatText(calendar, part.lang)}
        </span>
      );
    pieces.push({ node, unit: !moving || moving.a.unit === 'box' ? null : units++ });
  });
  return { pieces, units };
}

/** Set a pose on an element (an empty value leaves it as it is). */
function put(el: HTMLElement, pose: Pose): void {
  el.style.opacity = pose.opacity === 1 ? '' : String(pose.opacity);
  el.style.transform = pose.transform;
  el.style.clipPath = pose.clip;
  el.style.transformOrigin = pose.origin;
  // The Lower Thirds studio's blurs (Session 55, Part 16).
  el.style.filter = pose.filter ?? '';
}

/** The message `t` ms into its in or out (else at rest), set straight on its band and units. */
function paint(
  band: HTMLElement | null,
  phase: Phase,
  moving: Moving | null,
  units: number,
  t: number,
  length: number,
): void {
  if (!band) return;
  const unitEls = [...band.querySelectorAll<HTMLElement>('[data-message-unit]')];
  band.dataset['messageAt'] =
    phase === 'in' || phase === 'out' ? String(Math.round(Math.min(t, length))) : '';
  if (!moving) return;
  const { REST, animationFrame } = moving.motion;
  if (phase !== 'in' && phase !== 'out') {
    put(band, REST);
    for (const el of unitEls) put(el, REST);
    return;
  }
  const frame = animationFrame(moving.a, phase, t, units);
  put(band, frame.box);
  for (const el of unitEls) put(el, frame.unit(Number(el.dataset['messageUnit'])));
}

/** How far the band is from each edge of the picture, for a slide in from an edge (canvas pixels). */
function measureEdges(band: HTMLElement, canvas: Size): void {
  const slot = band.parentElement;
  const root = band.closest('[data-messages-canvas]');
  if (!slot || !root) return;
  const r = root.getBoundingClientRect();
  const s = slot.getBoundingClientRect();
  const k = r.width > 0 ? r.width / canvas.width : 1;
  const left = (s.left - r.left) / k;
  const top = (s.top - r.top) / k;
  const width = s.width / k;
  const height = s.height / k;
  band.style.setProperty('--from-left', `${String(Math.round(left + width))}px`);
  band.style.setProperty('--from-right', `${String(Math.round(canvas.width - left))}px`);
  band.style.setProperty('--from-top', `${String(Math.round(top + height))}px`);
  band.style.setProperty('--from-bottom', `${String(Math.round(canvas.height - top))}px`);
}

/** A place as the screens name it: "top-left", "bottom-centre", or "dragged". */
const placeName = (look: MessageLook): string =>
  isDragged(look.place) ? 'dragged' : `${look.place.row}-${look.place.column}`;

/** One message in its look: coming in, still, or going out (`off`: when it was taken off). */
function MessageView({
  motion,
  message,
  look,
  off,
  timers,
  calendar,
  canvas,
}: {
  motion: typeof MessageMotion | null;
  message: MessageItem;
  look: MessageLook;
  off: number | null;
  timers: readonly TimerState[];
  calendar: CalendarDay | null;
  canvas: Size;
}) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onClockJump(redraw), []);
  const bandRef = useRef<HTMLDivElement>(null);
  // Put back after a restart (no time): simply there.
  const shownAt = message.shownAt ?? -Infinity;
  // The show of it that stood here before its movement was there: it never starts to come in where it already stands.
  const [stood, setStood] = useState<number | null>(null);
  if (!motion && stood !== shownAt) setStood(shownAt);
  const { animation } = look;
  const moving = useMemo(
    () => (motion ? { motion, a: motion.messageAnimation({ animation }) } : null),
    [motion, animation],
  );
  const { pieces, units } = piecesOf(message, moving, timers, calendar);
  const now = engineNow();
  const start = off ?? shownAt;
  const lengthOf = (way: 'in' | 'out') => moving?.motion.animationLength(moving.a, way, units) ?? 0;
  let phase: Phase;
  if (off !== null) phase = now - start < lengthOf('out') ? 'out' : 'gone';
  else phase = stood !== shownAt && now - start < lengthOf('in') ? 'in' : 'still';
  const length = phase === 'in' || phase === 'out' ? lengthOf(phase) : 0;
  // Frame by frame from the engine's clock while it moves; at the frame it is over, drawn again at once.
  useLayoutEffect(() => {
    if (phase !== 'in' && phase !== 'out') return;
    let frame = 0;
    const tick = () => {
      const t = engineNow() - start;
      if (t >= length) {
        flushSync(redraw);
        return;
      }
      paint(bandRef.current, phase, moving, units, t, length);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [phase, start, length, moving, units]);
  // Where its edges are, for a slide in from one; then, before it is shown, as at the moment worked out for.
  useLayoutEffect(() => {
    const band = bandRef.current;
    if (!band) return;
    measureEdges(band, canvas);
    paint(band, phase, moving, units, now - start, length);
  });
  if (phase === 'gone') return null;
  const size = messageTextPx(look, canvas.height);
  const behind = look.behind;
  const band: CSSProperties = {
    fontFamily: fontFamilyFor(look.font, detectLang(message.text)),
    fontSize: size,
    fontWeight: look.weight,
    color: look.color,
    lineHeight: 1.25,
    textAlign: messageTextAlign(look.place),
    overflowWrap: 'anywhere',
    ...(behind === 'none'
      ? { textShadow: '0 0.04em 0.18em rgba(0, 0, 0, 0.85)' }
      : {
          background: withOpacity(look.behindColor, look.behindOpacity),
          padding:
            behind === 'band'
              ? `${String(size * 0.5)}px ${String(bandSidePx(canvas, size))}px`
              : `${String(size * 0.3)}px ${String(size * 0.6)}px`,
          ...(behind === 'box' ? { borderRadius: size * 0.2 } : {}),
        }),
  };
  return (
    <div
      data-message-box=""
      data-message={message.id}
      data-place={placeName(look)}
      data-animation={moving?.a.id ?? look.animation}
      data-phase={phase}
      style={{ display: 'flex', justifyContent: behind === 'band' ? 'stretch' : 'center' }}
    >
      <div
        ref={bandRef}
        data-message-band=""
        lang={textLang(message.text)}
        dir="auto"
        style={{ ...band, flex: behind === 'band' ? 1 : undefined }}
      >
        {pieces.map((p, i): ReactNode =>
          p.unit === null ? (
            <span key={i}>{p.node}</span>
          ) : (
            <span
              key={i}
              data-message-unit={p.unit}
              style={{ display: moving?.a.unit === 'line' ? 'block' : 'inline-block', whiteSpace: 'pre' }}
            >
              {p.node}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

interface Shown {
  message: MessageItem;
  look: MessageLook;
  off: number | null;
}

/**
 * Messages in one place go one above another: from the edge inwards at the top and bottom, a column in the middle.
 * A band runs the whole width whatever its words' column, so the bands in one row are one place (alpha.27,
 * ui-output12: a left band and a centre band along the bottom were drawn one over the other), and so are the bands
 * let go at one height, wherever across (a dragged band keeps only its height).
 */
export const messageGroupKey = (look: Pick<MessageLook, 'place' | 'behind'>): string =>
  isDragged(look.place)
    ? look.behind === 'band'
      ? `dragged-band:${String(look.place.y)}`
      : `dragged:${String(look.place.x)},${String(look.place.y)}`
    : look.behind === 'band'
      ? `${look.place.row}-band`
      : `${look.place.row}-${look.place.column}-box`;

/**
 * Where a group of messages goes: as its look says (shared/messages-and-timers/message-look.ts messageBoxStyle), past what the screen
 * keeps clear at the bottom (`lift`) and the top (`drop`): the standard messages' band, as tall as it is drawn. A box
 * (or words with nothing behind) in the top or bottom row also stays clear of that row's bands, as it does of the
 * standard band (alpha.27, ui-output12: they were drawn over the band).
 */
export function messageGroupStyle(
  look: Pick<MessageLook, 'place' | 'behind'>,
  canvas: Size,
  clear: { lift: number; drop: number; bands: { top: number; bottom: number } },
): Record<string, string | number> {
  const band = look.behind === 'band';
  const row = isDragged(look.place) ? null : look.place.row;
  const lift = clear.lift + (row === 'bottom' && !band ? clear.bands.bottom : 0);
  const style = messageBoxStyle(look, canvas, lift);
  if (row === 'top') {
    const drop = clear.drop + (band ? 0 : clear.bands.top);
    if (drop > 0) return { ...style, top: Number(style['top'] ?? 0) + drop };
  }
  return style;
}

/**
 * Every message with a look of its own, up or going out, in its place. `lift` and `drop`: canvas pixels kept clear at
 * the bottom and the top (the standard messages' band, along the bottom, or along the top over a lower third).
 */
export function HallMessages({
  messages,
  leaving,
  timers,
  calendar = null,
  canvas,
  lift = 0,
  drop = 0,
}: {
  messages: readonly MessageItem[];
  /** The engine's messagesOff: the ones just taken off, whose outs play from then. */
  leaving: readonly { message: MessageItem; at: number }[] | undefined;
  timers: readonly TimerState[];
  calendar?: CalendarDay | null;
  canvas: Size;
  lift?: number;
  drop?: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const shown: Shown[] = [];
  for (const m of messages) if (m.look) shown.push({ message: m, look: m.look, off: null });
  for (const o of leaving ?? [])
    if (o.message.look && !messages.some((m) => m.id === o.message.id))
      shown.push({ message: o.message, look: o.message.look, off: o.at });
  const groups = new Map<string, Shown[]>();
  for (const s of shown) {
    const key = messageGroupKey(s.look);
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  // The bands along the top and the bottom as drawn, which the boxes in their rows keep clear of: measured again as the
  // canvas changes, before it is drawn (alpha.28, fix-output-places), as the standard band is in Scene.
  const drawn = `${String(canvas.width)}x${String(canvas.height)}|${[...groups.keys()].join('|')}`;
  const bands = {
    top: useHeightOf(root, '[data-message-group="top-band"]', drawn),
    bottom: useHeightOf(root, '[data-message-group="bottom-band"]', drawn),
  };
  // A piece that could not load is asked for again by the next message.
  const motion = useMessageMotion(
    shown.map((s) => `${s.message.id} ${String(s.message.shownAt)}`).join() || null,
  );
  if (shown.length === 0) return null;
  return (
    <div ref={root} data-messages-canvas="" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {[...groups.entries()].map(([key, group]) => {
        const first = group[0];
        if (!first) return null;
        const place = first.look.place;
        const bottom = !isDragged(place) && place.row === 'bottom';
        return (
          <div
            key={key}
            data-message-group={key}
            style={{
              ...messageGroupStyle(first.look, canvas, { lift, drop, bands }),
              display: 'flex',
              flexDirection: bottom ? 'column-reverse' : 'column',
              alignItems:
                first.look.behind === 'band'
                  ? 'stretch'
                  : isDragged(place) || place.column === 'centre'
                    ? 'center'
                    : place.column === 'left'
                      ? 'flex-start'
                      : 'flex-end',
              gap: messageTextPx(first.look, canvas.height) * 0.3,
            }}
          >
            {group.map((s) => (
              <MessageView
                key={s.message.id}
                motion={motion}
                message={s.message}
                look={s.look}
                off={s.off}
                timers={timers}
                calendar={calendar}
                canvas={canvas}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}
