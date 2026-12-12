import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { chooseNothing } from '../library/library-store';
import { startPractice } from '../practice/practice-store';
import { Button } from '../ui/Button';
import { useFocusTrap } from '../ui/Dialog';
import { Monitor, Play } from '../ui/icons';
import { useArrival, useLeaving } from '../ui/motion';
import { openSetup } from './setup-store';

/*
 * The first start (Session 26g): once per library, a welcome with three choices (since the alpha.28 UI pass, P8:
 * Jai Swaminarayan first, no lamp, nothing arriving as the window opens). Set Up Screens… opens the setup
 * wizard, as before, at its Screens step; Try a practice show first puts placeholder slides on this
 * screen only, and leaving it comes back here; Skip for now leaves the empty places to lead, step
 * 1's Import… the one primary. Once set up or skipped, it never comes again for this library.
 * Session 55: the screens set themselves (a display plugged in is used at once), and it says so; Show on is gone.
 */

export const useWelcome = create<{ open: boolean }>(() => ({ open: false }));

export function openWelcome(): void {
  useWelcome.setState({ open: true });
}

/** The welcome closes without being answered (the wizard opened from the menu meanwhile). */
export function closeWelcome(): void {
  useWelcome.setState({ open: false });
}

function answer(): void {
  useWelcome.setState({ open: false });
  void window.drashti.setup.welcomeSeen();
}

export function setUpTheScreens(): void {
  answer();
  void openSetup(1);
}

export function skipForNow(): void {
  answer();
  // The middle's empty place leads, with its three steps (step 1's Import… the one primary).
  chooseNothing();
}

export function tryPractice(): void {
  useWelcome.setState({ open: false });
  startPractice();
}

export function Welcome() {
  const open = useWelcome((s) => s.open);
  return open ? <WelcomeDialog /> : null;
}

function WelcomeDialog() {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  // Esc is Skip for now: the window behind is ready, with its empty places leading.
  useFocusTrap(panel, skipForNow);
  const backdrop = useLeaving<HTMLDivElement>('dialog');
  // As every dialog: it never arrives while the window opens (the first start opens with it), so the window opens
  // settled with the welcome simply there; opened later, it arrives as a dialog does (ui/motion.ts).
  const scrim = useArrival('scrim');
  const arriving = useArrival('dialog');
  return createPortal(
    <div
      ref={backdrop}
      data-motion={scrim}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4"
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-text`}
        tabIndex={-1}
        data-testid="welcome"
        data-motion={arriving}
        className="flex bg-panel max-h-full w-[min(44rem,100%)] flex-col items-center gap-3 overflow-y-auto rounded-xl border border-line-strong px-8 pt-8 pb-7 text-center text-fg shadow-overlay focus:outline-none"
      >
        {/* Jai Swaminarayan first, in Gujarati, then Drashti's own welcome (the welcome audit's W2). No lamp since the
            alpha.28 UI pass (the owner's "no diya"), and nothing waits for one: the words and the buttons are there at
            once (W3). */}
        <p
          lang="gu"
          data-welcome-greeting=""
          className="font-display text-3xl leading-[1.3] font-bold text-heading [font-family:var(--font-display,var(--font-sans))]"
        >
          જય સ્વામિનારાયણ
        </p>
        <h2 id={titleId} className="text-lg font-bold">
          Welcome to Drashti
        </h2>
        <p id={`${titleId}-text`} className="max-w-lg text-base">
          The screens set themselves as you plug them in: the first extra screen shows the audience picture;
          the next shows the stage.
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <Button variant="primary" size="lg" icon={Monitor} data-autofocus onClick={setUpTheScreens}>
            Set Up Screens…
          </Button>
          <Button size="lg" icon={Play} onClick={tryPractice} data-testid="welcome-practice">
            Try a practice show first
          </Button>
          <Button variant="ghost" size="lg" onClick={skipForNow} data-testid="welcome-skip">
            Skip for now
          </Button>
        </div>
        {/* Said once (W1): Set Up Screens… is the button above, never named again here. */}
        <p className="max-w-lg text-sm text-muted">
          A practice show uses placeholder slides on this screen only.
        </p>
      </div>
    </div>,
    document.body,
  );
}
