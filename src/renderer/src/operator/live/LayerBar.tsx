import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useWhatIsThis } from '../../help/WhatIsThis';
import { isLayerEmpty } from '../../../../shared/engine/state';
import type { OperatorAction } from '../../../../shared/controls/keymap';
import { shortcutText, SIMPLE_KEYMAP } from '../../../../shared/controls/keymap';
import { practiceKey, useShowState } from '../../practice/practice-store';
import { openStudio } from '../../lower-thirds/lower-thirds-store';
import { useKeymapNow } from '../keys/single-keys-store';
import { dispatch } from '../actions';
import type { OfferClock } from '../keys/put-back-offer';
import { offerClock, offerShown, windowTimers } from '../keys/put-back-offer';
import type { ClearedLayer, ClearLook } from './layer-clears';
import { ariaKeys, clearLook, LAYER_CLEARS, putBackKeys } from './layer-clears';
import { cx } from '../../ui/drawing/cx';
import type { Icon } from '../../ui/drawing/icons';
import {
  ArrowUpRight,
  BlackOut,
  Captions,
  Eraser,
  Image,
  MessageSquare,
  Music,
  RotateCcw,
  Type,
  Wallpaper,
} from '../../ui/drawing/icons';
import { HelpSwitch } from '../../help/HelpSwitch';
import { Kbd } from '../../ui/drawing/Kbd';
import { useTimerEnds } from '../../render/timer/use-timer-ends';
import { Tooltip } from '../../ui/panels/Tooltip';
import { clearIdentityProps } from '../../ui/drawing/identity-colours';
import '../../ui/drawing/identity-colours.css';
import '../layout/arrangement-bottom.css';

/*
 * UI29's arranged Pro bar uses the same actions and state rooms. Its host supplies
 * --arrangement-first-column and the separate 36 px Wallpaper row before opting in.
 * Legacy and Simple Mode retain their existing bar, including the in-strip Wallpaper.
 */

/*
 * Along the bottom (Session 55, Part 13: smaller, one row): Clear all F1, a clear for each layer in the order of
 * their keys (Slide F2, Background F3, Audio F5, Messages F6: layer-clears.ts; F4 and F8 went with Props and Masks,
 * F7 with the ticker), then the Wallpaper F12 (in the Logo's place: the chosen wallpaper up instead of the
 * picture, black with none chosen: Part 6's wallpapers, under the playlists) and Black-out B. Each button is one line, its words with its key
 * beside them, 32 px tall, so the bar fits one row from 1008 px wide (Windows' smallest; CI's window is 1024 × 645) in
 * every state, both covers on and Put it back offered, and Part 8's quick bar has room above it. Clear all and the
 * covers gain icons from 1280 px; lit layer clears keep words and keys without decorative icons (alpha.25, approved
 * B), saving 21 px per held layer room there. What is up shows at a glance: a clear is lit while its layer has something
 * on the screens (LIVE's red edge and a dot, and "on screen" read out) and dimmed, not pressable, while it has nothing;
 * the Wallpaper and Black-out turn LIVE's red while on, saying so in words ("Black-out is on", read out once, no
 * aria-pressed besides), and are dimmed while off, pressable all the same. Right after Clear all, Put it back takes
 * Clear all's place (nothing is left to clear then), for 10 s (alpha.27, the owner's item 7: it lingered; its time
 * held while the pointer or keyboard is on it, usePutBackOffer), and Clear all comes back, nothing undone. Every one changes in the same frame as the screens, with no colour
 * fade (Session 25).
 *
 * Simple Mode's (Session 55, Part 18: Pro Mode's window with only what a one-projector sabha needs) is the same bar
 * with Clear all (and Put it back after it), Slide, Background and Audio beside it (Session 56, the owner: "The Slide,
 * Background and Audio buttons at the bottom, beside Clear all"), the Wallpaper and Black-out; its dimmed Clear all and
 * clears stay stops of the Tab key's (Part 13's answer: a volunteer's Tab order never changes).
 *
 * What is up, at a glance (alpha.24, the owner's calmer window): a layer's clear with nothing up is dimmed, its key in
 * its tooltip (the mouse resting on it, or Simple Mode's keyboard on it), the same name read out and the same test id;
 * lit, it is as before. Dimmed, it shows its icon and its word, whole, at every width (alpha.27, the owner on 9 Dec:
 * "give full name rather than just symbols. T for slide then full Slide, and for all"; alpha.24 to rc5 had shown its
 * icon alone in a 32 px square). Each keeps the wider of the room its lit look takes and its dimmed one's (unseen
 * copies of each hold it); the lit is the wider, so the bar is as wide as before. The button fills that room in either
 * state, its own edge painted. A clear turns lit or dimmed at once, in the same frame as the screens, and neither its
 * button box nor its room moves (a show control's state).
 *
 * No button along the bar moves (alpha.24, clearroom), by so much as a pixel, whatever goes up or comes off: each
 * clear keeps its room; Clear all and Put it back share one, held by unseen copies of Clear all as it can be pressed
 * (its words bolder) and of Put it back, the one shown filling it; the Wallpaper and Black-out each keep the room
 * their words take while on ("Wallpaper is on", "Black-out is on"), their words in the middle of it while off. So the
 * bar is one row from 1008 px in every state as before, and its width never changes with what is up.
 *
 * Lower Thirds after the clears (alpha.27, the owner's review of 8 Dec, item 12: Lower Thirds in the bottom strip with
 * Text, Background, Audio and Messages), Pro Mode's only: Simple Mode has it not. It opens their studio, its one window
 * (Session 55, Part 16), where they are made, shown and hidden, and is marked as an opener (alpha.28, P7 of the ui29
 * audit, R9: it had looked exactly like the clears beside it, though they take something off the screens and it opens
 * a window): a divider before it, plain (no edge, no fill, the muted words, as the top bar's ghost buttons) and ↗ after
 * its words, as the top bar marks a window of its own. Picture in Picture sat beside it in alpha.27 (opening its panel,
 * or taking the box off while one was up); since alpha.28 it lives in the top bar alone, opening its own window (the
 * owner on 10 Dec: "a button in the top bar only"; P6, P8), so the bar keeps only what clears the screens, and Lower
 * Thirds. It shows its words at every width (alpha.27, the owner on 9 Dec: "give full name rather than just
 * symbols"): below 1280 px on two lines in small type, with no icon ("Lower / Thirds"; one line in a row would not fit
 * from 1008 px), and its icon and words in one line from 1280 px, as the bar's other buttons take their icons (its icon
 * alone below 1440 px before; ui2-bar-spacing.spec.ts). At 1024 px and narrower (alpha.28, the owner on 10 Dec:
 * one line there, not two) it shows a short name on one line instead, a word of its name ("Thirds": its name still
 * starts its tooltip and is its name for screen readers, and the word seen is in it, WCAG 2.5.3). From 1025 to 1279
 * px, the two lines as before. Its ↗ at every width. In the practice show it opens no studio and says why
 * (lower-thirds-store openStudio): the studio's Show and Hide work the hall's screens.
 *
 * The bar keeps 6 px at its start and 12 px at its end (alpha.28 P7: Black-out had sat flush against the window's
 * corner, R10 of the audit; 6 px at each end from alpha.27, when the openers' words needed the room at 1008 px).
 */

/**
 * The openers' words: two lines in small type below 1280 px (each line its own, OpenerLook), one line from 1280 px; at
 * 1024 px and narrower a short name, one line in the same small type (SHORT_SHOWS).
 */
const OPENER_WORDS = 'text-center max-[1280px]:text-xs max-[1280px]:leading-3.5';
/**
 * An opener's one shape: the bar's 32 px tall, its words on two lines below 1280 px, 4 px inside its edge there (the
 * bar with Help on, its ? too, fits from 1008 px), its icon and words from 1280.
 */
const OPENER =
  'relative inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border px-2.5 text-sm font-medium whitespace-nowrap max-[1280px]:px-1';

/** Simple Mode's clears beside its Clear all (Session 56), in the order of their keys (F2, F3, F5). */
const SIMPLE_CLEARS: readonly ClearedLayer[] = ['slide', 'background', 'audio'];

const icons: Record<ClearedLayer, Icon> = {
  slide: Type,
  background: Image,
  audio: Music,
  messages: MessageSquare,
};

/** A button's words with its key beside them, in one line; no key (turned off) shows the words alone. */
function WordsAndKey({ words, keyText }: { words: string; keyText: string }) {
  return (
    <>
      <span data-console-label30="" data-console-motion-paint30="">
        {words}
      </span>
      {keyText !== '' && <Kbd>{keyText}</Kbd>}
    </>
  );
}

/** The bar's buttons' one shape: 32 px tall, with a little more room from 1280 px wide. */
const BAR_BUTTON =
  'relative inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md border px-2 text-sm font-medium whitespace-nowrap min-[1280px]:gap-1.5 min-[1280px]:px-2.5';
/*
 * No look here changes while the pointer rests on a button (alpha.24, the a25 list's item 28): a show control's look
 * says what is up, so it answers the pointer with nothing (a lit Black-out or Wallpaper had brightened, a lit clear,
 * Clear all and Put it back had taken another fill or edge). The clears' tooltips still answer it.
 */
/**
 * A dimmed button's words: the bar's own faint words, taken where the bar says them (BAR_FAINT, on its section), never
 * the button's own --color-faint, which a control pointed at, pressed or focused takes up to its zone's words
 * (styles/app.css, "A control or row in a state"). So the Wallpaper and Black-out off, and a clear or Clear all with
 * nothing up, keep their words pointed at (bar-looks.spec.ts, a25 item 28: Simple Mode's went from the faint words to
 * the zone's). Pro Mode's arranged bar says its dimmed words itself (arrangement-bottom.css).
 */
const DIMMED_WORDS = 'text-(--bar-faint)';
/** The bar's faint words, said once on its section for its dimmed buttons (DIMMED_WORDS). */
const BAR_FAINT = '[--bar-faint:var(--color-faint)]';
/** Nothing of it up: dimmed (Session 55), its edge the appearance's own (Session 44: Black and White's divider). */
const DIMMED = `border-layer-edge bg-transparent ${DIMMED_WORDS}`;
/**
 * The Wallpaper or Black-out off (alpha.24, the a25 list's item 33): dimmed too, but pressable, with no fill, so its
 * edge is all that marks it out from the bar: the controls' edge (field: 3:1 against every surface rules.ts measures;
 * in Depth 5.4:1 dark, 3.1:1 light on the ground), not the divider (1.17-1.49:1). A dimmed clear or Clear all, which
 * cannot be pressed, keeps the divider's.
 */
const COVER_OFF = `border-field bg-transparent ${DIMMED_WORDS}`;
/** Its layer up: lit, as LIVE's edge. */
const LIT = 'border-live-edge bg-layer text-fg';
/** A cover on (the Wallpaper, Black-out): LIVE's red fill and its contrasting edge against the bar. */
const ON = 'border-live-edge bg-live text-white';

/**
 * An unseen copy of a look a bar button can take (aria-hidden, invisible), in its room's one grid cell with the button:
 * the room is as wide as the widest of them, the button shown fills it (ROOM_FILL), so its box never changes.
 */
function Unseen({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span aria-hidden="true" className={cx(BAR_BUTTON, 'invisible col-start-1 row-start-1', className)}>
      {children}
    </span>
  );
}

/** A room held for a bar button's looks (Unseen), and the button in it, filling it. */
const ROOM = 'inline-grid shrink-0';
const ROOM_FILL = 'col-start-1 row-start-1 justify-self-stretch';

function BarIcon({ shape }: { shape: Icon }) {
  const IconShape = shape;
  return (
    <IconShape
      data-console-motion-paint30=""
      size={15}
      aria-hidden="true"
      className="hidden shrink-0 min-[1280px]:block"
    />
  );
}

function ClearIcon({ layer, className }: { layer: ClearedLayer; className?: string | undefined }) {
  const IconShape = icons[layer];
  return (
    <IconShape
      data-console-motion-paint30=""
      size={15}
      aria-hidden="true"
      className={cx('shrink-0', className)}
    />
  );
}

/** A dimmed clear's insides (alpha.27, the owner's "full name rather than just symbols"): its icon and its word. */
function DimmedClearLook({ layer, label }: { layer: ClearedLayer; label: string }) {
  return (
    <>
      <ClearIcon layer={layer} />
      <span data-console-label30="" data-console-motion-paint30="">
        {label}
      </span>
    </>
  );
}

/**
 * A layer's clear in its room: lit, its words and key; dimmed, its icon and its word (alpha.27; its key in its
 * tooltip). Lit, its words stand in the middle at rest (alpha.27, the lead's (b) on ui-live11's audit: help/help.css
 * takes the hidden key out of the flow and evens the padding); with Help on or Alt held the key is back in the flow
 * and the words make room for it inside the button, whose box stays the room's. The button fills the held room in both states. Omitting decorative lit icons saves 21 px per room from
 * 1280 px (approved B), while the unseen words/key copy holds its width and every actual button box stays fixed.
 * In Simple Mode it keeps its icon as it lights (alpha.31: Slide alone of the three lost it), in the room its hidden key
 * leaves; with Help on or Alt held the key has that room, and the icon goes.
 */
function LayerClear({
  layer,
  label,
  look,
  keyText,
  keys,
  simple,
  onClear,
}: {
  layer: ClearedLayer;
  label: string;
  look: ClearLook;
  keyText: string;
  /** Its keys for a screen reader (aria-keyshortcuts). */
  keys: string | undefined;
  simple: boolean;
  onClear: () => void;
}) {
  const on = look === 'lit';
  return (
    <Tooltip content={`Clear ${label.toLowerCase()}`} kbd={keyText} describes={false}>
      <span className="inline-grid shrink-0 place-items-center" data-clear-room={layer}>
        {/* The room its lit look takes, kept while it is dimmed (first: approved B's measure reads it). */}
        <span aria-hidden="true" className={cx(BAR_BUTTON, 'invisible col-start-1 row-start-1 pr-3.5')}>
          <WordsAndKey words={label} keyText={keyText} />
        </span>
        {/* And its dimmed look's, should that ever be the wider (larger text). */}
        <span aria-hidden="true" className={cx(BAR_BUTTON, 'invisible col-start-1 row-start-1')}>
          <DimmedClearLook layer={layer} label={label} />
        </span>
        <button
          data-console-button30=""
          type="button"
          // Simple Mode's stay Tab stops, dimmed, as its Clear all (Part 13's answer); Pro Mode's are not
          // pressable while their layer has nothing up.
          disabled={!simple && !on}
          aria-disabled={simple && !on ? true : undefined}
          data-testid={simple ? `simple-clear-${layer}` : undefined}
          {...clearIdentityProps(layer)}
          data-lit={on ? 'true' : undefined}
          data-dimmed={on ? undefined : 'true'}
          data-show-control
          onClick={() => {
            if (on) onClear();
          }}
          aria-label={`Clear ${label.toLowerCase()}${on ? ' (on screen)' : ''}`}
          aria-keyshortcuts={keys}
          // Lit: wide enough that the dot keeps clear of its key. Dimmed: as a dimmed Clear all, its own edge
          // the whole room's (forced colours draw it there too).
          className={cx(BAR_BUTTON, ROOM_FILL, on ? cx('pr-3.5', LIT) : cx(DIMMED, 'cursor-not-allowed'))}
        >
          <span aria-hidden="true" data-clear-identity-dot="" />
          {on ? (
            <>
              {simple && (
                <ClearIcon
                  layer={layer}
                  // A pixel less each side than its box: with the key's even padding it stays inside the room.
                  className={cx('-mx-px', keyText !== '' && '[:root:not([data-keys-hidden])_&]:hidden')}
                />
              )}
              <WordsAndKey words={label} keyText={keyText} />
              {/* In the corner beside its key. */}
              <span
                aria-hidden="true"
                className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-live-edge"
              />
            </>
          ) : (
            <DimmedClearLook layer={layer} label={label} />
          )}
        </button>
      </span>
    </Tooltip>
  );
}

/**
 * Clear all's insides: its icon (from 1280 px), its words and its key. At rest its words stand in the middle of the
 * button, and with Help on or Alt held they make room for the key, as a lit clear's (alpha.27, the owner's "i still see
 * a lot of UI mis-center in the app", 9 Dec; ui-live11's audit: its see-through key kept its room after the words,
 * which sat 13 to 14 px left of the middle). help/help.css takes the hidden key out of the flow; the room is the look
 * with its key (ui-live11's pass 2: a room holding the key on both sides of the words took the 10 px the bar's ? needs
 * at 1008 px with Help on, and Wallpaper and Black-out went past the window's edge).
 */
function ClearAllLook({ keyText }: { keyText: string }) {
  return (
    <>
      <BarIcon shape={Eraser} />
      <WordsAndKey words="Clear all" keyText={keyText} />
    </>
  );
}

/** Put it back's insides: its icon and its words, no key. */
function PutBackLook() {
  return (
    <>
      <RotateCcw data-console-motion-paint30="" size={15} aria-hidden="true" className="shrink-0" />
      <span data-console-label30="" data-console-motion-paint30="">
        Put it back
      </span>
    </>
  );
}

/**
 * The Wallpaper or Black-out: on in LIVE's red, saying so in words; off, dimmed and pressable. Its room is its on
 * look's (an unseen copy of its on words and key), off as on, so turning it on or off moves nothing beside it
 * (clearroom).
 *
 * Off, its icon and word in the middle (alpha.27, the owner's "i still see a lot of UI mis-center in the app", 9 Dec;
 * ui-live11's audit: its see-through key kept its room after the word, which sat 12 to 17 px left of the middle). The
 * key stands at the end of the room instead (OFF_KEY), where the on look's ends: the room is the on look's, so beside
 * the shorter off word there is more than the key and a gap on each side (" is on" is wider than any key it has), the
 * key never meets the word, and the room's least width can only be less, so no box changes.
 */
function CoverButton({
  on,
  words,
  onWords,
  keyText,
  keys,
  icon,
  testId,
  onClick,
}: {
  on: boolean;
  words: string;
  onWords: string;
  keyText: string;
  /** Its keys for a screen reader that its name does not say (aria-keyshortcuts). */
  keys: string | undefined;
  icon: Icon;
  testId: string;
  onClick: () => void;
}) {
  return (
    <span className={ROOM} data-bar-room={testId}>
      <Unseen>
        <BarIcon shape={icon} />
        <WordsAndKey words={onWords} keyText={keyText} />
        {/* With no key to show (the single-letter keys off) the room is still a key's: an empty one is as wide as a
            letter's, by its least width. Black-out stays where it was, and no letter is left in the bar. */}
        {keyText === '' && <Kbd>{''}</Kbd>}
      </Unseen>
      <button
        data-console-button30=""
        type="button"
        data-show-control
        data-testid={testId}
        aria-keyshortcuts={keys}
        data-lit={on ? 'true' : undefined}
        data-dimmed={on ? undefined : 'true'}
        onClick={onClick}
        className={cx(BAR_BUTTON, ROOM_FILL, on ? ON : COVER_OFF)}
      >
        <BarIcon shape={icon} />
        {on ? (
          <WordsAndKey words={onWords} keyText={keyText} />
        ) : (
          <>
            <span data-console-label30="" data-console-motion-paint30="">
              {words}
            </span>
            {keyText !== '' && <Kbd className={OFF_KEY}>{keyText}</Kbd>}
          </>
        )}
      </button>
    </span>
  );
}

/**
 * A cover's key while it is off: out of the flow, at the end of the room inside the bar button's
 * padding (px-2, px-2.5 from 1280 px), centred up and down, where a key in the flow ends (a cover's on look's), so a
 * cover's key does not move as it goes on or off. No transform (nothing promoted: help.css).
 */
export const OFF_KEY = 'absolute inset-y-0 right-2 my-auto h-fit min-[1280px]:right-2.5';

/**
 * The 1024 layout's short name (alpha.28): shown at 1024 px and narrower (below 1025: Tailwind's max-[…] is "narrower
 * than", and the 1024 window itself is the one meant), the lines hidden there. Above 1024 the name is as before.
 */
const SHORT_SHOWS = 'hidden max-[1025px]:inline';
const SHORT_HIDES = 'max-[1025px]:hidden';

/**
 * An opener's insides: its words, each of `lines` a line of its own below 1280 px (read and copied as one line, a
 * space between them); its icon before them from 1280 px, the words in one line. With a `short` name, that alone at
 * 1024 px and narrower, one line (alpha.28).
 */
function OpenerLook({ icon, lines, short }: { icon: Icon; lines: readonly string[]; short?: string }) {
  const IconShape = icon;
  return (
    <>
      <IconShape
        data-console-motion-paint30=""
        size={15}
        aria-hidden="true"
        className="shrink-0 max-[1280px]:hidden"
      />
      <span data-console-label30="" data-console-motion-paint30="" className={OPENER_WORDS}>
        {lines.map((line, i) => (
          <span
            key={line}
            className={short === undefined ? 'max-[1280px]:block' : cx('max-[1280px]:block', SHORT_HIDES)}
          >
            {i === 0 ? line : ` ${line}`}
          </span>
        ))}
        {short !== undefined && <span className={SHORT_SHOWS}>{short}</span>}
      </span>
    </>
  );
}

/** Lower Thirds' words: the lines they take below 1280 px. */
const LOWER_THIRDS_LINES = ['Lower', 'Thirds'] as const;
/**
 * Its short name at 1024 px and narrower (alpha.28, the owner on 10 Dec): a word of its name, so the word seen is in
 * the name a screen reader or voice control has (WCAG 2.5.3).
 */
export const LOWER_THIRDS_SHORT = 'Thirds';
/**
 * An opener's look (alpha.28 P7): plain, no edge and no fill, its words muted, as the top bar's ghost buttons, so it is
 * not taken for a clear (lit or dimmed, edged) or a cover (edged); nothing changes while the pointer rests on it, as on
 * the bar's other buttons. Its ↗ (OPENS_WINDOW) says it opens a window.
 */
const OPENER_PLAIN = 'border-transparent bg-transparent text-muted';

/**
 * Lower Thirds (alpha.27, item 12): their studio, the one window they are made, shown and hidden in. Marked as an
 * opener (alpha.28 P7): plain, with ↗ after its words at every width (the top bar's mark for a window of its own).
 */
function LowerThirdsOpener({ arranged = false }: { arranged?: boolean }) {
  return (
    <Tooltip content="Lower Thirds: make, show and hide them in their studio" describes={false}>
      <button
        data-console-button30=""
        type="button"
        data-testid="bar-lower-thirds"
        data-opener=""
        {...(arranged ? clearIdentityProps('lower-thirds') : {})}
        aria-label="Lower Thirds"
        onClick={() => void openStudio(null)}
        className={cx(OPENER, OPENER_PLAIN)}
      >
        {arranged ? (
          <>
            <span aria-hidden="true" data-clear-identity-dot="" />
            <span data-console-label30="" data-console-motion-paint30="">
              Lower Thirds
            </span>
          </>
        ) : (
          <OpenerLook icon={Captions} lines={LOWER_THIRDS_LINES} short={LOWER_THIRDS_SHORT} />
        )}
        <ArrowUpRight
          data-console-motion-paint30=""
          size={14}
          aria-hidden="true"
          data-opens-window=""
          className="shrink-0"
        />
      </button>
    </Tooltip>
  );
}

/**
 * Put it back's offer, 10 s from Clear all (alpha.27, the owner's review of 8 Dec, item 7; put-back-offer.ts), then
 * dropped, in the show or the practice show, whichever the bar shows: Clear all is back and nothing is put back or
 * taken down. Its time stands still while the pointer or the keyboard is on Put it back.
 */
function usePutBackOffer(offered: boolean): OfferClock {
  const [clock] = useState(() =>
    offerClock(() => {
      if (!practiceKey('dropPutBack')) void dispatch({ type: 'dropPutBack' });
    }, windowTimers),
  );
  useEffect(() => {
    if (!offered) return;
    offerShown(clock, true);
    clock.start();
    return () => {
      clock.stop();
      offerShown(clock, false);
    };
  }, [offered, clock]);
  return clock;
}

export function LayerBar({
  platform,
  run,
  simple = false,
  arranged = false,
}: {
  platform: string;
  run: (action: OperatorAction) => void;
  /** Simple Mode's: Clear all, Slide, Background and Audio, the Wallpaper and Black-out, with its own test ids. */
  simple?: boolean;
  /** Pro grid only: the host supplies the first-column width and the external Wallpaper row. */
  arranged?: boolean;
}) {
  const inArrangement = arranged && !simple;
  // The show, or the practice show while it is on (Session 26g).
  const state = useShowState();
  // The keys on its buttons, as they act now: none for Black-out while B, . and ? are off; the Wallpaper keeps F12.
  const keymap = useKeymapNow(simple ? SIMPLE_KEYMAP : undefined);
  const key = (action: OperatorAction) => shortcutText(action, platform, keymap);
  // The same keys for a screen reader, every one the action answers to now (a layer's clear: its name says none).
  const keys = (action: OperatorAction) => ariaKeys(action, platform, keymap);
  // A button whose name says its first key (Clear all, the Wallpaper, Black-out: its key chip, read out all the while,
  // ui/drawing/Kbd.tsx) tells a screen reader only its other keys besides (Black-out's "."), so no key is said twice (alpha.24,
  // the a25 list's item 36); with none shown, all of them.
  const otherKeys = (action: OperatorAction) => {
    const all = keys(action)?.split(' ') ?? [];
    const others = key(action) === '' ? all : all.slice(1);
    return others.length > 0 ? others.join(' ') : undefined;
  };
  const layers = state?.layers;
  const blackout = state?.blackout ?? false;
  const wallpaper = state?.wallpaper ?? false;
  const canPutBack = state?.canPutBack ?? false;
  const offer = usePutBackOffer(canPutBack);
  const ends = useTimerEnds(state);
  // A lower third up counts too (Session 44), and the picture-in-picture box (Session 50), and a timer for the
  // audience (Session 55), its animation's end too: Clear all takes them off with the rest.
  const anything = layers
    ? LAYER_CLEARS.some((c) => !isLayerEmpty(layers, c.layer)) ||
      layers.lowerThird !== null ||
      layers.pip !== null ||
      (layers.timer ?? null) !== null ||
      ends
    : false;
  // What is this? Its ? stays in the bar; the card is portalled over the window without moving the controls.
  const help = useWhatIsThis('controls', { keepRoom: true });
  const clearAll: ReactNode = canPutBack ? (
    // Put it back takes Clear all's place while it is offered: right after Clear all, with nothing left to clear.
    <button
      data-console-button30=""
      type="button"
      data-show-control
      data-testid={simple ? 'simple-put-back' : 'put-back'}
      data-variant="warning"
      // Simple Mode's Undo puts back what Clear all took down: its key, for a screen reader.
      aria-keyshortcuts={putBackKeys(simple, platform, keymap)}
      onClick={(e) => {
        // Clear all double-clicked: the second press lands here, and never brings back what the first took off.
        if (e.detail > 1) return;
        if (!practiceKey('putBack')) void dispatch({ type: 'putBack' });
      }}
      // Its 10 s stand still while the pointer rests on it or the keyboard is on it (only the keyboard's ring: a click
      // focuses it too), as the Undo line's do.
      onPointerEnter={() => {
        offer.hold('pointer', true);
      }}
      onPointerLeave={() => {
        offer.hold('pointer', false);
      }}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible')) offer.hold('keyboard', true);
      }}
      onBlur={() => {
        offer.hold('keyboard', false);
      }}
      className={cx(BAR_BUTTON, ROOM_FILL, 'border-warning bg-warning-bg text-warning-fg')}
    >
      <PutBackLook />
    </button>
  ) : (
    // A strong secondary (Session 26g): in a show the one primary is Next, under LIVE. Dimmed with nothing up.
    <button
      data-console-button30=""
      type="button"
      data-show-control
      data-variant="strong"
      data-testid={simple ? 'simple-clear-all' : undefined}
      {...clearIdentityProps('all')}
      aria-keyshortcuts={otherKeys('clearAll')}
      // Simple Mode's stays a Tab stop, dimmed (Part 13's answer); Pro Mode's is not pressable.
      disabled={!simple && !anything}
      aria-disabled={simple && !anything ? true : undefined}
      data-dimmed={anything ? undefined : 'true'}
      onClick={() => {
        if (anything) run('clearAll');
      }}
      className={cx(
        BAR_BUTTON,
        ROOM_FILL,
        anything ? 'border-primary-edge bg-panel-2 font-semibold text-fg' : cx(DIMMED, 'cursor-not-allowed'),
      )}
    >
      <ClearAllLook keyText={key('clearAll')} />
    </button>
  );
  return (
    <>
      {/* It scrolls sideways only in a window narrower than Drashti allows (larger text): a last guard. */}
      <section
        aria-label="Show controls"
        className={cx(
          'flex shrink-0 items-center gap-1 overflow-x-auto border-t border-line bg-panel py-1 pr-3 pl-1.5 min-[1280px]:gap-1.5',
          BAR_FAINT,
        )}
        data-testid={simple ? 'simple-buttons' : 'layer-bar'}
        data-zone="bar"
        data-arrangement-bottom={inArrangement ? 'true' : undefined}
      >
        {/* Clear all and Put it back share one room: the wider of Clear all as it can be pressed (bolder) and
            Put it back, so neither moves what follows it (clearroom). */}
        <span className={ROOM} data-bar-room="clear-all">
          <Unseen className="font-semibold">
            <ClearAllLook keyText={key('clearAll')} />
          </Unseen>
          <Unseen>
            <PutBackLook />
          </Unseen>
          {clearAll}
        </span>
        <div
          role="group"
          aria-label="Clear one layer"
          className="flex items-center gap-1 min-[1280px]:gap-1.5"
        >
          {/* What these buttons do, said once in front of them: without it "Audio" read as a tool to open. The practice
              show's bar has the Wallpaper in it and larger words: no room for this below 1400 px, where it had pushed
              Black-out past the window's edge (small-window.spec.ts). */}
          <span
            aria-hidden="true"
            className={cx(
              'mr-1 ml-2 text-2xs font-bold tracking-wider whitespace-nowrap text-muted uppercase',
              !simple && !inArrangement && 'max-[1400px]:hidden',
            )}
          >
            Clear only
          </span>
          {LAYER_CLEARS.filter((c) => !simple || SIMPLE_CLEARS.includes(c.layer)).map((c) => (
            <LayerClear
              key={c.layer}
              layer={c.layer}
              label={c.label}
              look={clearLook(layers, c.layer)}
              keyText={key(c.action)}
              keys={keys(c.action)}
              simple={simple}
              onClear={() => {
                run(c.action);
              }}
            />
          ))}
        </div>
        {/* Lower Thirds after the clears and a divider (alpha.27, item 12; marked as an opener, alpha.28 P7): Pro
            Mode's. Picture in Picture is the top bar's alone (alpha.28 P6, P8). */}
        {!simple && (
          <>
            <span aria-hidden="true" data-bar-divider="" className="mx-1 h-5.5 w-px shrink-0 bg-line" />
            <LowerThirdsOpener arranged={inArrangement} />
          </>
        )}
        {/* BUILD-SPEC 0a / PARITY-PHOTOS: ?, Help, then Black-out in the end cell. Legacy and Simple retain
            Wallpaper before Help. The existing keepRoom API holds Pro's ? space while Help is off, so these
            steady controls keep their boxes as it comes and goes (status-bar-still.spec.ts). */}
        <span
          className={cx('ml-auto flex items-center gap-1', simple && 'min-[1281px]:gap-2')}
          data-bar-end=""
        >
          {!inArrangement && (
            <CoverButton
              on={wallpaper}
              words="Wallpaper"
              onWords="Wallpaper is on"
              keyText={key('toggleWallpaper')}
              keys={otherKeys('toggleWallpaper')}
              icon={Wallpaper}
              testId={simple ? 'simple-wallpaper' : 'wallpaper-button'}
              onClick={() => {
                run('toggleWallpaper');
              }}
            />
          )}
          {/* 8 px before Black-out, which empties every screen (4 until alpha.31), where the bar has room to spare; in
              Simple Mode as much after the Wallpaper, so that the three stand evenly (beside it Help stood 4 px off). */}
          <span
            className={cx('flex items-center gap-1', !simple && inArrangement && 'min-[1100px]:mr-1')}
            data-bar-help=""
          >
            {help.button}
            <HelpSwitch platform={platform} className={simple ? 'h-8 min-[1281px]:px-1' : 'h-8'} />
          </span>
          <CoverButton
            on={blackout}
            words="Black-out"
            onWords="Black-out is on"
            keyText={key('toggleBlackout')}
            keys={otherKeys('toggleBlackout')}
            icon={BlackOut}
            testId={simple ? 'simple-blackout' : 'blackout-button'}
            onClick={() => {
              run('toggleBlackout');
            }}
          />
        </span>
      </section>
    </>
  );
}
