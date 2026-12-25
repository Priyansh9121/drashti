import { useEffect, useState, type ReactElement } from 'react';
import {
  OFFLINE_SHORT_TEXT,
  offlineLine,
  offlineShortLeft,
  type AccessView,
} from '../../../shared/access/access';
import { cx } from '../ui/drawing/cx';
import { AlertTriangle } from '../ui/drawing/icons';
import { Tooltip } from '../ui/panels/Tooltip';
import { useAccess } from './access-store';

/*
 * Can't reach the access list (Session 54's No internet bar, made one line by the owner's decision of 29 Oct 2026):
 * while the list does not answer, Drashti keeps working, the stream and recording included, for up to 15 days from
 * the last answer (the owner's decision of 29 Oct 2026, in place of the hour). The main process says so only once there
 * has been no answer for about 2 minutes, three checks in a row (service.ts), so a check now and then that misses on a
 * working network says nothing.
 *
 * One line in the top bar's states since alpha.28.1 (the status bar went); in the status bar until then, in place of the
 * version (alpha.24, the owner's QA24-ACCESS-STRIP A, 27 Nov 2026; Session 55 had kept a 24 px strip for it under the top bar, in every look): the
 * version keeps its room, unseen, and the line takes that room and no more, so nothing in the window or the status bar
 * moves when the line comes or goes, and it is never over a control. That room holds only a few words, so the eye gets
 * the short form, whole (OFFLINE_SHORT_TEXT, lead 2's decision inside the owner's A), with the time left after it
 * ("No access list · 14 days", then hours in the last day and minutes in the last hour: alpha.25 item 5, the owner's
 * delegate's words, 28 Nov 2026), and the whole line, in the owner's own words with how long is left, is its tooltip and
 * what a screen reader reads. The room is held at the widest of each unit's count (OFFLINE_SHORT_ROOM, unseen copies,
 * tabular digits), so nothing moves as the count runs down or its unit changes. It goes once the list answers again. The main process says how long is left at each change; the line counts down between them on the
 * window's own monotonic clock, from when it was told. A view told again (a sleep, a stop that moved) keeps the line, and
 * its tooltip open under a resting pointer: it took the count up anew by being drawn again until alpha.29 (key={left}),
 * which left an open or coming tooltip without its pointer (access-stop:544 on Windows). It is read out politely (its
 * place is a status region, there always).
 */

/** The line's look: a warning chip (as Sound output not connected's), its words on one line. */
const LOOK = 'flex h-5 items-center gap-1 rounded-sm px-1 whitespace-nowrap';

/**
 * The words in sight: the short form, then the time left (" · 14 days", its digits all one width), one line. `shown`
 * for the line itself (its test ids), not for the room's unseen copies.
 */
function ShortWords({ left, shown }: { left: string; shown: boolean }) {
  return (
    <span className="flex min-w-0 whitespace-pre">
      <span className="min-w-0 truncate" data-testid={shown ? 'access-offline-short' : undefined}>
        {OFFLINE_SHORT_TEXT}
      </span>
      <span className="tabular-nums" data-testid={shown ? 'access-offline-left' : undefined}>
        {` · ${left}`}
      </span>
    </span>
  );
}

/**
 * In the top bar's states, beside the network's chip (alpha.28.1, the owner's "also remove this line from bottom": the
 * status bar went), in Pro and Simple Mode alike: drawn only while the list does not answer, its short words and the
 * time left in sight, its whole line read out. Its place is a status region, there always, so it is read out politely.
 */
export function AccessOfflineNotice() {
  const view = useAccess((s) => s.view);
  const toldAt = useAccess((s) => s.toldAt);
  return (
    <div
      role="status"
      className="flex shrink-0 items-center empty:hidden"
      data-testid="access-offline-notices"
    >
      {offlineLineFor(view, toldAt)}
    </div>
  );
}

/**
 * The line for `view`, told at `toldAt`: one element whatever the main process says is left, with no key, so a view
 * told again keeps the line drawn (and its tooltip) and only its count is taken up anew. None with the list answering.
 */
export function offlineLineFor(view: AccessView | null, toldAt: number): ReactElement | null {
  const left = view?.phase === 'warning' ? view.stopsInMs : null;
  return left === null ? null : <OfflineLine stopsInMs={left} toldAt={toldAt} />;
}

/** How long is left `now`: what the view said, less the time since it was told (none before it, as at its drawing). */
export function offlineLeftMs(stopsInMs: number, toldAt: number, now: number): number {
  return Math.max(0, stopsInMs - Math.max(0, now - toldAt));
}

function OfflineLine({ stopsInMs, toldAt }: { stopsInMs: number; toldAt: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const t = setInterval(() => {
      setNow(performance.now());
    }, 15_000);
    return () => {
      clearInterval(t);
    };
  }, []);
  const ms = offlineLeftMs(stopsInMs, toldAt, now);
  const words = offlineLine(ms);
  return (
    // The whole line where the mouse rests on it, in the window's own tooltip (alpha.28.1: in the top bar's states,
    // which have no system tooltip, audit topbar S3); the system's (title) until then.
    <Tooltip content={words} describes={false} side="bottom">
      <p className={cx(LOOK, 'bg-warning-bg text-warning-fg')} data-testid="access-offline-notice">
        <AlertTriangle size={13} aria-hidden="true" className="shrink-0" />
        {/* In sight, the short form and the time left; read out, the whole line. */}
        <span aria-hidden="true" className="flex min-w-0">
          <ShortWords left={offlineShortLeft(ms)} shown />
        </span>
        <span className="sr-only" data-testid="access-offline-words">
          {words}
        </span>
      </p>
    </Tooltip>
  );
}
