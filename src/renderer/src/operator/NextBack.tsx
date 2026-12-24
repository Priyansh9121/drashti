import { consoleAnswerMotion30, consoleKeyboardEpoch30 } from '../ui/use-console-motion30';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { NextCaptionName30 } from './NextCaptionName30';
import { ArrangementTransport } from './ArrangementTransport';
import type { OperatorAction } from '../../../shared/keymap';
import { keyText, shortcutText } from '../../../shared/keymap';
import { useLibrary } from '../library/library-store';
import { usePractice, useShowState } from '../practice/practice-store';
import { useWhatIsThis } from '../help/WhatIsThis';
import { Button } from '../ui/Button';
import { pulseButton30 } from '../ui/ConsoleButtonPaint30';
import { cx } from '../ui/cx';
import { NEXT_FLAME_INSIDE, NEXT_FLAME_UNDER, UP_NEXT_DOT } from '../ui/signature';
import { ChevronLeft, ChevronRight, Undo2 } from '../ui/icons';
import { nextStarts } from './actions';
import { useMode } from './mode-store';
import { NextPicture, useNextCaptionParts30 } from './NextPreview';
import { useNextPuts31 } from './next-puts31';

/*
 * Next and Back under LIVE (Session 26g): in a show, Next is the one primary on the screen, the
 * next thing to do, with its key; Back beside it. Each does exactly what its key does, at once
 * (show controls never fade). The owner took the big picture of what comes next away on 14 Oct 2026; since Session 55
 * (Part 4, his idea O) a small one sits beside Next, so a glance says what Next puts up. Under them, Oops (his idea B):
 * what was on the screens before the last change comes back, one step a press. In the practice show they work the
 * practice.
 *
 * In line with LIVE's picture (alpha.27, the owner's review of 8 Dec, item 2: "not properly centered/aligned"): the row
 * is Back, the next picture, Next, in even tracks either side of the picture (1fr, auto, 1fr), so Back starts at the
 * picture's left edge, Next ends at its right, and the pair's middle is the picture's middle, where the next picture
 * sits, against Next. Until then the next picture came after Next, which put the pair 32 px left of the middle (its
 * 56 px and a gap, halved). The buttons keep their widths, so their keys, words and padding are as they were. Oops
 * starts at the picture's left edge on the line under them.
 *
 * alpha.28 UI P5 (Direction A, the owner's "Design A (Recommended)", 10 Dec, and "B, picture below", 11 Dec): Back and
 * Next alone, Next 1.8 times as wide (the next thing to do, with its Space key); under them the next picture and its
 * words ("Nothing next · Choose a row" when nothing follows): in Pro Mode the Up next line, with the ? at its end, in the
 * line Oops had; in Simple Mode its words line. Oops beside the LIVE word (Oops, given to
 * operator/LivePreview.tsx). Neither line is taller than before (nextback-centre.test.ts, a28-ui-live-nextback.spec.ts).
 */

/*
 * Back's and Next's keys until alpha.28 (alpha.22, the owner's report on alpha.21, 24 Nov 2026: "UI Front end issue."):
 * only where both had room beside their words, from a 20.5rem row, each 128 px there with the next picture's 56 px and
 * two 8 px gaps; hidden with a width query's `hidden` (a plain `hidden` loses to the key's own inline-flex).
 *
 * Their words in the middle (alpha.27, the owner's review of 8 Dec, item 2: "Back/Next UI is not properly centered"):
 * the key keeps its room after the words while it is see-through (Help off, Alt not held), and the button centred its
 * words, chevron and key together, so the words sat about 16 px left of its middle. Where the key shows, its room (a
 * fixed width, whatever the system's arrow) and the gap before it come back as start padding, so the words and chevron
 * are centred and showing the key moves nothing (nextback-centre.test.ts).
 */

/**
 * Oops's words in its middle the same way (alpha.27, the owner's "i still see a lot of UI mis-center in the app", 9
 * Dec): its see-through F9 kept its room after the words, so "Oops" sat 15 px left of the button's middle. The key has a
 * fixed 20 px room (OOPS_KEY) with the button's 4 px gap before it and 4 px after; the same 28 px is the room before
 * the icon, so the icon and word are centred and the key showing moves nothing. 10 px wider than before (106 px); the
 * zoom's percent leaves the line 10 px sooner to match (operator/LiveZoom.tsx).
 */
export const OOPS_KEY = 'w-5';
export const OOPS_CENTRED = 'pl-7 pr-1';

/**
 * Back and Next since alpha.28 (UI P5, Direction A; the owner's "B, picture below", 11 Dec): Next 1.8 times as wide as
 * Back, the row less its 8 px gap shared 1 : 1.8 (Back a 2.8th), the next picture on the line under them. Both keys show
 * at every width of the live column, its least (300) included: Next's Space, the key the operators press, in a fixed 40
 * px room ("Space" whatever the system's font), and Back's ← in its 20. Each keeps its words and chevron in its middle as
 * above, with Oops's 4 px gap before the key: the key's room and that gap given back at its start (both widths of the
 * row, 17.5rem being where Back's gap and padding narrow). Back's chevron leaves a row narrower than 21.25rem, where
 * Back has less than the 118 px its chevron, word, key, padding and border take; its word and key stay, a thin
 * scrollbar's gutter (Windows) included.
 */
export const BACK_KEY = 'w-5';
// Written out whole (Tailwind finds only the class names it sees): under 17.5rem Back's gap and padding are less, so its
// word and key keep their room down to LIVE's least width (P5).
export const BACK_CENTRED =
  '@min-[17.5rem]/nextback:gap-1 @min-[17.5rem]/nextback:pl-7 @min-[17.5rem]/nextback:pr-1 @max-[17.5rem]/nextback:gap-0.5 @max-[17.5rem]/nextback:pl-6 @max-[17.5rem]/nextback:pr-0.5';
export const BACK_CHEVRON = 'shrink-0 @max-[21.25rem]/nextback:hidden';
export const NEXT_KEY = 'w-10';
// The narrow44/0 ends keep the same44px balance, leaving the40px key whole beside the bold Console words.
export const NEXT_CENTRED =
  '@min-[17.5rem]/nextback:gap-1 @min-[17.5rem]/nextback:pl-12 @min-[17.5rem]/nextback:pr-1 @max-[17.5rem]/nextback:gap-1 @max-[17.5rem]/nextback:pl-11 @max-[17.5rem]/nextback:pr-0';

/** Up next's words with nothing to put up (alpha.28 UI P5, Direction A's empty state: what to do, not only what is). */
export const NOTHING_NEXT = 'Nothing next · Choose a row';

/** Up next's words where Next starts what the middle shows, nothing live and nothing after it (the LIVE audit's L7). */
export const NEXT_STARTS = 'Next starts what is open';

/** Why Back and Oops cannot act (the LIVE audit's L12): their titles while disabled. */
export const BACK_IDLE = 'Nothing is live';
export const OOPS_IDLE = 'Nothing to put back yet';

/**
 * Oops (the owner's idea B): what was on the screens before the last change comes back, one step a press (F9). Beside
 * the LIVE word since alpha.28 (UI P5, Direction A), 24 px high as the ? there, so that line never grows; its icon and
 * word in its middle (OOPS_CENTRED). Pro Mode's and the practice show's: Simple Mode has none (its F9 still acts).
 */
export function Oops({ platform, run }: { platform: string; run: (action: OperatorAction) => void }) {
  const state = useShowState();
  const practising = usePractice((s) => s.on);
  const canOops = !practising && state?.canOops === true;
  return (
    <Button
      size="xs"
      instant
      icon={Undo2}
      kbd={shortcutText('oops', platform)}
      kbdClassName={OOPS_KEY}
      className={OOPS_CENTRED}
      disabled={!canOops}
      data-testid="show-oops"
      title={canOops ? 'Put back what was up or playing before the last change' : OOPS_IDLE}
      onClick={() => {
        run('oops');
      }}
    >
      Oops
    </Button>
  );
}

export function NextBack({
  platform,
  run,
  oops = true,
  canStart = false,
  caption: captionLine = false,
  arranged = false,
  warnings,
}: {
  /** Approved arrangement composition; omission retains legacy Simple/Pro/practice markup. */
  arranged?: boolean;
  warnings?: ReactNode;
  platform: string;
  run: (action: OperatorAction) => void;
  /**
   * Pro Mode's and the practice show's line under Back and Next (alpha.28 UI P5): Up next, with the ?; Oops itself is beside the LIVE word (Oops, given to LivePreview). false: Simple Mode's (it has no Oops
   * since Session 55, Part 18; its key, F9, still acts), its words line with the next picture before the words.
   */
  oops?: boolean;
  /** Next can start something with nothing live (Simple Mode: its one playlist has a row that plays). */
  canStart?: boolean;
  /** What Next puts up, in words, in a line under them (Simple Mode, as its Next said it since Session 54). */
  caption?: boolean;
}) {
  const state = useShowState();
  const liveState = useShowState('live');
  const slide = liveState?.layers.slide;
  const background = liveState?.layers.background;
  const backgroundKey = !background
    ? null
    : background.kind === 'color'
      ? background.color
      : background.kind === 'input'
        ? [background.inputId, background.startedAt]
        : [background.mediaId, background.startedAt];
  const upKey = JSON.stringify([
    slide?.presentationId,
    slide?.slideIndex,
    slide?.shownAt,
    slide?.step,
    slide?.stepAt,
    backgroundKey,
  ]);
  const waitingForUp = useRef<string | null>(null);
  const nextNode = useRef<HTMLButtonElement>(null);
  const nextPointerEpoch = useRef(-1);
  useEffect(() => {
    if (waitingForUp.current === null || waitingForUp.current === upKey) return;
    waitingForUp.current = null;
    if (nextPointerEpoch.current === consoleKeyboardEpoch30()) pulseButton30(nextNode.current);
  }, [upKey]);
  const practising = usePractice((s) => s.on);
  // What the middle shows: Next starts it when nothing is live yet (actions.ts).
  const shown = useLibrary((s) => s.doc !== null || s.item !== null);
  const live = state ? state.layers.slide !== null || state.layers.background !== null : false;
  // In a show Next stays the primary, even at the end (it does what → does there: nothing more), so it
  // is never redrawn as slides change; with nothing shown or live it waits.
  const canNext = state
    ? live || state.next !== null || state.cue !== null || practising || shown || canStart
    : false;
  const { next, opens: startsOpen } = useNextPuts31(state);
  const captionParts = useNextCaptionParts30(next);
  const { caption, ordinal } = captionParts;
  // What is this? (Sessions 31–36): its ? beside them, its words under them (none in Simple Mode).
  const help = useWhatIsThis('nextback');
  // Next up (Session 55): a small picture of what Next puts up; black when nothing follows. On the line under Back and
  // Next since alpha.28 (UI P5, the owner's "B, picture below"), 26 px high so that line is no taller than before.
  // With nothing live and nothing after it, Next starts what the middle shows where it can (actions.ts' nextStarts;
  // Simple Mode: its playlist's row that plays, canStart): Up next says so (the LIVE column audit's L7), never "Nothing
  // next" beside a Next that acts, nor "Next starts" beside one that does nothing (the UI pass review's #10).
  const simple = useMode((s) => s.mode === 'simple');
  const opens = useLibrary((s) => nextStarts(s) !== null);
  const starts = simple ? canStart : opens || canStart;
  const words = next === null ? (startsOpen || (!live && starts) ? NEXT_STARTS : NOTHING_NEXT) : caption;
  // Its picture by what it holds (L8, O3): edged in next's colour (bhagwa, 3:1 on every surface, as the NEXT row's edge)
  // while something is next; dashed and clear while nothing is, so it is not a second black hole beside idle LIVE.
  // The same 26 px either way.
  const picture = (
    <span
      className={cx(
        'relative block aspect-video h-6.5 shrink-0 overflow-hidden rounded-sm border',
        next === null ? 'border-dashed border-line-strong bg-transparent' : 'border-next bg-black',
      )}
      data-testid="next-up"
      data-kind={next?.kind ?? 'none'}
      data-a11y-picture
      role="img"
      aria-label={`Next up: ${words}`}
      title={`Next up: ${words}`}
    >
      <NextPicture next={next} />
    </span>
  );
  const backButton = (
    <Button
      size="lg"
      instant
      kbd={shortcutText('previous', platform)}
      kbdClassName={BACK_KEY}
      className={BACK_CENTRED}
      disabled={!live}
      title={live ? undefined : BACK_IDLE}
      data-testid="show-back"
      onClick={() => {
        run('previous');
      }}
    >
      <ChevronLeft size={18} aria-hidden="true" className={BACK_CHEVRON} />
      Back
    </Button>
  );
  const nextButton = (
    <Button
      variant="primary"
      size="lg"
      instant
      iconEnd={ChevronRight}
      aria-label={`Next ${keyText('Space', platform)}`}
      kbd={keyText('Space', platform)}
      kbdClassName={NEXT_KEY}
      className={cx('relative', NEXT_CENTRED)}
      disabled={!canNext}
      data-testid="show-next"
      ref={nextNode}
      onClick={(event) => {
        waitingForUp.current = event.detail > 0 && consoleAnswerMotion30() ? upKey : null;
        nextPointerEpoch.current = consoleKeyboardEpoch30();
        run('next');
      }}
    >
      Next
      {/* Its bhagwa flame (alpha.28, P12 Signature 3): along its foot, inside it where a bhagwa reads on the
              primary's fill, else just under it on the panel (flame.ts); never taking room, so Next keeps its size,
              1.8 times Back, and LIVE its height. Only while something goes next (what Up next names): at a show's
              end Next stays pressable, with nothing to promise. */}
      {next !== null && (
        <>
          <span aria-hidden="true" data-next-flame="inside" className={NEXT_FLAME_INSIDE} />
          <span aria-hidden="true" data-next-flame="under" className={NEXT_FLAME_UNDER} />
        </>
      )}
    </Button>
  );
  const upNextLine = (
    <div
      className="flex h-8.5 items-center gap-2 px-3 pt-1.5"
      data-testid="up-next"
      data-nothing-next={next === null ? '' : undefined}
    >
      {picture}
      <p
        className="min-w-0 flex-1 truncate text-xs text-muted"
        aria-hidden="true"
        data-testid="up-next-words"
        {...(ordinal !== '' && {
          'data-up-next-slide31': '',
          style: { '--up-next-slide31': `' · ${ordinal.replace(/^, /u, '')}'` } as CSSProperties,
        })}
      >
        {/* Its bhagwa dot (alpha.28, P12 Signature 3): what goes next, in next's colour, as its row's edge is. */}
        <span className={UP_NEXT_DOT} data-testid="up-next-dot" />
        <span className="font-semibold tracking-wide text-faint uppercase">Up next</span>{' '}
        <span className={next === null ? undefined : 'font-medium text-fg'}>
          {ordinal === '' ? (
            words
          ) : (
            <>
              {captionParts.label}
              {/* In the Console its slide's number is up beside "Up next", where a long name cannot cut it off. */}
              <bdi data-up-next-number31="">{ordinal}</bdi>
              {captionParts.extra}
            </>
          )}
        </span>
      </p>
      {help.button}
    </div>
  );
  if (arranged)
    return (
      <ArrangementTransport
        upNext={upNextLine}
        warnings={warnings}
        back={backButton}
        next={nextButton}
        oops={<Oops platform={platform} run={run} />}
      />
    );
  return (
    <>
      <div
        // Back's edge at the picture's left, Next's at its right (item 2); Next 1.8 times Back (P5). A width container,
        // so Back's chevron can leave a narrow row (BACK_CHEVRON). Its top gives where LIVE's room is short
        // (LiveColumn.tsx GIVE_SLOTS).
        className="operator-next-actions @container/nextback grid grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] items-center"
        data-live-give="next"
        // Under it, less than a pixel where all of the block's empty spacing is not quite enough (LiveColumn.tsx
        // remainderGive): the gap down to Up next, 6 px, less than a pixel less, never below 5. Over Up next only: Simple
        // Mode's next line has no gap under Back and Next (its picture starts at their foot), so nothing there can give
        // it, and LIVE judges in whole pixels there as before (a pull would lift the picture into Back).
        data-live-remainder={oops ? '' : undefined}
        style={oops ? { marginBottom: 'calc(-1 * var(--live-give-under, 0px))' } : undefined}
        role="group"
        aria-label="Next and Back"
      >
        {backButton}
        {nextButton}
      </div>
      {oops ? (
        // Up next (P5): its picture from the picture's left edge, then its words, in the line Oops had, exactly its 34
        // px (h-8.5 with its 6 px over), and the ? at its end. The seen words say what the picture's name says: hidden
        // from screen readers, so they are not read twice.
        upNextLine
      ) : (
        // Simple Mode (P5, the same way): its words line, the next picture before the words. The words as they would lie
        // at the line's whole width (as before P5), drawn unseen as its ::before (CSS's copy: no second text), set its
        // height, so the line is exactly as high as before for the same words (Codex's UI review of 11 Dec, P2). The seen
        // words beside the picture lie over that and keep to its height: a word or two past it is cut, never a taller
        // line; the picture's name and title say them all. Hidden from screen readers, so they are said once, in the
        // picture's name, as Pro Mode's Up next does (P3). In Ek, whose text-sm lines are 21 px (Saral and Rekha 20), both
        // twins start 5 px down, not 6, so the first line still ends level with the 26 px picture (the art director's
        // ruling, ART-DIRECTION.md §7, 12 Dec): Ek keeps its own lines and the line its 26 px. Below 700 px tall (the
        // compact LIVE block, P4e) the line takes at most four lines: past them its words are cut as a word past the
        // picture is, so a long name with a missing file's words never pushes LIVE's own lines (the file and the sound
        // missing) out under the show controls in CI's 1024 × 645, where Windows' wrapping gave it one line more than
        // this Mac's (missing-sound-file.spec :292, a28-fix-sound292). In Ek three: its 21 px lines and 36 px warnings
        // left the sound's line a pixel under the show controls at four (the lead's ruling, 13 Dec).
        <div
          className="relative min-h-6.5 px-3 text-sm text-fg before:invisible before:block before:pt-1.5 before:break-words before:content-[attr(data-words)] ek:before:pt-[5px] [@media(max-height:699px)]:max-h-[calc(4lh_+_0.375rem)] ek:[@media(max-height:699px)]:max-h-[calc(3lh_+_5px)]! [@media(max-height:699px)]:overflow-hidden"
          data-next-compact30={next?.kind === 'slide' && !captionParts.extra ? '' : undefined}
          data-words={captionLine ? words : ''}
          data-testid="next-line"
        >
          <div className="absolute inset-0 flex items-start gap-2 overflow-hidden px-3">
            {picture}
            {captionLine && (
              <p
                className="min-w-0 flex-1 self-stretch overflow-hidden pt-1.5 break-words ek:pt-[5px]"
                aria-hidden="true"
                title={words}
                data-testid="next-caption"
              >
                {next?.kind === 'slide' ? (
                  <>
                    <NextCaptionName30 label={captionParts.label} ordinal={captionParts.ordinal} />
                    {captionParts.extra}
                  </>
                ) : (
                  words
                )}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
