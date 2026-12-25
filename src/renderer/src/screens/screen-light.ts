import { useEffect, useState } from 'react';
import type { ScreenRole, ScreensSnapshot } from '../../../shared/screens/screens';
import { sinceShowChanged } from '../engine/show-changed';
import { QUIET_MS, showQuiet } from '../engine/show-quiet';
import { byKey31 } from '../motion/answers/answers';
import { CONSOLE_MOTION30 } from '../motion/console/console-motion';
import { runEdge31 } from '../motion/cards/edge-light';
import { followShow31, showAsked31 } from '../motion/showpieces/show-asked';
import { flourish31 } from '../motion/showpieces/showpiece';
import { useScreens } from './screens-store';

/*
 * A screen that comes on while Screens is open, a projector plugged in or a display given a job, is pointed out (alpha.31,
 * the owner's twenty, the seventh): a light goes once round its card, and the card is lit for a moment. Nothing drawn there
 * leads from card to card, so the light keeps to the card's own edge. Opened from the line that said a display was set up
 * (Change…), it goes round that display. In the operator's Screens alone, never on a hall screen.
 */
const ROUND_MS = 900;

/** The window's own quiet after the show changed, asked again this often at the most: then the news is old. */
const TRIES = 3;

export interface CameOn31 {
  readonly role: ScreenRole;
  readonly displayId: number | null;
}
/** The screens that show now and did not before. Nothing is news to a window that knew of none yet; nor is the stream. */
export function cameOn31(was: ScreensSnapshot | null, now: ScreensSnapshot | null): CameOn31[] {
  if (!was || !now || was === now) return [];
  const showed = new Set(was.status.filter((s) => s.state === 'showing').map((s) => s.screenId));
  return now.status.flatMap(({ screenId, state, displayId }) => {
    const role = now.groups.find((group) => group.screens.some((screen) => screen.id === screenId))?.role;
    if (state !== 'showing' || showed.has(screenId) || !role || role === 'stream') return [];
    return [{ role, displayId }];
  });
}
const rowOf = (displayId: number) => `[data-testid='display-row'][data-display-id='${String(displayId)}']`;
/** Where it is shown in Screens: its card, or its display's own row where that is what is in sight. */
export const placesOf31 = ({ role, displayId }: CameOn31): string[] => [
  `[data-testid='screens-card-${role === 'stage' ? 'stage' : 'projector'}']`,
  ...(displayId === null ? [] : [rowOf(displayId)]),
];

/** Whole in the panel's scroller: light over a part of a card would lie on the panel's title. */
function inSight(node: HTMLElement): boolean {
  const box = node.getBoundingClientRect();
  const seen = node.closest('.overflow-y-auto')?.getBoundingClientRect();
  return box.height > 0 && seen !== undefined && box.top >= seen.top && box.bottom <= seen.bottom;
}

export function useScreenLight31(): void {
  const [asked] = useState(() => useScreens.getState().focusDisplayId);
  useEffect(() => {
    const running = new Map<HTMLElement, () => void>();
    const light = (places: readonly string[]) => {
      const card = places
        .map((place) => document.querySelector<HTMLElement>(place))
        .find((node) => node && inSight(node));
      if (!card || running.has(card) || !flourish31()) return;
      const round = getComputedStyle(card).borderTopLeftRadius;
      running.set(
        card,
        runEdge31(card, { out: 0, round, ms: ROUND_MS, disc: 260, lights: true }, () => running.delete(card)),
      );
    };
    // A screen that comes on may itself be told as a change of the show, after which the window keeps still for a moment:
    // the light waits that out, however late it is told.
    const waits = new Set<ReturnType<typeof setTimeout>>();
    const wait = (came: readonly CameOn31[], tries: number) => {
      const timer = setTimeout(
        () => {
          waits.delete(timer);
          if (showQuiet()) came.forEach((one) => light(placesOf31(one)));
          else if (tries > 1) wait(came, tries - 1);
        },
        Math.max(CONSOLE_MOTION30.hover, QUIET_MS - sinceShowChanged() + CONSOLE_MOTION30.press),
      );
      waits.add(timer);
    };
    const stop = useScreens.subscribe((now, was) => {
      const came = cameOn31(was.snapshot, now.snapshot);
      if (came.length > 0) wait(came, TRIES);
    });
    const quiet = followShow31(() => {
      if (showAsked31()) for (const end of [...running.values()]) end();
    });
    // The panel has come in and stands at that display.
    const opened =
      asked === null || byKey31(document)
        ? undefined
        : setTimeout(() => light([rowOf(asked)]), CONSOLE_MOTION30.ring);
    return () => {
      clearTimeout(opened);
      for (const timer of waits) clearTimeout(timer);
      stop();
      quiet();
      for (const end of [...running.values()]) end();
    };
  }, [asked]);
}
