import { useEffect, useRef } from 'react';
import {
  ACCESS_REMOVED_TEXT,
  type AccessView,
  ENDED_COME_BACK_TEXT,
  ENDED_STOP_TITLE,
  endedStopText,
  NO_CONTACT_COME_BACK_TEXT,
  NO_CONTACT_STOP_TEXT,
  NO_CONTACT_STOP_TITLE,
  STOP_REASON_TEXT,
  STOPPED_WHAT_TEXT,
} from '../../../shared/access/access';
import { Button } from '../ui/buttons/Button';
import { LockCard } from './LockCard';

/*
 * The stop (Session 54, access by Gmail: revoked, rejected, unknown, the length ended, or 15 days with no answer), in
 * place of the controls, in Pro and Simple Mode alike: one plain message and Quit, the one button that works. The main
 * process has stopped everything already (the screens fade to black, the stream and recording end, the nodes and
 * phones stop) and refuses every other request; this only says so. After 15 days with no answer (Session 55) it stops
 * as a revoke stops it, saying to ask for access again (Request Access, once Drashti is started again online). It stands
 * on the lock's own card (alpha.31), and nothing on it moves.
 */
export function StopScreen({ view }: { view: AccessView }) {
  const quit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    quit.current?.focus();
  }, []);
  const noContact = view.reason === 'no-contact' || view.reason === 'no-answer';
  const ended = view.reason === 'expired';
  const why = noContact
    ? NO_CONTACT_STOP_TEXT
    : ended
      ? endedStopText(view.endsAt)
      : view.reason
        ? STOP_REASON_TEXT[view.reason]
        : undefined;
  const comeBack = noContact
    ? NO_CONTACT_COME_BACK_TEXT
    : ended
      ? ENDED_COME_BACK_TEXT
      : 'To use Drashti again, ask the person who approves access, then start Drashti again.';
  return (
    <LockCard
      alert
      mood="still"
      title={noContact ? NO_CONTACT_STOP_TITLE : ended ? ENDED_STOP_TITLE : ACCESS_REMOVED_TEXT}
      data-testid="access-stopped"
      data-reason={view.reason ?? ''}
      foot={
        <Button
          ref={quit}
          variant="primary"
          size="lg"
          className="grow"
          data-testid="access-quit"
          onClick={() => void window.drashti.access.quit()}
        >
          Quit Drashti
        </Button>
      }
    >
      {why && <p className="text-base">{why}</p>}
      <p className="text-sm text-muted">{STOPPED_WHAT_TEXT}</p>
      <p className="text-sm text-muted">{comeBack}</p>
    </LockCard>
  );
}
