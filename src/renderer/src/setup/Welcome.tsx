import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { chooseNothing } from '../library/list/library-store';
import { startPractice } from '../practice/practice-store';
import { Art } from '../ui/drawing/Art';
import { Button } from '../ui/buttons/Button';
import { useFocusTrap } from '../ui/dialogs/Dialog';
import { Monitor, Play } from '../ui/drawing/icons';
import { LitLamp } from '../ui/drawing/Mark';
import { Dim31 } from '../ui/drawing/Dim';
import { useLeaving } from '../ui/movement/motion';
import { openSetup } from './setup-store';

/*
 * The first start (Session 26g): once per library, the lamp lights (over --dur-light; with reduced
 * motion it is simply lit), then a welcome with three choices. Set Up Screens… opens the setup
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
  // Drashti's Blender lamp (alpha.28, ui29 P13) comes in once the drawn lamp has lit and breathed (or at once when
  // nothing moves), so the lighting is seen whole first.
  const lighting = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState(false);
  useEffect(() => {
    let live = true;
    const frame = requestAnimationFrame(() => {
      const running = lighting.current?.getAnimations({ subtree: true }) ?? [];
      void Promise.allSettled(running.map((a) => a.finished)).then(() => {
        if (live) setLit(true);
      });
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
    };
  }, []);
  return createPortal(
    <div
      ref={backdrop}
      data-motion="scrim"
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
    >
      <Dim31 />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-text`}
        tabIndex={-1}
        data-testid="welcome"
        data-motion="dialog"
        className="relative flex bg-panel max-h-full w-[min(44rem,100%)] flex-col items-center gap-3 overflow-y-auto rounded-xl border border-line-strong px-8 pt-8 pb-7 text-center text-fg shadow-overlay focus:outline-none"
      >
        {/* Flex: on a line of text the drawn lamp stood 5 px taller than its picture, and the card moved as it changed. */}
        <div ref={lighting} data-lighting="" className="flex">
          <Art
            slot="emblem-welcome"
            width={72}
            height={72}
            box={{ width: 72 * 1.7, height: 72 * 1.25 }}
            hold={!lit}
          >
            <LitLamp size={72} />
          </Art>
        </div>
        <h2 id={titleId} data-motion="words" style={{ ['--i' as string]: 0 }} className="text-3xl font-bold">
          Welcome to Drashti
        </h2>
        <p
          id={`${titleId}-text`}
          data-motion="words"
          style={{ ['--i' as string]: 1 }}
          className="max-w-lg text-base"
        >
          The screens set themselves: the first extra screen shows the audience picture; the next shows the
          stage. Each display remembers its job. <span className="whitespace-nowrap">Set Up Screens…</span>{' '}
          changes them, with the sound and the stream.
        </p>
        <div
          data-motion="words"
          style={{ ['--i' as string]: 2 }}
          className="mt-2 flex flex-wrap items-center justify-center gap-2"
        >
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
        {/* A menu's name never split over two lines (alpha.27, ui-flows12: "Set Up" ended one line at 1024 and 1280 wide,
            "Screens…" began the next). */}
        <p data-motion="words" style={{ ['--i' as string]: 3 }} className="max-w-lg text-sm text-muted">
          A practice show uses placeholder slides on this screen only. Later,{' '}
          <b className="whitespace-nowrap text-fg">Set Up Screens…</b> (in <b className="text-fg">View</b>) or{' '}
          <b className="text-fg">Screens</b> changes what each display shows.
        </p>
      </div>
    </div>,
    document.body,
  );
}
