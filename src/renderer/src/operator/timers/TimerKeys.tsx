import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { Button } from '../../ui/buttons/Button';
import { Pause, Play, RotateCcw, Square } from '../../ui/drawing/icons';
import { dispatch } from '../actions';

/**
 * Room for Pause (70 px, the widest of the three) whichever it says: with Start 7 px narrower, Edit fell to a second line
 * only as the timer started in a narrow panel (1280 × 720 beside Windows' scroll bar), and the panel grew by it. Now it
 * stands on that line there from the first.
 */
const KEY_ROOM = 'min-w-18';

/**
 * A timer's own keys, the same wherever a timer is run (Timers, and the Stage tool's two): Start, or Pause (Stop for a
 * clock), and Reset where it counts. Icon and word (alpha.31): five bare icons in a row had to be guessed.
 * They are show controls (alpha.24): the screens change at once, and no key moves.
 */
export function TimerKeys({ timer }: { timer: TimerState }) {
  const counts = timer.kind === 'countdown' || timer.kind === 'countup';
  return (
    <>
      {timer.startedAt !== null ? (
        <Button
          size="sm"
          icon={counts ? Pause : Square}
          className={KEY_ROOM}
          instant
          onClick={() => void dispatch({ type: counts ? 'pauseTimer' : 'resetTimer', timerId: timer.id })}
        >
          {counts ? 'Pause' : 'Stop'}
        </Button>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          icon={Play}
          className={KEY_ROOM}
          instant
          onClick={() => void dispatch({ type: 'startTimer', timerId: timer.id })}
        >
          Start
        </Button>
      )}
      {counts && (
        <Button
          size="sm"
          icon={RotateCcw}
          instant
          onClick={() => void dispatch({ type: 'resetTimer', timerId: timer.id })}
        >
          Reset
        </Button>
      )}
    </>
  );
}
