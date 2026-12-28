import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  LOWER_THIRD_FONTS,
  type LowerThirdFont,
} from '../../../../shared/lower-thirds/templates/lower-third-fonts';
import { STAGE_TIMER_FORMATS, type StageTimerFormat } from '../../../../shared/stage/stage-layouts';
import {
  AT_ZERO_NAMES,
  AUDIENCE_TIMER_AT_ZERO,
  AUDIENCE_TIMER_OVER,
  AUDIENCE_TIMER_PLACES,
  AUDIENCE_TIMER_SIZE,
  type AudienceTimerAtZero,
  type AudienceTimerLook,
  type AudienceTimerOver,
  type AudienceTimerPlace,
  CHILDREN_SHOWS,
  DEFAULT_TIMER_LOOK,
  DIGITS_NAMES,
  digitsOf,
  LABEL_MAX,
  OVER_NAMES,
  PLACE_NAMES,
  SHAPE_NAMES,
  showOf,
  spotOf,
  TIME_LEFT_SHAPES,
  type TimeLeftShape,
  TIMER_DIGITS,
  type TimerDigits,
  type TimerShow,
  type TimerSpot,
  withDigits,
  ZERO_TEXT_MAX,
} from '../../../../shared/messages-and-timers/timer-look';
import {
  AUDIENCE_TIMER_FADE_MS,
  lookOf,
  SHOW_END_MS,
} from '../../../../shared/messages-and-timers/audience-timer';
import { countsDown, type TimerState } from '../../../../shared/messages-and-timers/timers';
import { AudienceTimerView } from '../../render/timer/AudienceTimer';
import { engineNow } from '../../render/timer/clock';
import { fontFamilyFor } from '../../render/letters/fonts';
import { PlacedInParent } from '../../render/slide/Placed';
import { Button, IconButton } from '../../ui/buttons/Button';
import { choiceCard, ChosenMark } from '../../ui/buttons/choice';
import { TimerHand, TimerSpotFields } from './TimerHand';
import { chunk31 } from '../../ui/chunk';
import { cx } from '../../ui/drawing/cx';
import { Dialog } from '../../ui/dialogs/Dialog';
import { ColorInput, Field, NumberInput, Select, TextInput } from '../../ui/panels/Field';
import { Minus, Play, Plus, Square } from '../../ui/drawing/icons';
import { motionOff } from '../../ui/movement/motion';
import { radioKeys, radioTabIndex } from '../../ui/buttons/radio';
import { whenFree } from '../../ui/panels/when-free';
import { Checkbox } from '../../ui/buttons/Toggle';

/*
 * A timer's look for the audience (Session 55, Part 15, shared/messages-and-timers/timer-look.ts), beside a small picture of it as the
 * hall's screens draw it: where it goes (full screen or a corner), over the wallpaper or over what is up, its size,
 * font and colours, a label above it, how it writes the time, letters, a board of dots or an animation (alpha.31: a
 * gallery of small pictures), a ring or a bar of the time left, a warning colour and a flash near the end, what it does at
 * zero, and whether the stage screens show it too. Its end can be seen once in the picture. Kept with the timer.
 */

const CANVAS = { width: 1920, height: 1080 };

const FORMAT_NAMES: Record<StageTimerFormat, string> = {
  auto: 'As needed (5:00, 1:05:00)',
  mss: 'Minutes and seconds (65:00)',
  hmmss: 'Hours too (0:05:00)',
};

const sizeWords = (n: number): string =>
  n === 0
    ? 'Standard'
    : `${String(Math.abs(n))} ${Math.abs(n) === 1 ? 'step' : 'steps'} ${n > 0 ? 'bigger' : 'smaller'}`;

const TimerShowPicture = chunk31(() => import('./TimerShowPicture')).part((m) => m.TimerShowPicture);

/** The end of a countdown is looked at from here: its last ten seconds. */
const LAST_MS = 10_000;
/** What comes at zero stands a moment before the picture is the timer's own again. */
const AFTER_MS = 900;

/** `timer` as a countdown running since `from` (the engine's clock), its last ten seconds to go. */
function inItsLastSeconds(timer: TimerState, from: number): TimerState {
  const durationMs = timer.kind === 'countdown' ? Math.max(LAST_MS, timer.durationMs) : 300_000;
  return {
    ...timer,
    kind: 'countdown',
    targetTime: null,
    durationMs,
    elapsedMs: durationMs - LAST_MS,
    startedAt: from,
  };
}

/** A timer as a hall's screen draws it, small. */
function SmallScreen({
  timer,
  shownAt,
  fadesAt = null,
}: {
  timer: TimerState;
  shownAt: number;
  /** It has gone by itself, and fades out from then. */
  fadesAt?: number | null;
}) {
  const layer = { timerId: timer.id, shownAt };
  return (
    <PlacedInParent content={CANVAS} mode="fit" className="absolute inset-0">
      <div className="relative h-[1080px] w-[1920px]">
        <AudienceTimerView
          layer={fadesAt === null ? layer : null}
          off={fadesAt === null ? null : { layer, at: fadesAt }}
          timers={[timer]}
          canvas={CANVAS}
        />
      </div>
    </PlacedInParent>
  );
}

/** A countdown of five minutes, stopped with 7.6 s left: every small picture stands there. */
const STOPPED: TimerState = {
  id: 'picture',
  name: '',
  kind: 'countdown',
  durationMs: 300_000,
  targetTime: null,
  allowsOverrun: false,
  startedAt: null,
  elapsedMs: 300_000 - 7600,
};

/** Letters or dots as a small picture of the hall's; pointed at, the last ten seconds over and over. */
function PlainPicture({
  digits,
  color,
  font,
  playing,
}: Pick<AudienceTimerLook, 'color' | 'font'> & { digits: TimerDigits; playing: boolean }) {
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => {
    if (!playing) return;
    const again = () => {
      setFrom(engineNow());
    };
    const first = setTimeout(again, 0);
    const round = setInterval(again, LAST_MS + 2000);
    return () => {
      clearTimeout(first);
      clearInterval(round);
      setFrom(null);
    };
  }, [playing]);
  const timer = useMemo(
    () => ({
      ...(from === null ? STOPPED : inItsLastSeconds(STOPPED, from)),
      look: withDigits(
        { ...DEFAULT_TIMER_LOOK, color, font, size: 4, over: 'wallpaper', warn: null },
        digits,
      ),
    }),
    [from, color, font, digits],
  );
  return <SmallScreen timer={timer} shownAt={0} />;
}

/** The colour an animation's numbers have of their own, where that is not its gold. */
const OWN_COLOR: Partial<Record<TimerShow, string>> = {
  drums: '#fff8e6',
  neon: '#ff7a12',
  mercury: '#dfe3ea',
  crystal: '#eaf1fa',
};

/** An animation as a small picture; until that is drawn, its time in plain numbers, so no choice is ever empty. */
function ShowPicture({
  show,
  color,
  font,
  playing,
}: Pick<AudienceTimerLook, 'color' | 'font'> & { show: TimerShow; playing: boolean }) {
  const [drawn, setDrawn] = useState(false);
  const onDrawn = useCallback(() => {
    setDrawn(true);
  }, []);
  return (
    <>
      <svg
        viewBox="0 0 160 90"
        data-first-look={drawn ? undefined : 'true'}
        className={cx('absolute inset-0 size-full', drawn && 'invisible')}
      >
        <text
          x="80"
          y="45"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="50"
          fontWeight="700"
          fontFamily={fontFamilyFor(font, null)}
          fill={color === DEFAULT_TIMER_LOOK.color ? (OWN_COLOR[show] ?? '#f0c45c') : color}
        >
          8
        </text>
      </svg>
      <span className={cx('absolute inset-0', !drawn && 'invisible')}>
        <TimerShowPicture show={show} color={color} font={font} playing={playing} onDrawn={onDrawn} />
      </span>
    </>
  );
}

/** The gallery's two parts: the children's animations stand last, under a heading of their own. */
const FOR_CHILDREN: readonly TimerDigits[] = CHILDREN_SHOWS;
const FOR_ALL = TIMER_DIGITS.filter((d) => !FOR_CHILDREN.includes(d));
const GRID = 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4';

/** The picture right above or below `from`, or the nearest one in the next row that way. */
function nextRow(all: readonly HTMLElement[], from: HTMLElement, way: 1 | -1): number {
  const at = from.getBoundingClientRect();
  let best = -1;
  let least = Infinity;
  all.forEach((el, i) => {
    const { left, top } = el.getBoundingClientRect();
    const down = (top - at.top) * way;
    // A row counts for more than any way across it.
    const far = down * 100 + Math.abs(left - at.left);
    if (down > 1 && far < least) [best, least] = [i, far];
  });
  return best;
}

/**
 * How the time is drawn: letters, dots or one of the animations (alpha.31), each a small picture in the look's own
 * colour. The one pointed at, or with the keyboard on it, plays its end; the others stand still.
 */
function DigitsChoice({
  look,
  onChoose,
}: {
  look: AudienceTimerLook;
  onChoose: (digits: TimerDigits) => void;
}) {
  const id = useId();
  const chosen = digitsOf(look);
  const [pointed, setPointed] = useState<TimerDigits | null>(null);
  const leave = (d: TimerDigits) => {
    setPointed((was) => (was === d ? null : was));
  };
  const along = radioKeys(TIMER_DIGITS, chosen, onChoose);
  const still = motionOff();
  // The one it has is in sight as the dialog opens, however far down the gallery it is.
  const chosenRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    chosenRef.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const choice = (d: TimerDigits) => {
    const show = showOf({ digits: d });
    const playing = d === pointed && !still;
    const picture = { color: look.color, font: look.font, playing };
    return (
      <button
        key={d}
        ref={d === chosen ? chosenRef : undefined}
        type="button"
        role="radio"
        aria-checked={d === chosen}
        aria-label={DIGITS_NAMES[d]}
        tabIndex={radioTabIndex(d === chosen, 0, true)}
        data-testid={`timer-digits-${d}`}
        data-playing={playing ? 'true' : undefined}
        onClick={() => {
          onChoose(d);
        }}
        onFocus={() => {
          // The keyboard's, not the focus a click gives (as the slide changes' gallery has it).
          if (document.body.hasAttribute('data-by-key')) setPointed(d);
        }}
        onBlur={() => {
          leave(d);
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'touch') setPointed(d);
        }}
        onPointerLeave={() => {
          leave(d);
        }}
        {...choiceCard(d === chosen, 'flex min-w-0 flex-col p-1.5 text-start')}
      >
        <span
          data-a11y-picture
          aria-hidden="true"
          className="relative block aspect-video w-full overflow-hidden rounded-control bg-black"
        >
          {show ? <ShowPicture show={show} {...picture} /> : <PlainPicture digits={d} {...picture} />}
        </span>
        <span className="flex min-h-8 w-full flex-1 items-center gap-0.5 pt-1 pl-0.5 text-sm leading-tight font-medium text-fg">
          <span className="min-w-0 flex-1">{DIGITS_NAMES[d]}</span>
          <ChosenMark chosen={d === chosen} />
        </span>
      </button>
    );
  };
  return (
    <div className="space-y-1.5">
      <h3 id={id} className="text-sm font-semibold text-fg">
        How the numbers move
      </h3>
      <div
        role="radiogroup"
        aria-label="Digits"
        aria-describedby={id}
        className="space-y-2.5"
        onKeyDown={(e) => {
          // Up and down go to the picture above and below; where there is none, along, as in any group of radio buttons.
          const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
          const from = all[TIMER_DIGITS.indexOf(chosen)];
          const way = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : null;
          const next = way === null || !from ? -1 : nextRow(all, from, way);
          const there = TIMER_DIGITS[next];
          if (there === undefined) {
            along(e);
            return;
          }
          e.preventDefault();
          onChoose(there);
          all[next]?.focus();
        }}
      >
        <div className={GRID}>{FOR_ALL.map(choice)}</div>
        <div role="group" aria-labelledby={`${id}-children`} className="space-y-1.5">
          <h4 id={`${id}-children`} className="text-sm text-muted">
            For children
          </h4>
          <div className={GRID}>{FOR_CHILDREN.map(choice)}</div>
        </div>
      </div>
      {chosen === 'dots' && look.place === 'full' && (
        <p className="text-xs text-faint">A countdown’s last 10 seconds stand alone, large.</p>
      )}
      {showOf(look) !== null && (
        <p className="text-xs text-faint">
          An animation shows the time left itself: it has no ring, bar or flash.
        </p>
      )}
    </div>
  );
}

/** The timer as the hall has it now, in this look, and, once at a press, its last ten seconds and what comes at zero. */
function Preview({
  timer,
  look,
  ends,
  onMove,
}: {
  timer: TimerState;
  look: AudienceTimerLook;
  ends: boolean;
  /** Put somewhere by hand. */
  onMove: (spot: TimerSpot) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  // Up from when the dialog opened.
  const [openedAt] = useState(() => engineNow());
  const [from, setFrom] = useState<number | null>(null);
  const [atZero, setAtZero] = useState(false);
  // Drawn as soon as the window is there: within the press, an animation's first picture held that back (alpha.32).
  const [drawn, setDrawn] = useState(false);
  useEffect(
    () =>
      whenFree(() => {
        setDrawn(true);
      }),
    [],
  );
  useEffect(() => {
    if (from === null) return;
    const zero = setTimeout(() => {
      setAtZero(true);
    }, LAST_MS);
    const over = setTimeout(
      () => {
        setFrom(null);
      },
      LAST_MS + SHOW_END_MS + AFTER_MS,
    );
    return () => {
      clearTimeout(zero);
      clearTimeout(over);
      setAtZero(false);
    };
  }, [from]);
  const shown = useMemo(
    () => ({ ...(from === null ? timer : inItsLastSeconds(timer, from)), look }),
    [timer, look, from],
  );
  // One that goes by itself fades out at zero, an animation as its end is over, as the hall has it.
  const goes =
    from === null || !atZero || look.atZero !== 'gone'
      ? null
      : from + LAST_MS + (showOf(look) === null ? 0 : SHOW_END_MS - AUDIENCE_TIMER_FADE_MS);
  return (
    <>
      <div className="relative">
        <div
          ref={frame}
          data-testid="timer-look-preview"
          data-a11y-picture
          data-ending={from === null ? undefined : 'true'}
          aria-hidden="true"
          className="relative aspect-video w-full overflow-hidden rounded-md border border-line-strong bg-[#24324a]"
        >
          {/* Its end begins at once, not with the fade it goes up with. */}
          {drawn && (
            <SmallScreen timer={shown} shownAt={from === null ? openedAt : from - 1000} fadesAt={goes} />
          )}
        </div>
        <TimerHand frame={frame} look={look} onMove={onMove} />
      </div>
      {ends && (
        <Button
          size="sm"
          variant="secondary"
          icon={from === null ? Play : Square}
          data-testid="timer-look-end"
          onClick={() => {
            setFrom(from === null ? engineNow() : null);
          }}
        >
          {from === null ? 'See how it ends' : 'Stop'}
        </Button>
      )}
    </>
  );
}

export function TimerLookDialog({ timer, onClose }: { timer: TimerState; onClose: () => void }) {
  const [look, setLook] = useState<AudienceTimerLook>(lookOf(timer));
  const [problem, setProblem] = useState<string | null>(null);
  const set = (patch: Partial<AudienceTimerLook>) => {
    setLook((l) => ({ ...l, ...patch }));
  };
  const save = async () => {
    const { name, kind, durationMs, targetTime, allowsOverrun } = timer;
    const result = await window.drashti.timers.update(timer.id, {
      name,
      kind,
      durationMs,
      targetTime,
      allowsOverrun,
      look,
    });
    if (result.ok) onClose();
    else setProblem(result.message);
  };
  const put = (at: TimerSpot) => {
    set({ place: 'free', at });
  };
  const ends = countsDown(timer);
  const animated = showOf(look) !== null;
  return (
    <Dialog
      title={`How it looks for the audience: ${timer.name}`}
      size="full"
      onClose={onClose}
      closeLabel="Close the timer’s look"
      testId="timer-look"
      bodyClassName="flex flex-col gap-4 md:flex-row md:gap-0 md:overflow-hidden! md:p-0!"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      {/* Its picture always in sight, what can be set scrolling under it, and the gallery beside them. */}
      <div className="flex min-h-0 shrink-0 flex-col gap-3 md:w-[26rem] md:pt-4 2xl:w-[32rem]">
        <div className="shrink-0 space-y-2 md:px-5">
          <Preview timer={timer} look={look} ends={ends} onMove={put} />
          {/* An animation full screen is dark behind its numbers: no blue is seen. */}
          {!(animated && look.place === 'full') && (
            <p className="text-xs text-faint">Blue stands for what is on the screens.</p>
          )}
          <p id="timer-hand-hint" className="text-xs text-faint">
            {look.place === 'full'
              ? 'To drag it anywhere, choose Where you put it under Where.'
              : 'Drag it anywhere, or pull a corner to make it larger. The arrow keys move it by a pixel, with Shift by ten.'}
          </p>
        </div>
        <div className="min-h-0 flex-1 space-y-3 md:overflow-y-auto md:overscroll-contain md:px-5 md:pb-4">
          <Field label="Label above it" hint="For example, “Sabha starts in”.">
            <TextInput
              aria-label="Label above it"
              value={look.label}
              maxLength={LABEL_MAX}
              placeholder="Activity ends in"
              onChange={(e) => {
                set({ label: e.target.value });
              }}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Where">
              <Select
                aria-label="Where"
                value={look.place}
                onChange={(e) => {
                  const place = e.target.value as AudienceTimerPlace;
                  set({ place, at: place === 'free' ? spotOf(look) : undefined });
                }}
              >
                {AUDIENCE_TIMER_PLACES.map((p) => (
                  <option key={p} value={p}>
                    {PLACE_NAMES[p]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Behind it">
              <Select
                aria-label="Behind it"
                value={look.over}
                onChange={(e) => {
                  set({ over: e.target.value as AudienceTimerOver });
                }}
              >
                {AUDIENCE_TIMER_OVER.map((o) => (
                  <option key={o} value={o}>
                    {OVER_NAMES[o]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Font">
              <Select
                aria-label="Font"
                value={look.font}
                onChange={(e) => {
                  set({ font: e.target.value as LowerThirdFont });
                }}
              >
                {LOWER_THIRD_FONTS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Format">
              <Select
                aria-label="Format"
                value={look.format}
                onChange={(e) => {
                  set({ format: e.target.value as StageTimerFormat });
                }}
              >
                {STAGE_TIMER_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {FORMAT_NAMES[f]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {look.place === 'free' ? (
            <TimerSpotFields spot={spotOf(look)} onMove={put} />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="d-label">Size</span>
              <IconButton
                size="sm"
                variant="secondary"
                icon={Minus}
                label="Smaller"
                disabled={look.size <= AUDIENCE_TIMER_SIZE.min}
                onClick={() => {
                  set({ size: Math.max(AUDIENCE_TIMER_SIZE.min, look.size - 1) });
                }}
              />
              <span aria-live="polite" className="min-w-24 text-center text-xs text-fg">
                {sizeWords(look.size)}
              </span>
              <IconButton
                size="sm"
                variant="secondary"
                icon={Plus}
                label="Bigger"
                disabled={look.size >= AUDIENCE_TIMER_SIZE.max}
                onClick={() => {
                  set({ size: Math.min(AUDIENCE_TIMER_SIZE.max, look.size + 1) });
                }}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Field label="Time colour" layout="inline">
              <ColorInput
                aria-label="Time colour"
                value={look.color}
                onChange={(e) => {
                  set({ color: e.target.value });
                }}
              />
            </Field>
            <Field label="Label colour" layout="inline">
              <ColorInput
                aria-label="Label colour"
                value={look.labelColor}
                onChange={(e) => {
                  set({ labelColor: e.target.value });
                }}
              />
            </Field>
          </div>
          {animated && look.color === DEFAULT_TIMER_LOOK.color && (
            <p className="text-xs text-faint">White leaves the animation its own colours.</p>
          )}
          {!animated && (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Time left">
                <Select
                  aria-label="Time left"
                  value={look.timeLeft}
                  onChange={(e) => {
                    set({ timeLeft: e.target.value as TimeLeftShape });
                  }}
                >
                  {TIME_LEFT_SHAPES.map((t) => (
                    <option key={t} value={t}>
                      {SHAPE_NAMES[t]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Its colour" layout="inline">
                <ColorInput
                  aria-label="Ring or bar colour"
                  value={look.timeLeftColor}
                  disabled={look.timeLeft === 'none'}
                  onChange={(e) => {
                    set({ timeLeftColor: e.target.value });
                  }}
                />
              </Field>
            </div>
          )}
          {!ends && (
            <p className="text-xs text-faint">
              {animated
                ? 'A count up or a clock has no end: the animation goes on calmly.'
                : 'A count up or a clock has no end: no ring or bar, warning, flash or zero.'}
            </p>
          )}
          <Checkbox
            label="A warning colour near the end"
            checked={look.warn !== null}
            onChange={(e) => {
              set({ warn: e.target.checked ? { fromMs: 60_000, color: '#f5a524' } : null });
            }}
          />
          {look.warn && (
            <div className="flex flex-wrap items-center gap-3 pl-6">
              <Field label="From (seconds left)" layout="inline">
                <NumberInput
                  aria-label="Warning from, in seconds left"
                  min={1}
                  max={3600}
                  value={Math.round(look.warn.fromMs / 1000)}
                  onChange={(e) => {
                    const v = Math.round(Number(e.target.value));
                    if (Number.isFinite(v) && v >= 1 && v <= 3600 && look.warn)
                      set({ warn: { ...look.warn, fromMs: v * 1000 } });
                  }}
                />
              </Field>
              <ColorInput
                aria-label="Warning colour"
                value={look.warn.color}
                onChange={(e) => {
                  if (look.warn) set({ warn: { ...look.warn, color: e.target.value } });
                }}
              />
            </div>
          )}
          {animated && look.warn && look.warn.color === DEFAULT_TIMER_LOOK.warn?.color && (
            <p className="pl-6 text-xs text-faint">This amber leaves the animation its own colours.</p>
          )}
          {!animated && (
            <Checkbox
              label="Flash near the end"
              checked={look.flash}
              onChange={(e) => {
                set({ flash: e.target.checked });
              }}
            />
          )}
          <Field label="At zero">
            <Select
              aria-label="At zero"
              value={look.atZero}
              onChange={(e) => {
                set({ atZero: e.target.value as AudienceTimerAtZero });
              }}
            >
              {AUDIENCE_TIMER_AT_ZERO.map((z) => (
                <option key={z} value={z}>
                  {AT_ZERO_NAMES[z]}
                </option>
              ))}
            </Select>
          </Field>
          {look.atZero === 'message' && (
            <Field label="Message at zero">
              <TextInput
                aria-label="Message at zero"
                value={look.zeroText}
                maxLength={ZERO_TEXT_MAX}
                placeholder="Time is up"
                onChange={(e) => {
                  set({ zeroText: e.target.value });
                }}
              />
            </Field>
          )}
          <Checkbox
            label="On the stage screens too"
            checked={look.stage}
            onChange={(e) => {
              set({ stage: e.target.checked });
            }}
          />
          {problem && (
            <p role="alert" className="text-xs text-warning-fg">
              {problem}
            </p>
          )}
        </div>
      </div>
      <div className="min-h-0 min-w-0 flex-1 md:overflow-y-auto md:overscroll-contain md:border-l md:border-line md:px-5 md:py-4">
        <DigitsChoice
          look={look}
          onChoose={(digits) => {
            setLook((l) => withDigits(l, digits));
          }}
        />
      </div>
    </Dialog>
  );
}
