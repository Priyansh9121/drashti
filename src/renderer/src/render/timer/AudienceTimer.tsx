import type { ComponentProps, CSSProperties, ReactNode, RefObject } from 'react';
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AUDIENCE_TIMER_FADE_MS,
  audienceTimerShows,
  audienceTimerText,
  calmStrength,
  launchSecond,
  lookOf,
  SHOW_CALM,
  showSize,
  timeColor,
  timeLeftShare,
  timerDimmed,
  timerFadesAt,
  timeSize,
} from '../../../../shared/messages-and-timers/audience-timer';
import type { AudienceTimerLayer, EngineState } from '../../../../shared/engine/state';
import type { Size } from '../../../../shared/screens/scaling';
import { FLASH_DIM } from '../../../../shared/stage/stage-timer';
import {
  type AudienceTimerLook,
  digitsOf,
  showOf,
  spotOf,
  type TimerShow,
} from '../../../../shared/messages-and-timers/timer-look';
import { changedAt, type TimerState, zeroAt } from '../../../../shared/messages-and-timers/timers';
import { fittedSize } from '../stage-screen/audience-picture';
import { clockHeld, engineNow, onClockJump } from './clock';
import { ClockStyleContext } from './clock-style';
import { DotTime, Settling } from './DotTime';
import { EASE, seg } from '../transition/easing';
import { type ArrivalFilter, useFontArrivals } from '../letters/font-arrivals';
import { facesChange, familiesIn, fontFamilyFor } from '../letters/fonts';
import { OWN_DIRECTION } from '../letters/lang';
import { NothingUp, nothingUpShows } from '../wallpaper/NothingUp';
import { usePageReducedMotion } from '../slide/page-reduced-motion';
import { laterPiece } from '../later-piece';
import { LABEL, MESSAGE, messageRoom, SHOW_GLASS, showWords } from '../letters/show-words';
import { type Board, boardOf, type Came, LAMP_FADE_MS, LAMPS_DOWN, launchCame } from './timer-dots';
import { END_MS, type ShowFrame } from '../timer-shows/frame';
import { showMoment } from '../timer-shows/moment';
import type * as StageModule from '../timer-shows/TimerShowStage';
import { useNow } from './useNow';
import { useAsItWent } from './use-timer-ends';
import { useTimerNow } from './use-timer-now';
import { useWordsFont } from './words-font';

/*
 * A timer for the audience (Session 55, Part 15, shared/messages-and-timers/audience-timer.ts) as every screen draws it: full screen or in
 * a corner, over the wallpaper (black until Part 6 brings the chosen one) or over what is up, its label above the time,
 * a ring round it or a bar under it of the time left, its warning colour and slow flash near the end, and at zero its
 * message, the wallpaper alone, or nothing (the engine takes it off). It fades in from when it went up and out from
 * when it was hidden, by the engine's clock, so every screen, a node and a phone's picture draw the same frame. The
 * Timers panel's small picture of a look draws it too.
 *
 * Its time is letters in its font, or, since alpha.31, a board of round lamps (render/timer/DotTime.tsx) in its place: the
 * label, the ring or bar, the warning and zero are the same. A board is on a dark plate of its own, so its unlit lamps
 * and its colour are seen over any picture. Full screen, a countdown's last ten seconds stand alone in the middle.
 *
 * Or one of the animations (render/timer-shows/): a picture of its own, numbers and all, whose end plays at zero, also
 * for a timer that goes by itself then. Its code comes with the first timer in the library that has one.
 */

/** Code that does not come (a phone that lost the network just then) leaves the time in plain letters, never a black screen. */
const PlainStage: typeof StageModule.TimerShowStage = ({ frameAt, width, height }) => {
  const { text, numbers, color, warn } = frameAt(useNow(250), width, height);
  return (
    <div data-timer-show="" style={{ width, height, display: 'grid', placeItems: 'center' }}>
      <span
        style={{
          color: warn ?? color ?? '#ffffff',
          // Not the timer's own: a page still waiting for its code waits for that too, and shows no letter meanwhile.
          fontFamily: fontFamilyFor(null, null),
          fontSize: fitting(numbers.h, text.length, numbers.w),
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          lineHeight: 1,
        }}
      >
        {text}
      </span>
    </div>
  );
};
/** Code that comes at once, as in the hall's own windows, leaves no time for the plain letters. */
const PLAIN_AFTER_MS = 300;
/** Whether the code was asked for and did not come: the plain letters stand at once, until it has (later-piece.ts). */
let lost = false;
/** Until the code has come (a stage or stream page opened on slow Wi-Fi with the timer up), the time in plain letters. */
const PlainMeanwhile = (props: ComponentProps<typeof PlainStage>) => {
  const [late, setLate] = useState(lost);
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- how long this page waits for its code: no frame of a show has it
    const timer = setTimeout(() => {
      setLate(true);
    }, PLAIN_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return late ? <PlainStage {...props} /> : null;
};
export const { load: loadShows, use: useShows } = laterPiece(() =>
  import('../timer-shows/TimerShowStage').catch((error: unknown) => {
    lost = true;
    throw error;
  }),
);
const TimerShowStage = (props: ComponentProps<typeof PlainStage>) => {
  const code = useShows(true);
  return code ? <code.TimerShowStage {...props} /> : <PlainMeanwhile {...props} />;
};

interface AheadProps {
  show: EngineState;
  timers: readonly TimerState[];
  canvas: Size;
  up: boolean;
}
const { use: useAhead } = laterPiece(() => import('../timer-shows/ShowsAhead'));
const AheadOfTime = (props: AheadProps) => {
  const code = useAhead(true);
  return code && <code.ShowsAhead {...props} />;
};
/**
 * The animations of the library's timers, as soon as one has one: their code, and their pictures made while the page has
 * nothing to do, so that nothing waits for them as that timer goes up.
 */
export function ShowsAhead(props: AheadProps) {
  const wanted = props.timers.some((t) => showOf(lookOf(t)) !== null);
  useEffect(() => {
    if (wanted) void loadShows().catch(() => undefined);
  }, [wanted]);
  return wanted ? <AheadOfTime {...props} /> : null;
}

/** The ring's circle (a viewBox of 100): its radius and its whole length. */
const RING_R = 46;
const RING_LENGTH = 2 * Math.PI * RING_R;

/** A font size at which `chars` digits fit `width` (tabular digits are about 0.56 of the size wide). */
const fitting = (size: number, chars: number, width: number): number =>
  Math.min(size, Math.floor(width / Math.max(1, chars * 0.56)));

/** Behind a board of lamps: dark enough for its colour to be read over a white slide. */
const PLATE = 'rgba(0, 0, 0, 0.72)';
/** The room round a board on its plate, as a share of the time's size. */
const PLATE_ROOM = 0.22;

/**
 * Behind letters that stand over what is up with no plate: said on the letters themselves, so that it is as large as they
 * are (on the box round them it was as large as 16 px words, and white digits were lost on a white page). Close behind
 * them it is an edge, and further out soft; black, so on a dark picture it is not seen.
 */
const LETTERS_SHADOW =
  '0 0.03em 0.15em rgba(0, 0, 0, 0.8), 0 0 0.08em rgba(0, 0, 0, 0.8), 0 0 0.03em rgba(0, 0, 0, 0.9)';

/** A board's lamps, whole pixels apart: as tall as the size asks, or as wide as there is room for. */
const pitchFor = (size: number, across: number, width: number): number =>
  Math.max(2, Math.floor(Math.min(size / LAMPS_DOWN, width / across)));

/** The seconds standing alone: how much of the picture's height they take, and the widest of them (10), in lamps. */
const LAUNCH_HEIGHT = 0.52;
const LAUNCH_ACROSS = 11;

/**
 * The wallpaper behind it: what a screen shows with nothing up (render/wallpaper/NothingUp.tsx, where Part 6 draws the chosen
 * one; black until one is chosen), over black, covering what is up.
 */
function WallpaperBackdrop({
  state,
  canvas,
  from,
}: {
  state: EngineState | undefined;
  canvas: Size;
  /** It fades in from then (an animation's end is over); null: it is simply there. */
  from: number | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFade(ref, from, false);
  return (
    <div
      ref={ref}
      data-wallpaper-backdrop=""
      style={{ position: 'absolute', inset: 0, background: '#000000' }}
    >
      {state && <NothingUp shows={nothingUpShows(state)} state={state} canvas={canvas} />}
    </div>
  );
}

/** Its opacity as it fades in (or out) from a time by the engine's clock; null: it does not. */
function useFade(ref: RefObject<HTMLElement | null>, from: number | null, out: boolean): void {
  const paint = useCallback((): boolean => {
    const el = ref.current;
    if (!el) return false;
    if (from === null) {
      el.style.opacity = '';
      return false;
    }
    const t = engineNow() - from;
    if (t >= AUDIENCE_TIMER_FADE_MS) {
      el.style.opacity = out ? '0' : '';
      return false;
    }
    // Not yet: an animation's end plays first.
    if (t < 0 && out) {
      el.style.opacity = '';
      return !clockHeld();
    }
    const p = seg(t, 0, AUDIENCE_TIMER_FADE_MS, EASE.out);
    el.style.opacity = String(out ? 1 - p : p);
    return !clockHeld();
  }, [ref, from, out]);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      cancelAnimationFrame(frame);
      if (paint()) frame = requestAnimationFrame(tick);
    };
    tick();
    const off = onClockJump(tick);
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [paint]);
  useLayoutEffect(() => {
    paint();
  });
}

/** The time, its label and its ring or bar, as one block (full screen: in the middle; else in its corner). */
function TimeBlock({
  look,
  timer,
  now,
  shownAt,
  canvas,
  family,
  leaving = false,
  still = leaving,
}: {
  look: AudienceTimerLook;
  timer: TimerState;
  now: number;
  shownAt: number;
  canvas: Size;
  /** The font families of its words (words-font.ts). */
  family: string;
  /** Drawn only as it goes (its last ten seconds have come): never the timer itself. */
  leaving?: boolean;
  /** Its lamps as they are, whatever they were a moment ago: it comes in the place of a second that stood alone. */
  still?: boolean;
}) {
  const style = useContext(ClockStyleContext);
  const reduced = usePageReducedMotion();
  const size = timeSize(look, canvas.height);
  const text = audienceTimerText(look, timer, now, style);
  const color = timeColor(look, timer, now);
  // In dots, when every character has its lamps (a clock in a style of its own may not): else letters.
  const board = digitsOf(look) === 'dots' ? boardOf(text) : null;
  // The time before, while its lamps change to this one's.
  const turned = board && !reduced && !still ? changedAt(timer, now) : null;
  const changing = turned !== null && now - turned < LAMP_FADE_MS ? turned : null;
  const dots = (b: Board, width: number) => (
    <DotTime
      text={text}
      was={changing === null ? null : audienceTimerText(look, timer, changing - 1, style)}
      at={changing}
      pitch={pitchFor(size, b.across, width)}
      color={color}
      testId={leaving ? undefined : 'audience-timer-time'}
    />
  );
  const share = look.timeLeft === 'none' ? null : timeLeftShare(timer, now, shownAt);
  // Full screen a board stands on a plate, its label too; round a ring's disc the label has its own. (In a corner over
  // what is up the whole timer has one already.)
  const plated = board !== null && look.place === 'full';
  const ring = share !== null && look.timeLeft === 'ring';
  // Full screen over what is up, in letters: nothing is behind them. (In a corner the whole timer has its plate.)
  const bare = look.over === 'content' && look.place === 'full' && !plated;
  const behind = bare ? { textShadow: LETTERS_SHADOW } : {};
  const label =
    look.label.trim() === '' ? null : (
      <div
        data-testid={leaving ? undefined : 'audience-timer-label'}
        style={{
          ...OWN_DIRECTION,
          // One long word (a web address) ran off the screen, and pushed the time out of the middle.
          overflowWrap: 'anywhere',
          color: look.labelColor,
          fontSize: size * 0.3,
          fontWeight: 500,
          lineHeight: 1.2,
          textAlign: 'center',
          ...behind,
          ...(plated && ring
            ? {
                background: PLATE,
                padding: `${String(size * 0.05)}px ${String(size * 0.2)}px`,
                borderRadius: size,
              }
            : {}),
        }}
      >
        {look.label}
      </div>
    );
  let time: ReactNode;
  if (share !== null && ring) {
    const d = look.place === 'full' ? Math.round(canvas.height * 0.62) : Math.round(size * 2.6);
    time = (
      <div style={{ position: 'relative', width: d, height: d, display: 'grid', placeItems: 'center' }}>
        {plated && <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: PLATE }} />}
        <svg
          data-time-left="ring"
          viewBox="0 0 100 100"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            transform: 'rotate(-90deg)',
          }}
        >
          <circle cx="50" cy="50" r={RING_R} fill="none" stroke="rgba(255, 255, 255, 0.18)" strokeWidth="4" />
          <circle
            cx="50"
            cy="50"
            r={RING_R}
            fill="none"
            stroke={color === look.warn?.color ? color : look.timeLeftColor}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={`${String(Math.round(share * RING_LENGTH * 100) / 100)} ${String(Math.round(RING_LENGTH * 100) / 100)}`}
          />
        </svg>
        {board ? (
          <div style={{ position: 'relative' }}>{dots(board, d * 0.78)}</div>
        ) : (
          <span
            data-testid="audience-timer-time"
            data-time={text}
            style={{
              color,
              fontSize: fitting(size, text.length, d * 0.78),
              fontVariantNumeric: 'tabular-nums',
              ...behind,
            }}
          >
            {text}
          </span>
        )}
      </div>
    );
  } else {
    const width = canvas.width * widest(look);
    time = (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: size * 0.1 }}>
        {board ? (
          dots(board, plated ? width - 2 * PLATE_ROOM * size : width)
        ) : (
          <span
            data-testid="audience-timer-time"
            data-time={text}
            style={{
              color,
              fontSize: fitting(size, text.length, width),
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 1.05,
              textAlign: 'center',
              ...behind,
            }}
          >
            {text}
          </span>
        )}
        {share !== null && look.timeLeft === 'bar' && (
          <div
            data-time-left="bar"
            style={{
              height: Math.max(4, Math.round(size * 0.07)),
              borderRadius: size,
              background: 'rgba(255, 255, 255, 0.18)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${String(Math.round(share * 1000) / 10)}%`,
                background: color === look.warn?.color ? color : look.timeLeftColor,
              }}
            />
          </div>
        )}
      </div>
    );
  }
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: size * 0.12,
        fontFamily: family,
        fontWeight: 700,
        textShadow: look.over === 'content' && !bare ? '0 0.03em 0.15em rgba(0, 0, 0, 0.8)' : undefined,
        ...(plated && !ring
          ? { background: PLATE, padding: size * PLATE_ROOM, borderRadius: size * 0.2 }
          : {}),
      }}
    >
      {label}
      {time}
    </div>
  );
}

/** The plate a second stands on, no wider than it needs: what is behind is covered as little as can be. */
function LaunchPlate({ second, pitch }: { second: number; pitch: number }) {
  return (
    <div
      data-launch-plate=""
      style={{
        width: ((boardOf(String(second))?.across ?? LAUNCH_ACROSS) + 2.6) * pitch,
        height: (LAMPS_DOWN + 2.6) * pitch,
        borderRadius: 1.2 * pitch,
        background: PLATE,
      }}
    />
  );
}

/** What stands in the middle of the screen: the whole timer, its message, or one of its last ten seconds alone. */
type Standing = { second: number } | { body: ReactNode };

/**
 * A full-screen timer in dots (alpha.31): in its last ten seconds each second stands alone, large, and settles into its
 * place as the one before goes; at zero what its look says comes the same way. Otherwise the timer as it always stands.
 */
function InTheMiddle({
  shows,
  came,
  look,
  timer,
  now,
  shownAt,
  canvas,
  family,
}: {
  shows: Standing;
  /** What it is changing from, part-way; null at rest. */
  came: Came | null;
  look: AudienceTimerLook;
  timer: TimerState;
  now: number;
  shownAt: number;
  canvas: Size;
  family: string;
}) {
  const pitch = pitchFor(canvas.height * LAUNCH_HEIGHT, LAUNCH_ACROSS, canvas.width * 0.8);
  const alone = (second: number, at: number, leaving: boolean) => (
    <DotTime
      text={String(second)}
      was={null}
      at={null}
      pitch={pitch}
      color={timeColor(look, timer, at)}
      testId={leaving ? undefined : 'audience-timer-time'}
    />
  );
  const at = came?.at ?? null;
  // The second that stood alone before, if one did.
  const last = came?.second ?? null;
  if ('body' in shows)
    return (
      <>
        {last !== null && (
          <Settling at={at} grows={false} leaving={<LaunchPlate second={last} pitch={pitch} />}>
            {null}
          </Settling>
        )}
        <Settling
          at={at}
          grows={false}
          leaving={last === null || at === null ? null : alone(last, at - 1, true)}
        >
          {shows.body}
        </Settling>
      </>
    );
  return (
    <>
      <Settling
        // Still from 9 to 1; it comes with the 10, and is narrower from the 9.
        at={last === null || last === 10 ? at : null}
        grows={false}
        leaving={last === 10 ? <LaunchPlate second={last} pitch={pitch} /> : null}
      >
        <LaunchPlate second={shows.second} pitch={pitch} />
      </Settling>
      <Settling
        at={at}
        grows
        leaving={
          came === null ? null : last === null ? (
            <TimeBlock
              look={look}
              timer={came.timer}
              now={came.at - 1}
              shownAt={shownAt}
              canvas={canvas}
              family={family}
              leaving
            />
          ) : (
            alone(last, came.at - 1, true)
          )
        }
      >
        {alone(shows.second, now, false)}
      </Settling>
    </>
  );
}

/** Behind an animation over what is up: dark for its light, and nothing of the slide shows through (the owner, 24 Dec 2026). */
const SHOW_GROUND = 'rgb(4, 6, 12)';

/**
 * Words over an animation, on a calm of their own: nothing moving or patterned is behind them (the owner's rule). Dark
 * behind every letter and a little further, then fading out softly on every side, no box of its own; as strong as words
 * in their colour need (calmStrength).
 */
const [SIDE, EDGE] = ['1.6em', '0.9em'];
/** How much of it is there on the way in, slow at both ends. */
const EASED = [0, 0.16, 0.5, 0.84, 1];
const fadingOut = (way: string, over: string): string => {
  const stops = EASED.map((there, i) => `rgb(0 0 0 / ${String(there)}) calc(${over} * ${String(i / 4)})`);
  const back = EASED.map(
    (there, i) => `rgb(0 0 0 / ${String(there)}) calc(100% - ${over} * ${String(i / 4)})`,
  );
  return `linear-gradient(${way}, ${[...stops, ...back.reverse()].join(', ')})`;
};
const CALM_MASK = `${fadingOut('90deg', SIDE)}, ${fadingOut('180deg', EDGE)}`;
/**
 * The dark glass that a show has its time in (universes.ts), for the words over it: a pill close round them on one row,
 * the same with round corners on two (`--words`: how wide they are, as measured), with the same thin light on its edge.
 */
const PILL: CSSProperties = {
  top: '-0.2em',
  bottom: '-0.24em',
  left: '50%',
  width: 'calc(var(--words, 100%) + 1.8em)',
  transform: 'translateX(-50%)',
  boxSizing: 'border-box',
  border: 'max(1px, 0.035em) solid transparent',
  borderRadius: '0.84em',
  background: `linear-gradient(${SHOW_GLASS.dark.join()}) padding-box, linear-gradient(${SHOW_GLASS.rim.join()}) border-box`,
  boxShadow: 'inset 0 0 0 max(1px, 0.05em) rgb(116 134 172 / 0.2), 0 0.1em 0.5em rgb(0 0 0 / 0.3)',
};
/** It has room beside its words, whose two rows are as long as one another. */
const BESIDE_PILL: CSSProperties = { boxSizing: 'border-box', paddingInline: '0.9em', textWrap: 'balance' };
export function Calm({
  color,
  glass = false,
  children,
}: {
  color: string;
  glass?: boolean;
  children: string;
}) {
  return (
    <span style={{ ...OWN_DIRECTION, position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
      <span
        data-calm=""
        style={{
          position: 'absolute',
          ...(glass
            ? PILL
            : {
                // Past the words by more than it fades over: a font's own box is taller than its line.
                inset: `calc(-1.2 * ${EDGE}) calc(-1.1 * ${SIDE})`,
                background: SHOW_CALM,
                opacity: calmStrength(color),
                maskImage: CALM_MASK,
                maskComposite: 'intersect',
              }),
        }}
      />
      {/* Over every such calm of its timer: a long message's reaches up to the label. */}
      <span style={{ position: 'relative', zIndex: 1 }}>{children}</span>
    </span>
  );
}

/** A message of one line stands in the middle, in this share of the height; one of more grows up from there. */
const MESSAGE_HIGH = 0.24;

/** One of the animations in the time's place: the whole picture full screen, or a panel in its corner. */
function ShowBlock({
  show,
  look,
  timer,
  shownAt,
  canvas,
  family,
  message,
  goes,
  covered,
}: {
  show: TimerShow;
  look: AudienceTimerLook;
  timer: TimerState;
  shownAt: number;
  canvas: Size;
  family: string;
  /** At zero its message stands where the numbers stood, fading in from then (null: it is simply there). */
  message: { text: string; from: number | null } | null;
  /** Its end is over then, and it fades out: the wallpaper stands alone after it. */
  goes: number | null;
  covered: boolean;
}) {
  const style = useContext(ClockStyleContext);
  const ref = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const wordsRef = useRef<HTMLDivElement>(null);
  useFade(ref, goes, true);
  useFade(messageRef, message?.from ?? null, false);
  const full = look.place === 'full';
  const size = timeSize(look, canvas.height);
  const { width, height } = showSize(look, canvas);
  const label = look.label.trim();
  const said = message?.text ?? '';
  const words = showWords(label, said, show, { width, height });
  // Its time stands in dark glass, and so do the words above it: a soft dark is a smudge on its bright clouds.
  const inGlass = show === 'universes';
  // Worked out from their letters; then measured, for a font with wider ones: smaller yet, never larger.
  const ofIts = useCallback<ArrivalFilter>((faces) => facesChange(familiesIn([family]), faces), [family]);
  const fonts = useFontArrivals(ofIts);
  useLayoutEffect(() => {
    const fit = (box: HTMLElement, size: number, high: number) => {
      const draw = (px: number) => {
        box.style.fontSize = `${String(px)}px`;
        return box.offsetHeight <= high + 1;
      };
      draw(fittedSize(size, draw));
    };
    const [over, room, box] = [labelRef.current, messageRef.current, wordsRef.current];
    if (over) {
      fit(over, words.label, height * (inGlass ? LABEL.inGlass : LABEL.high));
      const its = over.querySelector<HTMLElement>('[data-calm] + span');
      if (inGlass && its) over.style.setProperty('--words', `${String(its.offsetWidth)}px`);
    }
    if (!room || !box) return;
    const { top, high } = messageRoom(over && over.offsetTop + over.offsetHeight, show, height);
    room.style.paddingTop = `${String(top)}px`;
    fit(box, words.message, high);
  }, [label, said, words.label, words.message, show, inGlass, width, height, family, fonts]);
  const frameAt = useCallback(
    (now: number, w: number, h: number): ShowFrame => showMoment({ look, timer, shownAt, style }, now, w, h),
    [timer, look, shownAt, style],
  );
  const stage = { show, frameAt, width, height, covered };
  return (
    <div
      ref={ref}
      style={{
        position: 'relative',
        // Its words are over its own calms alone, never over what covers the timer.
        isolation: 'isolate',
        width,
        height,
        overflow: 'hidden',
        fontFamily: family,
        borderRadius: full ? 0 : size * 0.15,
        background: look.over === 'content' ? SHOW_GROUND : undefined,
      }}
    >
      <TimerShowStage {...stage} />
      {label !== '' && (
        <div
          ref={labelRef}
          data-testid="audience-timer-label"
          style={{
            position: 'absolute',
            insetInline: '4%',
            top: '6%',
            color: look.labelColor,
            overflowWrap: 'anywhere',
            fontSize: words.label,
            fontWeight: 600,
            lineHeight: LABEL.line,
            textAlign: 'center',
            textShadow: '0 0.05em 0.25em rgba(0, 0, 0, 0.9)',
            ...(inGlass ? BESIDE_PILL : {}),
          }}
        >
          <Calm color={look.labelColor} glass={inGlass}>
            {label}
          </Calm>
        </div>
      )}
      {message !== null && (
        <div
          ref={messageRef}
          style={{
            position: 'absolute',
            inset: 0,
            boxSizing: 'border-box',
            paddingTop: words.top,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
            alignItems: 'center',
          }}
        >
          <div
            ref={wordsRef}
            data-testid="audience-timer-message"
            style={{
              flex: 'none',
              display: 'grid',
              placeContent: 'center',
              minHeight: height * MESSAGE_HIGH,
              maxWidth: '84%',
              color: look.color,
              fontSize: words.message,
              fontWeight: 800,
              lineHeight: MESSAGE.line,
              textAlign: 'center',
              // Two lines or three of one length: no last word alone.
              textWrap: 'balance',
              overflowWrap: 'anywhere',
              textShadow: '0 0.04em 0.2em rgba(0, 0, 0, 0.95)',
            }}
          >
            <Calm color={look.color}>{message.text}</Calm>
          </div>
          <div style={{ flex: `0 1 ${String(height * (1 - MESSAGE.foot))}px` }} />
        </div>
      )}
    </div>
  );
}

type CornerPlace = Exclude<AudienceTimerLook['place'], 'full' | 'free'>;
const CORNER: Record<CornerPlace, CSSProperties> = {
  'top-left': { top: '5%', left: '5%' },
  'top-right': { top: '5%', right: '5%' },
  'bottom-left': { bottom: '5%', left: '5%' },
  'bottom-right': { bottom: '5%', right: '5%' },
};

/**
 * A timer in a corner: 5% in from its edges, and past the standard messages' band where that runs along its edge
 * (`lift` at the bottom, `drop` at the top, canvas pixels as drawn): alpha.27 (ui-output12), the band was drawn over
 * the lower half of a timer in a bottom corner.
 */
export function timerCorner(place: CornerPlace, lift: number, drop: number): CSSProperties {
  const corner = CORNER[place];
  if (place.startsWith('bottom') && lift > 0) return { ...corner, bottom: `calc(5% + ${String(lift)}px)` };
  if (place.startsWith('top') && drop > 0) return { ...corner, top: `calc(5% + ${String(drop)}px)` };
  return corner;
}

/** A timer that was put somewhere by hand: its middle there, whatever its time is. */
export function putByHand(look: Pick<AudienceTimerLook, 'at'>): CSSProperties {
  const { x, y } = spotOf(look);
  // As wide as its words ask for: near an edge, what is left of the picture beside it would squeeze them.
  return {
    left: `${String(x * 100)}%`,
    top: `${String(y * 100)}%`,
    width: 'max-content',
    translate: '-50% -50%',
  };
}
/** The widest its words may be, in parts of the picture's width. */
const widest = (look: AudienceTimerLook): number =>
  look.place === 'full' ? 0.9 : look.place === 'free' ? Math.min(0.9, 0.4 * spotOf(look).scale) : 0.4;

/** A box in canvas pixels: left and right across, bottom and top up from the canvas's bottom edge. */
export interface CanvasSpan {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

/**
 * Where a timer in a bottom corner sits clear of a lower third on air (alpha.27, ui-output12, the A wave): its bottom
 * just above the lower third's band where the two would meet, `timer` its box at its own place. Left out (null): where
 * it is, as before: full screen, in a top corner, with no lower third, or one that does not reach it.
 */
export function timerClearOfLowerThird(
  place: AudienceTimerLook['place'],
  timer: CanvasSpan,
  third: CanvasSpan | null,
  gap: number,
): number | null {
  if (!third || !place.startsWith('bottom')) return null;
  if (timer.right <= third.left || timer.left >= third.right) return null;
  if (timer.bottom >= third.top || timer.top <= third.bottom) return null;
  return third.top + gap;
}

/** Each element's box laid out in `scene` (its offsets: an entrance's or a move's transform is not counted). */
function laidOut(element: HTMLElement, scene: HTMLElement): { left: number; top: number } {
  let left = 0;
  let top = 0;
  let at: HTMLElement | null = element;
  while (at && at !== scene) {
    left += at.offsetLeft;
    top += at.offsetTop;
    at = at.offsetParent as HTMLElement | null;
  }
  return { left, top };
}

/**
 * Keep a timer in a bottom corner just above a lower third on air that it would meet, and moving with it as the lower
 * third moves out of the standard band's way (its transform, render/transition/lift-glide.ts), so not one frame has them over each
 * other: measured as each is laid out, before the frame is drawn, again when either changes size or the lower third
 * comes, moves or goes. Where they do not meet, the timer's own place is left as it is.
 */
function useClearOfLowerThird(
  ref: RefObject<HTMLDivElement | null>,
  place: AudienceTimerLook['place'],
  canvas: Size,
  lift: number,
  drop: number,
  drawn: boolean,
): void {
  useLayoutEffect(() => {
    const corner = ref.current;
    if (!corner || !drawn || (place !== 'bottom-left' && place !== 'bottom-right')) return;
    const scene = corner.closest<HTMLElement>('[data-testid="scene"]');
    if (!scene) return;
    const own = String(timerCorner(place, lift, drop).bottom);
    const gap = Math.round(canvas.height * 0.02);
    // Not yet looked for: the first measure always starts the watching, lower third on air or not, so one that comes
    // after the timer is seen (with null here, a timer drawn first was never watched and stayed under it).
    let third: HTMLElement | null | undefined;
    const moves = new MutationObserver(() => {
      measure();
    });
    const sizes = new ResizeObserver(() => {
      measure();
    });
    const measure = () => {
      const root = scene.querySelector<HTMLElement>('[data-testid="lower-third-layer"]');
      const band = root?.querySelector<HTMLElement>('[data-lt-band]') ?? null;
      if (root !== third) {
        third = root;
        moves.disconnect();
        moves.observe(scene, { childList: true, subtree: true });
        if (root) moves.observe(root, { attributes: true, attributeFilter: ['style'] });
        sizes.disconnect();
        sizes.observe(corner);
        if (band) sizes.observe(band);
      }
      const height = scene.offsetHeight;
      let at: number | null = null;
      // Its holder's bottom edge, up from the scene's: its own place is 5% of the holder up from there, past the band.
      const holder = corner.offsetParent as HTMLElement | null;
      const holderUp = holder ? height - (laidOut(holder, scene).top + holder.offsetHeight) : 0;
      if (root && band && holder && corner.isConnected) {
        const bottom = holderUp + holder.offsetHeight * 0.05 + lift;
        const c = laidOut(corner, scene);
        const b = laidOut(band, scene);
        at = timerClearOfLowerThird(
          place,
          { left: c.left, right: c.left + corner.offsetWidth, bottom, top: bottom + corner.offsetHeight },
          {
            left: b.left,
            right: b.left + band.offsetWidth,
            bottom: height - (b.top + band.offsetHeight),
            top: height - b.top,
          },
          gap,
        );
      }
      const value = at === null ? own : `${String(Math.round(at - holderUp))}px`;
      if (corner.style.bottom !== value) corner.style.bottom = value;
      // Above it: moving as it moves (its transform, while it moves clear of the standard band).
      const transform = at === null ? '' : (root?.style.transform ?? '');
      if (corner.style.transform !== transform) corner.style.transform = transform;
    };
    measure();
    return () => {
      moves.disconnect();
      sizes.disconnect();
      corner.style.bottom = own;
      corner.style.transform = '';
    };
  }, [ref, place, canvas.height, lift, drop, drawn]);
}

/** One timer up (or fading out), in its look. */
function TimerUp({
  state,
  layer,
  off,
  timer,
  canvas,
  lift,
  drop,
  covered,
}: {
  state: EngineState | undefined;
  layer: AudienceTimerLayer;
  off: number | null;
  timer: TimerState;
  canvas: Size;
  lift: number;
  drop: number;
  covered: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const cornerRef = useRef<HTMLDivElement>(null);
  useFade(ref, off ?? layer.shownAt, off !== null);
  const polled = useNow(250);
  const look = lookOf(timer);
  const family = useWordsFont(look);
  // Lamps change as the second turns, not up to a quarter of a second after: asked for then too.
  const dots = digitsOf(look) === 'dots';
  const show = showOf(look);
  const turned = useTimerNow(dots || show ? timer : null);
  const now = dots || show ? Math.max(polled, turned) : polled;
  const reduced = usePageReducedMotion();
  const style = useContext(ClockStyleContext);
  // One that goes by itself at zero shows its 0:00 until the engine takes it off then, and fades out from there as
  // any hidden one does; nothing once faded out.
  const said = audienceTimerShows(look, timer, now);
  // An animation plays its end before the wallpaper stands alone, which comes in over its last moments.
  const zero = show ? zeroAt(timer, now) : null;
  const goes = said === 'wallpaper' && zero !== null ? zero + END_MS - AUDIENCE_TIMER_FADE_MS : null;
  const ending = zero !== null && goes !== null && now - zero < END_MS;
  const shows = said === 'gone' || ending ? 'time' : said;
  // In a bottom corner: above a lower third on air there (alpha.27, the A wave).
  useClearOfLowerThird(cornerRef, look.place, canvas, lift, drop, shows === 'time' || shows === 'message');
  if (off !== null && engineNow() - off >= AUDIENCE_TIMER_FADE_MS) return null;
  const warn = look.warn !== null && timeColor(look, timer, now) === look.warn.color && shows === 'time';
  // One of a countdown's last ten seconds, standing alone: it never flashes.
  const second = shows === 'time' ? launchSecond(look, timer, now) : null;
  const dim = shows === 'time' && show === null && second === null && timerDimmed(look, timer, now);
  const full = look.place === 'full';
  const wallpaper = look.over === 'wallpaper' || shows === 'wallpaper' || ending;
  const size = timeSize(look, canvas.height);
  let body: ReactNode = null;
  // What it is changing from, full screen in dots: into, through or out of its last ten seconds.
  const came = dots && full && !reduced ? launchCame(look, timer, now) : null;
  if (show && shows !== 'wallpaper')
    body = (
      <>
        <span
          data-testid="audience-timer-time"
          data-time={audienceTimerText(look, timer, now, style)}
          data-digits={show}
          className="sr-only"
        >
          {audienceTimerText(look, timer, now, style)}
        </span>
        <ShowBlock
          show={show}
          look={look}
          timer={timer}
          shownAt={layer.shownAt}
          canvas={canvas}
          family={family}
          message={shows === 'message' ? { text: look.zeroText, from: zero } : null}
          goes={goes}
          covered={covered}
        />
      </>
    );
  else if (shows === 'time')
    body = (
      <TimeBlock
        look={look}
        timer={timer}
        now={now}
        shownAt={layer.shownAt}
        canvas={canvas}
        family={family}
        still={came !== null}
      />
    );
  else if (shows === 'message')
    body = (
      <div
        data-testid="audience-timer-message"
        style={{
          ...OWN_DIRECTION,
          color: look.color,
          fontFamily: family,
          fontSize: Math.round(size * (full ? 0.45 : 0.5)),
          fontWeight: 700,
          textAlign: 'center',
          maxWidth: canvas.width * widest(look),
          overflowWrap: 'anywhere',
          textShadow: look.over === 'content' ? '0 0.03em 0.15em rgba(0, 0, 0, 0.8)' : undefined,
        }}
      >
        {look.zeroText}
      </div>
    );
  if (dots && full)
    body = (
      <InTheMiddle
        shows={second === null ? { body } : { second }}
        came={came}
        look={look}
        timer={timer}
        now={now}
        shownAt={layer.shownAt}
        canvas={canvas}
        family={family}
      />
    );
  return (
    <div
      ref={ref}
      data-layer="timer"
      data-timer={timer.id}
      data-place={look.place}
      data-over={look.over}
      data-shows={shows}
      data-at-zero={look.atZero}
      data-second={second ?? undefined}
      data-warn={warn ? 'true' : undefined}
      data-dim={dim ? 'true' : undefined}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      {wallpaper && (
        <WallpaperBackdrop state={state} canvas={canvas} from={look.over === 'wallpaper' ? null : goes} />
      )}
      {body !== null && (
        <div
          ref={cornerRef}
          style={{
            position: 'absolute',
            ...(look.place === 'full'
              ? { inset: 0, display: 'grid', placeItems: 'center' }
              : look.place === 'free'
                ? putByHand(look)
                : timerCorner(look.place, lift, drop)),
            ...(!full && look.over === 'content' && show === null
              ? {
                  background: dots ? PLATE : 'rgba(0, 0, 0, 0.55)',
                  padding: size * 0.25,
                  borderRadius: size * 0.15,
                }
              : {}),
            opacity: dim ? FLASH_DIM : undefined,
          }}
          data-timer-box=""
        >
          {body}
        </div>
      )}
    </div>
  );
}

/**
 * The timer for the audience up (`layer`), or the one just hidden fading out (`off`); nothing when neither, or its
 * timer is gone from the library.
 */
export function AudienceTimerView({
  state,
  layer,
  off,
  timers,
  canvas,
  lift = 0,
  drop = 0,
  covered = false,
}: {
  /** The show, for the wallpaper behind it (left out in a small picture: black). */
  state?: EngineState;
  layer: AudienceTimerLayer | null | undefined;
  off: { layer: AudienceTimerLayer; at: number } | null | undefined;
  timers: readonly TimerState[];
  canvas: Size;
  /** Canvas pixels kept clear at the bottom and the top for a corner: the standard messages' band (render/Scene.tsx). */
  lift?: number;
  drop?: number;
  /** Black-out or the Wallpaper lies over it (render/Scene.tsx): an animation is not drawn meanwhile. */
  covered?: boolean;
}) {
  const went = useAsItWent(off, timers);
  // It fades out from when it was hidden; an animation that ends by itself, as its end is over or as something goes up.
  // Once going it goes: what went up may have gone itself, or be another by now.
  const [gone, setGone] = useState<{ off: number; at: number } | null>(null);
  const goes = off
    ? state
      ? timerFadesAt({ layers: state.layers, timers: went ? [went] : [] }, off)
      : off.at
    : null;
  const fadesAt = off && goes !== null && gone?.off === off.at ? Math.min(gone.at, goes) : goes;
  if (off && fadesAt !== null && (gone?.off !== off.at || gone.at !== fadesAt))
    setGone({ off: off.at, at: fadesAt });
  const shown =
    layer ?? (off && fadesAt !== null && engineNow() - fadesAt < AUDIENCE_TIMER_FADE_MS ? off.layer : null);
  const timer = layer ? timers.find((t) => t.id === layer.timerId) : went;
  const up = Boolean(shown && timer);
  return (
    <>
      {/* A small picture of one look (no show behind it) has none to wait for. */}
      {state && <ShowsAhead show={state} timers={timers} canvas={canvas} up={up} />}
      {shown && timer && (
        <TimerUp
          key={`${shown.timerId}@${String(shown.shownAt)}`}
          state={state}
          layer={shown}
          off={layer ? null : fadesAt}
          timer={timer}
          canvas={canvas}
          lift={lift}
          drop={drop}
          covered={covered}
        />
      )}
    </>
  );
}
