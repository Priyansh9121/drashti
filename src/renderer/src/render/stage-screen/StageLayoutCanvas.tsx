import { fitStageTranslations } from './prepared-stage-fit';
import type { CSSProperties, ReactNode } from 'react';
import { useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { festivalsLine, samvatLine } from '../../../../shared/calendar/calendar';
import { QUOTE_LANGS } from '../../../../shared/wallpapers/idle';
import type { EngineState } from '../../../../shared/engine/state';
import { languageView } from '../../../../shared/words/language-view';
import { type PlaybackClock, playbackLeftMs } from '../../../../shared/video-and-sound/media';
import type { Lang, RenderSlide, TextElement } from '../../../../shared/slides/model';
import type { HallPicture, StageBox, StageLayout, StageVAlign } from '../../../../shared/stage/stage-layouts';
import { isPictureBox, STAGE_HEIGHT, STAGE_WIDTH } from '../../../../shared/stage/stage-layouts';
import { timerDuration } from '../../../../shared/messages-and-timers/timers';
import {
  type ArrivalFilter,
  exceptStudioFaces,
  useFontArrivals,
  withTextBoxes,
} from '../letters/font-arrivals';
import { fontFamilyFor, LANG_FONT_STACK } from '../letters/fonts';
import { backgroundWords, kindName, screensStateWords, StageText } from './StageView';
import { OWN_DIRECTION, textLang } from '../letters/lang';
import { boxFillStyle, boxWordsStyle, fitAgain, fitLargest } from './stage-box-look';
import { StageClockText } from './StageClockText';
import { StageTimerText } from './StageTimerText';
import { StageDeckNext, StageDeckNow } from '../deck/DeckStep';
import { useNow } from '../timer/useNow';
import { ClockStyleContext } from '../timer/clock-style';
import { type ClockStyle, formatClock } from '../../../../shared/words/format';
import { stageMessageColors, stageMessageData } from './StageMessageBanner';
import { STAGE_SIZE_FACTOR } from '../../../../shared/stage/stage-message';
import { wallAhead } from '../../../../shared/messages-and-timers/wall-clock';
import {
  atMessageFit,
  messageAlign,
  messageJustify,
  useStageMessageFit,
  wordsPast,
} from './stage-message-fit';

/*
 * A stage layout made in Drashti (shared/stage/stage-layouts.ts): its boxes on a
 * 1920 x 1080 canvas, each with what it shows, in its size (or as large as
 * fits), colour and alignment. The stage screens, the stage display in a
 * browser and the layout editor's picture all draw it with this. No
 * pictures or videos, as on the Standard stage screen, but in the audience
 * picture box (Session 50, AudienceBox): the hall's own picture; and in the
 * video input box (Session 55, StageInputBox): the chosen video input, live.
 */

/** The smallest font size a box tries when it fits its words (canvas pixels); the largest is its own (fitLargest). */
const FIT_MIN = 8;

/** Where a box's contents sit up and down (Session 54): at the top, as before, unless it says otherwise. */
const VALIGN = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;

/**
 * A box's contents at its size, or (size 'fit') as large as fits: the largest
 * font size at which the contents fit the box, found by measuring, up to `max`.
 * Since Session 54 at the top, in the middle or at the bottom, and in the box's
 * own look (`words`: bold, an outline, a shadow).
 */
function Sized({
  size,
  children,
  again,
  max,
  valign,
  words,
  arrivals,
}: {
  size: number | 'fit';
  children: ReactNode;
  again: unknown;
  max: number;
  valign: StageVAlign | undefined;
  words: CSSProperties;
  /** The fonts' arrivals it is fitted again at (R03, render/letters/font-arrivals.ts). */
  arrivals: ArrivalFilter;
}) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  // Fitted again as a font its words are drawn in arrives (`arrivals`: the box's own fonts are the bundled ones, and a
  // slide's words are in their own, which may be the studio's).
  const fonts = useFontArrivals(arrivals, size === 'fit');
  useLayoutEffect(() => {
    const b = box.current;
    const w = inner.current;
    if (!b || !w) return;
    fitStageTranslations(w, b, () => {
      if (size !== 'fit') return;
      const fits = (px: number) => {
        w.style.fontSize = `${px}px`;
        return w.offsetHeight <= b.clientHeight + 0.5 && w.scrollWidth <= b.clientWidth + 0.5;
      };
      let lo = FIT_MIN;
      let hi = Math.min(max, Math.max(FIT_MIN, b.clientHeight));
      if (fits(hi)) lo = hi;
      else
        for (let i = 0; i < 14; i++) {
          const mid = (lo + hi) / 2;
          if (fits(mid)) lo = mid;
          else hi = mid;
        }
      w.style.fontSize = `${Math.floor(lo)}px`;
      b.setAttribute('data-fit-size', String(Math.floor(lo)));
    });
  }, [size, again, fonts, max]);
  const placed =
    valign === undefined || valign === 'top'
      ? {}
      : { display: 'flex', flexDirection: 'column' as const, justifyContent: VALIGN[valign] };
  return (
    <div ref={box} style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden', ...placed }}>
      <div ref={inner} style={size === 'fit' ? words : { ...words, fontSize: size }}>
        {children}
      </div>
    </div>
  );
}

/** A message box's words, measured against the box (stage-message-fit.ts): the block of them inside it. */
const messageWordsPast = (place: HTMLElement): boolean => {
  const words = place.firstElementChild;
  return words instanceof HTMLElement && wordsPast(place, words);
};

/**
 * A message box of a size of its own (the owner, 24 Nov 2026): the stage message at its size while it fits the box; one
 * that would run past it wraps, is centred in it and is drawn only as much smaller as it must be (never larger). Drawn
 * as Sized draws a box of a size, so a message that fits looks exactly as before.
 */
function MessageSized({
  size,
  children,
  again,
  valign,
  words,
}: {
  size: number;
  children: ReactNode;
  again: unknown;
  valign: StageVAlign | undefined;
  words: CSSProperties;
}) {
  const box = useRef<HTMLDivElement>(null);
  useStageMessageFit(box, messageWordsPast, again);
  return (
    <div
      ref={box}
      style={{
        position: 'relative',
        flex: 1,
        minHeight: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: messageJustify(VALIGN[valign ?? 'top']),
      }}
    >
      <div style={{ ...words, fontSize: atMessageFit(`${String(size)}px`) }}>{children}</div>
    </div>
  );
}

/**
 * How long is left on a playing file: its pass, when it loops; held where it is while paused (music). To its
 * end point, and from where it jumped to (a marker, Back 15 s or Forward 15 s: Session 50).
 */
function leftOn(
  layer: PlaybackClock & { durationMs?: number; pausedAtMs?: number },
  now: number,
): number | null {
  const d = layer.durationMs;
  if (d === undefined || d <= 0) return null;
  return playbackLeftMs(layer, d, now);
}

const muted = '#8b93a3';

/** A small label above a box's contents. */
function BoxLabel({ label }: { label: string }) {
  return (
    <p
      style={{
        margin: 0,
        fontSize: 30,
        fontWeight: 700,
        letterSpacing: '0.08em',
        lineHeight: 1.25,
        fontFamily: fontFamilyFor(null, null),
        color: muted,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
      }}
    >
      {label}
    </p>
  );
}

function BoxContents({
  box,
  state,
  languages,
  clockStyle,
  now,
  hall,
}: {
  box: StageBox;
  state: EngineState;
  languages: readonly Lang[] | null;
  /** How the clock box writes the time: Main's way, as the layout is given it. */
  clockStyle: ClockStyle | null | undefined;
  now: number;
  /**
   * The hall as the page is told it (Session 50): the box of the audience screens' state says when they are off
   * (Audience off, Session 51) and when there are none (no audience group at all, Session 53).
   */
  hall: HallPicture | null | undefined;
}): ReactNode {
  const slide = state.layers.slide;
  switch (box.kind) {
    case 'current':
      if (slide) return <StageText slide={languageView(slide.slide, languages)} timers={state.timers} />;
      return <p style={{ margin: 0, color: muted }}>{backgroundWords(state.layers.background)}</p>;
    case 'next': {
      const next = state.next;
      if (next?.kind === 'slide')
        return <StageText slide={languageView(next.slide, languages)} timers={state.timers} />;
      if (next?.kind === 'media')
        return <p style={{ margin: 0 }}>{`${kindName[next.media]}: ${next.label}`}</p>;
      // A video input item (Session 51): named, as the screens never draw it here.
      if (next?.kind === 'input') return <p style={{ margin: 0 }}>{`Video input: ${next.name}`}</p>;
      return <p style={{ margin: 0, color: muted }}>End</p>;
    }
    case 'notes':
      return slide && slide.notes.trim() !== '' ? (
        <p
          lang={textLang(slide.notes)}
          style={{ ...OWN_DIRECTION, margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        >
          {slide.notes}
        </p>
      ) : null;
    case 'clock': {
      // Its own way of writing the time (Session 54), redrawn as a timer box is (Part A's review).
      const time = <StageClockText box={box} style={clockStyle} />;
      if (!box.calendar || !state.calendar) return time;
      const lang = box.lang ?? 'gu';
      return (
        <div>
          <div>{time}</div>
          <div
            lang={lang}
            data-samvat={lang}
            style={{ fontSize: '0.36em', fontFamily: LANG_FONT_STACK[lang] }}
          >
            {samvatLine(state.calendar, lang)}
          </div>
        </div>
      );
    }
    case 'quote': {
      const quote = state.quote;
      if (!quote) return null;
      return (
        <div data-quote={quote.id}>
          {QUOTE_LANGS.filter((l) => quote.words[l] !== undefined).map((l) => (
            <p key={l} lang={l} style={{ margin: 0, fontFamily: LANG_FONT_STACK[l], whiteSpace: 'pre-wrap' }}>
              {quote.words[l]}
            </p>
          ))}
          {quote.attribution !== '' && (
            <p style={{ margin: 0, fontSize: '0.6em', color: muted }}>— {quote.attribution}</p>
          )}
        </div>
      );
    }
    case 'samvat': {
      const day = state.calendar;
      if (!day) return null;
      const lang = box.lang ?? 'gu';
      const festivals = festivalsLine(day, lang);
      return (
        <div lang={lang} data-samvat={lang} style={{ fontFamily: LANG_FONT_STACK[lang] }}>
          <div>{samvatLine(day, lang)}</div>
          {festivals && <div style={{ fontWeight: 700 }}>{festivals}</div>}
        </div>
      );
    }
    case 'timer': {
      // In the box's format, colours and flash (Session 54): as TimerText drew it, for a box with none.
      if (box.timerId) {
        const timer = state.timers.find((t) => t.id === box.timerId);
        return (
          <span style={{ whiteSpace: 'nowrap' }}>
            <StageTimerText box={box} timer={timer} />
          </span>
        );
      }
      const running = state.timers.filter(
        (t) => t.kind !== 'clock' && (t.startedAt !== null || t.elapsedMs > 0),
      );
      return (
        <div>
          {running.map((t) => (
            <div key={t.id} data-stage-timer={t.id} style={{ whiteSpace: 'nowrap' }}>
              <span style={{ fontSize: '0.4em', color: muted, marginRight: '0.4em' }}>
                {t.name}
                {t.startedAt === null ? ' (paused)' : ''}
              </span>
              <StageTimerText box={box} timer={t} />
            </div>
          ))}
        </div>
      );
    }
    case 'stageMessage':
      return state.stageMessage !== null ? (
        <div
          data-testid="stage-box-message"
          lang={textLang(state.stageMessage)}
          // Its flash and its own size against the box's (Session 55, Part 15; a box that fits its words fills it).
          {...stageMessageData(state.stageCall)}
          style={{
            ...OWN_DIRECTION,
            fontSize: `${String(STAGE_SIZE_FACTOR[state.stageCall?.size ?? 'standard'])}em`,
            // Its colours, or amber with the box's own words' colour (24 Nov 2026).
            ...stageMessageColors(state.stageCall, now, box.color),
            borderRadius: '0.25em',
            padding: '0.15em 0.4em',
            fontWeight: 700,
            overflowWrap: 'anywhere',
            // Centred while made smaller to fit its box (MessageSized), else aligned as the box says.
            textAlign: messageAlign(box.align) as CSSProperties['textAlign'],
          }}
        >
          {state.stageMessage}
        </div>
      ) : null;
    case 'upcoming':
      return state.upcoming.length > 0 ? (
        <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
          {state.upcoming.slice(0, box.count ?? 4).map((item) => (
            <li
              key={item.id}
              style={
                item.kind === 'header'
                  ? {
                      color: muted,
                      fontSize: '0.7em',
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      marginTop: '0.3em',
                    }
                  : { overflowWrap: 'anywhere' }
              }
            >
              {item.kind === 'header' ? item.label.toUpperCase() : item.label}
            </li>
          ))}
        </ol>
      ) : (
        <p style={{ margin: 0, color: muted }}>End of the playlist</p>
      );
    case 'mediaLeft': {
      const bg = state.layers.background;
      const audio = state.layers.audio;
      const video = bg?.kind === 'media' && bg.media === 'video' ? leftOn(bg, now) : null;
      const sound = audio ? leftOn(audio, now) : null;
      const rows: [string, number][] = [];
      if (video !== null) rows.push(['Video', video]);
      if (sound !== null) rows.push(['Sound', sound]);
      return rows.length > 0 ? (
        <div>
          {rows.map(([what, ms]) => (
            <div key={what} style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
              <span style={{ fontSize: '0.4em', color: muted, marginRight: '0.4em' }}>{what}</span>
              {timerDuration(ms, true)}
            </div>
          ))}
        </div>
      ) : null;
    }
    case 'screensState':
      return <span>{screensStateWords(state, hall)}</span>;
    case 'audience':
    case 'videoInput':
      // Drawn by the box itself (AudienceBox, StageInputBox), never as words.
      return null;
    case 'text':
      return (
        <p
          lang={textLang(box.text ?? '')}
          style={{ ...OWN_DIRECTION, margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        >
          {box.text ?? ''}
        </p>
      );
  }
}

export function StageLayoutCanvas({
  layout,
  state,
  languages = null,
  clockStyle,
  hall,
  audience,
  videoInput,
  background,
}: {
  layout: StageLayout;
  state: EngineState;
  /** The languages the group shows of a kirtan's slides, in order; null for all of them. */
  languages?: readonly Lang[] | null;
  /** How to write the time: Drashti's computer's way, on a stage display in another device's browser. */
  clockStyle?: ClockStyle | null;
  /**
   * The hall's group and canvas, for an audience picture box (Session 50); null with no audience group at all,
   * the box black and saying so (Session 52: it drew every layer and language), and left out while not known,
   * the box black alone. The box of the audience screens' state says it off and none too (Sessions 51 and 53).
   */
  hall?: HallPicture | null;
  audience: ReactNode;
  videoInput: ReactNode;
  background?: ReactNode;
}) {
  const now = useNow(250);
  // Main's way of writing the time (Sessions 31–36, I18N-8): given, or the page's.
  const pageStyle = useContext(ClockStyleContext);
  const style = clockStyle ?? pageStyle;
  const clock = formatClock(now + wallAhead(), style);
  // A box showing a slide's words draws them in their own fonts (StageText), which may be one of the Lower Thirds
  // studio's: fitted again at those faces too. Every other box's words are in the bundled fonts (R03).
  const current = state.layers.slide?.slide;
  const next = state.next?.kind === 'slide' ? state.next.slide : undefined;
  const currentArrivals = useMemo(() => withTextBoxes(textBoxesOf(current)), [current]);
  const nextArrivals = useMemo(() => withTextBoxes(textBoxesOf(next)), [next]);
  return (
    <div
      data-testid="stage-layout"
      data-layout={layout.id}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: STAGE_WIDTH,
        height: STAGE_HEIGHT,
        overflow: 'hidden',
        background: layout.background,
      }}
    >
      {background}
      {layout.boxes.map((box) => (
        <div
          key={box.id}
          data-stage-box={box.kind}
          data-box-id={box.id}
          style={{
            position: 'absolute',
            left: box.frame.x,
            top: box.frame.y,
            width: box.frame.width,
            height: box.frame.height,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            // The hall's picture (Session 50) and the video input (Session 55) take on nothing from around them (a
            // colour, a font, a line height, an alignment), so they draw exactly as on the hall's own screens.
            ...(isPictureBox(box.kind)
              ? {}
              : {
                  color: box.color,
                  fontFamily: fontFamilyFor(null, null),
                  textAlign: box.align,
                  lineHeight: 1.25,
                  // Its fill, as see-through as set (Session 54).
                  ...boxFillStyle(box),
                }),
          }}
        >
          {box.label !== '' && <BoxLabel label={box.label} />}
          {box.kind === 'audience' ? (
            audience
          ) : box.kind === 'videoInput' ? (
            videoInput
          ) : box.kind === 'current' && state.layers.slide?.slide.deck ? (
            // A deck's slide (Session 54, C2): its step, as the hall's screens show it, fitted in the box.
            <StageDeckNow layer={state.layers.slide} />
          ) : box.kind === 'next' && state.next?.kind === 'slide' && state.next.slide.deck ? (
            // A deck's next step, or its slide coming in: that step's last frame.
            <StageDeckNext slide={state.next.slide} step={state.next.step ?? 0} />
          ) : box.kind === 'stageMessage' && box.size !== 'fit' ? (
            // The stage message in a box of a size of its own: fitted in it when it would run past (the owner, 24 Nov).
            <MessageSized
              size={box.size}
              again={`${state.stageMessage ?? ''}|${state.stageCall?.size ?? 'standard'}|${fitAgain(box, state, now, style)}|${String(box.size)}|${box.label}|${box.valign ?? 'top'}`}
              valign={box.valign}
              words={boxWordsStyle(box)}
            >
              <BoxContents
                box={box}
                state={state}
                languages={languages}
                clockStyle={style}
                now={now}
                hall={hall}
              />
            </MessageSized>
          ) : (
            <Sized
              size={box.size}
              again={`${box.kind}|${clock}|${JSON.stringify(contentKey(box, state, hall))}|${fitAgain(box, state, now, style)}`}
              max={fitLargest(box)}
              valign={box.valign}
              words={boxWordsStyle(box)}
              arrivals={
                box.kind === 'current'
                  ? currentArrivals
                  : box.kind === 'next'
                    ? nextArrivals
                    : exceptStudioFaces
              }
            >
              <BoxContents
                box={box}
                state={state}
                languages={languages}
                clockStyle={style}
                now={now}
                hall={hall}
              />
            </Sized>
          )}
        </div>
      ))}
    </div>
  );
}

/** A slide's text boxes (StageText draws each in its own fonts). */
const textBoxesOf = (slide: RenderSlide | undefined): TextElement[] =>
  slide?.elements.filter((e): e is TextElement => e.kind === 'text') ?? [];

/** What a box shows, so a box that fits its words measures again when they change. */
function contentKey(box: StageBox, state: EngineState, hall: HallPicture | null | undefined): unknown {
  switch (box.kind) {
    case 'current':
      return [state.layers.slide?.slide.id, state.layers.slide?.shownAt, state.layers.background?.kind];
    case 'next':
      return state.next;
    case 'notes':
      return state.layers.slide?.notes;
    case 'timer':
      return state.timers.map((t) => [t.id, t.startedAt, t.elapsedMs]);
    case 'stageMessage':
      return state.stageMessage;
    case 'upcoming':
      return state.upcoming;
    case 'mediaLeft':
      return [state.layers.background, state.layers.audio];
    case 'screensState':
      return [
        hall === null,
        hall?.off === true,
        state.blackout,
        state.wallpaper,
        state.layers.slide?.slide.id,
        state.layers.background?.kind,
      ];
    case 'clock':
    case 'samvat':
      return [box.calendar, box.lang, state.calendar];
    case 'quote':
      return state.quote;
    case 'audience':
    case 'videoInput':
      return null;
    case 'text':
      return box.text;
  }
}
