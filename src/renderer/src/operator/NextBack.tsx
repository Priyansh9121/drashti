import type { ReactNode } from 'react';
import type { OperatorAction } from '../../../shared/keymap';
import { shortcutText } from '../../../shared/keymap';
import { useLibrary } from '../library/library-store';
import { usePractice, useShowState } from '../practice/practice-store';
import { useWhatIsThis } from '../help/WhatIsThis';
import { Button } from '../ui/Button';
import { ChevronLeft, ChevronRight, Undo2 } from '../ui/icons';
import { NextPicture, useNextCaption } from './NextPreview';

/*
 * Next and Back under LIVE (Session 26g): in a show, Next is the one primary on the screen, the
 * next thing to do, with its key; Back beside it. Each does exactly what its key does, at once
 * (show controls never fade). Priyansh took the big picture of what comes next away on 14 Oct 2026; since Session 55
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
 */

/**
 * Back's and Next's keys, only where both have room for them beside their words (alpha.22, the owner's report on
 * alpha.21, 24 Nov 2026: "UI Front end issue."): from a 20.5rem row, each 128 px button there with the next picture's
 * 56 px and two 8 px gaps. Narrower, Back and Next show their words alone. Hide the key with a width query's `hidden`:
 * the key's own inline-flex comes after a plain `hidden` in the CSS (alpha.21's keys ran past both buttons below about
 * 355 px).
 *
 * Their words in the middle (alpha.27, the owner's review of 8 Dec, item 2: "Back/Next UI is not properly centered"):
 * the key keeps its room after the words while it is see-through (Help off, Alt not held), and the button centred its
 * words, chevron and key together, so the words sat about 16 px left of its middle. Where the key shows, its room (a
 * fixed 20 px, whatever the system's arrow) and the 6 px gap before it come back as start padding: 30 px at the start, 4
 * at the end, so the words and chevron are centred and showing the key moves nothing. That is 2 px less than before
 * with its 8 px gaps and the key's 4 px margin: Next needs about 125 px of its 128 (nextback-centre.test.ts).
 */
const KEY_WHEN_ROOM = 'w-5 @max-[20.5rem]/nextback:hidden';
/** The key's room given back at the start where it shows; even padding where it doesn't (px-4, 3.5 at the narrowest). */
const WORDS_CENTRED =
  '@min-[20.5rem]/nextback:gap-1.5 @min-[20.5rem]/nextback:pl-7.5 @min-[20.5rem]/nextback:pr-1 @max-[19rem]/nextback:px-3.5';

/**
 * Oops's words in its middle the same way (alpha.27, the owner's "i still see a lot of UI mis-center in the app", 9
 * Dec): its see-through F9 kept its room after the words, so "Oops" sat 15 px left of the button's middle. The key has a
 * fixed 20 px room (OOPS_KEY) with the button's 4 px gap before it and 4 px after; the same 28 px is the room before
 * the icon, so the icon and word are centred and the key showing moves nothing. 10 px wider than before (106 px); the
 * zoom's percent leaves the line 10 px sooner to match (operator/LiveZoom.tsx).
 */
export const OOPS_KEY = 'w-5';
export const OOPS_CENTRED = 'pl-7 pr-1';

export function NextBack({
  platform,
  run,
  oops = true,
  canStart = false,
  caption: captionLine = false,
  tools,
}: {
  platform: string;
  run: (action: OperatorAction) => void;
  /** Oops's button under Back (Simple Mode has none since Session 55, Part 18: its key, F9, still acts). */
  oops?: boolean;
  /** Next can start something with nothing live (Simple Mode: its one playlist has a row that plays). */
  canStart?: boolean;
  /** What Next puts up, in words, in a line under them (Simple Mode, as its Next said it since Session 54). */
  caption?: boolean;
  /**
   * On Oops's line, after Oops (alpha.27, item 1): the live zoom's buttons, at most 24 px high so the line never grows
   * (operator/LiveZoom.tsx). The line is a width container (`oops`) so they can leave out what has no room. With no
   * Oops (Simple Mode) they are not drawn here: Simple Mode keeps them under the time bars (simple/SimpleApp.tsx).
   */
  tools?: ReactNode;
}) {
  const state = useShowState();
  const practising = usePractice((s) => s.on);
  // What the middle shows: Next starts it when nothing is live yet (actions.ts).
  const shown = useLibrary((s) => s.doc !== null || s.item !== null);
  const live = state ? state.layers.slide !== null || state.layers.background !== null : false;
  // In a show Next stays the primary, even at the end (it does what → does there: nothing more), so it
  // is never redrawn as slides change; with nothing shown or live it waits.
  const canNext = state
    ? live || state.next !== null || state.cue !== null || practising || shown || canStart
    : false;
  const next = state?.next ?? null;
  const caption = useNextCaption(next);
  const canOops = !practising && state?.canOops === true;
  // What is this? (Sessions 31–36): its ? beside them, its words under them (none in Simple Mode).
  const help = useWhatIsThis('nextback');
  return (
    <>
      <div
        // Their keys only where they fit (alpha.21: in the owner's live column at its least, Next ran into the picture).
        // Even tracks either side of the next picture, so the pair is centred under LIVE's picture (item 2).
        // Its top gives where LIVE's room is short (LiveColumn.tsx GIVE_SLOTS).
        className="@container/nextback grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 pt-[calc(0.5rem_-_var(--live-give-next,0px))]"
        data-live-give="next"
        role="group"
        aria-label="Next and Back"
      >
        <Button
          size="lg"
          instant
          icon={ChevronLeft}
          kbd={shortcutText('previous', platform)}
          kbdClassName={KEY_WHEN_ROOM}
          // The kept scrollbar gutter leaves a little less room at LIVE's minimum width.
          className={WORDS_CENTRED}
          disabled={!live}
          data-testid="show-back"
          onClick={() => {
            run('previous');
          }}
        >
          Back
        </Button>
        {/* Next up (Session 55): a small picture of what Next puts up; black when nothing follows. In the row's middle,
            against Next (item 2), so Back and Next sit evenly either side of LIVE's middle. */}
        <span
          className="relative block aspect-video w-14 shrink-0 overflow-hidden rounded-sm border border-line-strong bg-black"
          data-testid="next-up"
          data-kind={next?.kind ?? 'none'}
          data-a11y-picture
          role="img"
          aria-label={`Next up: ${caption}`}
          title={`Next up: ${caption}`}
        >
          <NextPicture next={next} />
        </span>
        <Button
          variant="primary"
          size="lg"
          instant
          iconEnd={ChevronRight}
          kbd={shortcutText('next', platform)}
          kbdClassName={KEY_WHEN_ROOM}
          // The kept scrollbar gutter leaves a little less room at LIVE's minimum width.
          className={WORDS_CENTRED}
          disabled={!canNext}
          data-testid="show-next"
          onClick={() => {
            run('next');
          }}
        >
          Next
        </Button>
      </div>
      {captionLine && (
        <p className="px-3 pt-1.5 text-sm break-words text-fg" data-testid="next-caption">
          {caption}
        </p>
      )}
      {/* Oops under Back, from the picture's left edge, and the ? at the end of its line; the live zoom's buttons between
          them, at the end (alpha.27, item 1). */}
      {oops && (
        <div className="@container/oops flex items-center justify-between gap-2 px-3 pt-1.5">
          <Button
            size="sm"
            instant
            icon={Undo2}
            kbd={shortcutText('oops', platform)}
            kbdClassName={OOPS_KEY}
            className={OOPS_CENTRED}
            disabled={!canOops}
            data-testid="show-oops"
            title="Put back what was on the screens before the last change"
            onClick={() => {
              run('oops');
            }}
          >
            Oops
          </Button>
          {tools !== undefined && <div className="ml-auto flex items-center empty:hidden">{tools}</div>}
          {help.button}
        </div>
      )}
    </>
  );
}
