import { fitStageTranslations } from './prepared-stage-fit';
import { useContext, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { EngineState } from '../../../../shared/engine/state';
import { languageView } from '../../../../shared/words/language-view';
import { StageDeckNext, StageDeckNow } from '../deck/DeckStep';
import type { Lang, RenderSlide, TextElement, TimerElement } from '../../../../shared/slides/model';
import type { HallPicture } from '../../../../shared/stage/stage-layouts';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { NO_AUDIENCE } from './audience-picture';
import { fontFamilyFor } from '../letters/fonts';
import { htmlLang, OWN_DIRECTION, textLang } from '../letters/lang';
import { translitSource } from '../../../../shared/words/tracks';
import { TimerText } from '../timer/TimerText';
import { useNow } from '../timer/useNow';
import { ClockStyleContext } from '../timer/clock-style';
import { type ClockStyle, formatClock } from '../../../../shared/words/format';
import { lookOf } from '../../../../shared/messages-and-timers/audience-timer';
import { wallAhead } from '../../../../shared/messages-and-timers/wall-clock';
import { StageMessageOnStage } from './StageMessageBanner';
import { createTextSizeObserver, type TextSizes } from '../letters/observe-text-sizes';

const NOTHING_UP = 'Nothing on the screens';

/**
 * What a stage screen says is up when no slide is: the background's kind, never the picture itself (a video input,
 * Session 50, as a video).
 */
export function backgroundWords(background: EngineState['layers']['background']): string {
  if (background?.kind === 'media')
    return `${background.media === 'image' ? 'Picture' : 'Video'} on the screens`;
  if (background?.kind === 'input') return 'Video input on the screens';
  return NOTHING_UP;
}

/**
 * What the hall sees with no slide and nothing behind one (alpha.31: the stage said nothing was up under a countdown to
 * the start): a timer full screen, or the picture-in-picture box; null for neither.
 */
function seenAlone({ layers, timers }: EngineState): string | null {
  const timer = timers.find((t) => t.id === layers.timer?.timerId);
  if (timer && lookOf(timer).place === 'full') return 'Timer';
  return layers.pip ? 'Picture in Picture' : null;
}

/** What a stage screen says is up when no slide is: the background, else what is seen alone. */
export function upWords(state: EngineState): string {
  const words = backgroundWords(state.layers.background);
  const alone = words === NOTHING_UP ? seenAlone(state) : null;
  return alone ? `${alone} on the screens` : words;
}

/**
 * What the audience screens show, as a stage layout's box of their state says it, from the hall as the page is
 * told it. None first (Session 53: with no audience group at all, a key and fill pair alone too, there are none to
 * be off, black or showing, as the audience picture box says; it said they were showing), then off (Session 51:
 * with Audience off they show this computer's desktop, whatever is up), then black-out, the Wallpaper (Session 55, in
 * the Logo's place), a picture or nothing. Until the page is told the hall, what is up: never that there are none.
 */
export function screensStateWords(state: EngineState, hall: HallPicture | null | undefined): string {
  if (hall === null) return NO_AUDIENCE;
  if (hall?.off === true) return 'Audience screens off';
  if (state.blackout) return 'Audience screens black';
  if (state.wallpaper) return 'Wallpaper on the audience screens';
  if (state.layers.slide || state.layers.background || seenAlone(state)) return 'Audience screens showing';
  // Nothing up: the chosen wallpaper shows (Session 55, Part 6), or black.
  return (state.chosenWallpaper?.pictures.length ?? 0) > 0
    ? 'Wallpaper on the audience screens'
    : 'Nothing on the audience screens';
}

/**
 * The same beside NOW on the Standard stage screen: said only while they do not show the picture, off, black or
 * with the Wallpaper up, which the performers must know while it lasts. Never that there are none (Session 53): that
 * lasts all the show, where none is how the mandir set it up (a hall with no screen, or a key and fill pair alone whose
 * video switcher may well put the picture on the hall's screens), and it would stand beside NOW at every slide,
 * words the performers can do nothing about. A layout's box of their state, chosen to say it, says so.
 */
export function screensStateNote(state: EngineState, off: boolean): string {
  if (off) return ' · AUDIENCE SCREENS OFF';
  if (state.blackout) return ' · AUDIENCE SCREENS BLACK';
  return state.wallpaper ? ' · WALLPAPER ON THE AUDIENCE SCREENS' : '';
}

/*
 * The stage screen (PLAN.md 4.3): what the performers need, in large text
 * on black. The slide on the screens and the one after it, the slide's
 * notes, the clock, and a message from the operator that the audience never
 * sees. No backgrounds, pictures or videos. One layout for now; layouts of
 * one's own are Phase 3.
 */

export const kindName = { image: 'Picture', video: 'Video', audio: 'Sound' } as const;

const textElements = (slide: RenderSlide) =>
  slide.elements.filter((e): e is TextElement => e.kind === 'text' && e.text.trim() !== '');

/** A slide's Timers (Session 50): a stage screen shows their time, live, after its words. */
const timerElements = (slide: RenderSlide) =>
  slide.elements.filter((e): e is TimerElement => e.kind === 'timer');

/** Smaller type for longer text: the size a slide's words start from (and never go above) on the Standard stage. */
function sizeFor(slide: RenderSlide, base: number): number {
  const chars = textElements(slide)
    .filter((el) => !el.preparedTranslation)
    .reduce((n, e) => n + e.text.length, 0);
  if (chars > 400) return Math.round(base * 0.45);
  if (chars > 240) return Math.round(base * 0.6);
  if (chars > 120) return Math.round(base * 0.78);
  return base;
}

/**
 * A slide's words in their own fonts (legacy fonts included), one box after
 * another, in one size and colour (left out: the size and colour around it,
 * as a stage layout's box sets them); then its Timers' time, live (Session 50).
 */
export function StageText({
  slide,
  size,
  dim = false,
  timers = [],
}: {
  slide: RenderSlide;
  size?: number;
  dim?: boolean;
  /** The state's timers, for the slide's Timers. */
  timers?: readonly TimerState[];
}) {
  // What its transliteration is of (Sessions 31–36, I18N-4), for the words' lang.
  const source = slide.translitOf ?? translitSource(slide.elements);
  return (
    <div
      style={{
        // Times the Standard stage's own fit (StageFit): 1, as before, unless the words would not fit.
        fontSize: size === undefined ? undefined : `calc(${String(size)}px * var(--stage-fit, 1))`,
        lineHeight: 1.25,
        color: size === undefined ? undefined : dim ? '#c9ced8' : '#ffffff',
      }}
    >
      {textElements(slide).map((el) => (
        <p
          key={el.id}
          data-stage-element={el.id}
          data-prepared-translation={el.preparedTranslation ? 'true' : undefined}
          lang={el.lang ? htmlLang(el.lang, source) : undefined}
          style={{
            ...OWN_DIRECTION,
            margin: '0 0 0.35em',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            fontFamily: fontFamilyFor(el.style.fontFamily, el.lang),
            ...(el.preparedTranslation ? { lineHeight: 1.45, fontWeight: 400 } : {}),
          }}
        >
          {el.runs && el.runs.length > 0
            ? el.runs.map((run, i) => {
                const lang = run.lang ?? el.lang;
                return (
                  <span
                    key={i}
                    lang={lang ? htmlLang(lang, source) : undefined}
                    style={{ fontFamily: fontFamilyFor(run.font ?? el.style.fontFamily, lang) }}
                  >
                    {run.text}
                  </span>
                );
              })
            : el.text}
        </p>
      ))}
      {timerElements(slide).map((el) => (
        <p
          key={el.id}
          data-stage-element={el.id}
          data-stage-timer={el.timerId}
          style={{ margin: '0 0 0.35em', whiteSpace: 'nowrap' }}
        >
          <TimerText timer={timers.find((t) => t.id === el.timerId)} />
        </p>
      ))}
    </div>
  );
}

/** The smallest the Standard stage makes a slide's words: a fifth of the size they start from. */
const STAGE_MIN_FIT = 0.2;

/**
 * The Standard stage's box for a slide's words, measured to fit (Sessions 31–36, SLD-7): the words start
 * at today's size for their length and only ever get smaller, so a long slide's last line shows. The box
 * says how far (data-stage-fit) for tests; with words that fit, nothing changes.
 */
function StageFit({
  testId,
  contents,
  children,
}: {
  testId: string;
  contents: RenderSlide | string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const update = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const b = box.current;
    if (!b) return;
    let words: HTMLElement | null = null;
    let measured: TextSizes | null = null;
    const observer = createTextSizeObserver(b, (measurement) => {
      const target = words;
      if (!target) return;
      const { width, height, wordsHeight } = measurement;
      // Ignore the resize caused by applying our own fit.
      if (
        measured?.width === width &&
        measured.height === height &&
        Math.abs(measured.wordsHeight - wordsHeight) <= 0.5
      )
        return;
      measured = measurement;
      const prepared = target.querySelector('[data-prepared-translation]') !== null;
      const shifted = target.style.top !== '' && target.style.top !== '0px';
      // Ordinary words (no checked translation, never moved for one) that fit at full size: nothing to measure, as
      // before prepared translations (text-measure-order.spec: no layout read after the paint).
      const shrunk = b.style.getPropertyValue('--stage-fit') !== '';
      if (!prepared && !shifted && !shrunk && wordsHeight <= height + 0.5) return;
      fitStageTranslations(target, b, () => {
        const fits = (fit: number) => {
          b.style.setProperty('--stage-fit', String(fit));
          measurement.wordsHeight = target.offsetHeight;
          return measurement.wordsHeight <= height + 0.5;
        };
        let lo = 1;
        if (!fits(1)) {
          lo = STAGE_MIN_FIT;
          let hi = 1;
          for (let i = 0; i < 12; i++) {
            const mid = (lo + hi) / 2;
            if (fits(mid)) lo = mid;
            else hi = mid;
          }
          fits(lo);
        }
        if (lo < 1) b.setAttribute('data-stage-fit', lo.toFixed(3));
        else {
          b.style.removeProperty('--stage-fit');
          b.removeAttribute('data-stage-fit');
        }
      });
      // The observer may report the height changed by showing/holding a secondary block.
      if (prepared) measurement.wordsHeight = target.offsetHeight;
    });
    const checkWords = () => {
      const child = b.firstElementChild;
      const next = child instanceof HTMLElement ? child : null;
      // Ordinary text is already at full size. A changed font or slide can let shrunk words grow
      // even when their measured height has not changed at the current fit.
      if (
        next === words &&
        !b.hasAttribute('data-stage-fit') &&
        !next?.querySelector('[data-prepared-translation]') &&
        (!next?.style.top || next.style.top === '0px')
      )
        return;
      words = next;
      measured = null;
      observer.observeWords(words);
    };
    update.current = checkWords;
    document.fonts.addEventListener('loadingdone', checkWords);
    return () => {
      update.current = null;
      document.fonts.removeEventListener('loadingdone', checkWords);
      observer.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    update.current?.();
  }, [contents]);
  return (
    <div ref={box} data-testid={testId} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
      {children}
    </div>
  );
}

const label = {
  fontSize: 30,
  fontWeight: 700,
  letterSpacing: '0.08em',
  color: '#8b93a3',
  margin: 0,
} as const;

export function StageView({
  state,
  languages = null,
  clockStyle,
  audienceOff = false,
}: {
  state: EngineState;
  /** The languages the stage screens show of a kirtan's slides, in order; null for all of them. */
  languages?: readonly Lang[] | null;
  /** How to write the time: Drashti's computer's way, on a stage display in another device's browser. */
  clockStyle?: ClockStyle | null;
  /** The hall's screens are off (Audience off, Session 51): said beside NOW. */
  audienceOff?: boolean;
}) {
  const now = useNow();
  const slide = state.layers.slide;
  const next = state.next;
  // Main's way of writing the time (Sessions 31–36, I18N-8): given, or the page's.
  const pageStyle = useContext(ClockStyleContext);
  const clock = formatClock(now + wallAhead(), clockStyle ?? pageStyle);
  const currentSlide = slide && !slide.slide.deck ? languageView(slide.slide, languages) : null;
  const nextSlide = next?.kind === 'slide' && !next.slide.deck ? languageView(next.slide, languages) : null;
  const currentLabel = upWords(state);
  const nextLabel =
    next?.kind === 'media'
      ? `${kindName[next.media]}: ${next.label}`
      : next?.kind === 'input'
        ? `Video input: ${next.name}`
        : 'End';
  return (
    <div
      data-testid="stage-view"
      style={{
        position: 'absolute',
        inset: 0,
        background: '#000000',
        color: '#ffffff',
        fontFamily: fontFamilyFor(null, null),
        display: 'flex',
        flexDirection: 'column',
        padding: 48,
        gap: 28,
      }}
    >
      {/* The stage message (Session 55, Part 15): fitted within the screen (render/stage-screen/stage-message-fit.ts). */}
      <StageMessageOnStage state={state} now={now} />
      {/* NOW and NEXT: what does not fit below a long stage message is cut at the screen's margin, never past it. */}
      <div style={{ display: 'flex', gap: 48, flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <section style={{ flex: 3, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={label}>
            NOW
            {screensStateNote(state, audienceOff)}
          </p>
          {/* A timer shown alone (Session 50): named, its time in the box. */}
          {slide?.timer && (
            <p data-testid="stage-timer-alone" style={{ fontSize: 40, color: '#8b93a3', margin: 0 }}>
              Timer: {slide.timer.name}
            </p>
          )}
          {/* A deck's slide (Session 54, C2): its step, as the hall's screens show it. */}
          {slide?.slide.deck ? (
            <StageDeckNow layer={slide} testId="stage-current" />
          ) : (
            <StageFit testId="stage-current" contents={currentSlide ?? currentLabel}>
              {currentSlide ? (
                <StageText slide={currentSlide} size={sizeFor(currentSlide, 92)} timers={state.timers} />
              ) : (
                <p style={{ fontSize: 56, color: '#6b7280', margin: 0 }}>{currentLabel}</p>
              )}
            </StageFit>
          )}
          {slide && slide.notes.trim() !== '' && (
            <div
              data-testid="stage-notes"
              lang={textLang(slide.notes)}
              style={{
                ...OWN_DIRECTION,
                fontSize: 40,
                lineHeight: 1.3,
                color: '#fde68a',
                borderTop: '3px solid #3f3f46',
                paddingTop: 16,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
                maxHeight: '32%',
                overflow: 'hidden',
              }}
            >
              {slide.notes}
            </div>
          )}
        </section>
        <aside style={{ flex: 2, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div
            data-testid="stage-clock"
            style={{
              fontSize: 120,
              fontWeight: 700,
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
              textAlign: 'right',
            }}
          >
            {clock}
          </div>
          {state.timers
            .filter((t) => t.kind !== 'clock' && (t.startedAt !== null || t.elapsedMs > 0))
            .map((t) => (
              <div
                key={t.id}
                data-testid="stage-timer"
                style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 24 }}
              >
                <span style={{ fontSize: 36, color: '#8b93a3', overflowWrap: 'anywhere' }}>
                  {t.name}
                  {t.startedAt === null ? ' (paused)' : ''}
                </span>
                <span style={{ fontSize: 96, fontWeight: 700, lineHeight: 1, color: '#fde68a' }}>
                  <TimerText timer={t} />
                </span>
              </div>
            ))}
          <p style={label}>NEXT</p>
          {/* A deck's next step, or its slide coming in (Session 54, C2): that step's last frame. */}
          {next?.kind === 'slide' && next.slide.deck ? (
            <StageDeckNext slide={next.slide} step={next.step ?? 0} testId="stage-next" />
          ) : (
            <StageFit testId="stage-next" contents={nextSlide ?? nextLabel}>
              {nextSlide ? (
                <StageText slide={nextSlide} size={sizeFor(nextSlide, 56)} dim timers={state.timers} />
              ) : next?.kind === 'media' || next?.kind === 'input' ? (
                // Media and video inputs are named, as the stage screen never draws them.
                <p style={{ fontSize: 48, color: '#c9ced8', margin: 0 }}>{nextLabel}</p>
              ) : (
                <p style={{ fontSize: 48, color: '#6b7280', margin: 0 }}>End</p>
              )}
            </StageFit>
          )}
        </aside>
      </div>
    </div>
  );
}
