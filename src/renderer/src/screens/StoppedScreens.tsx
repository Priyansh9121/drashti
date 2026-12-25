import { useEffect, useState } from 'react';
import { Button } from '../ui/buttons/Button';
import { Notice } from '../ui/dialogs/Notice';
import type { DisplayInfo } from '../../../shared/screens/screens';
import { screenLabels } from '../../../shared/screens/screen-labels';
import { HALL_MAY_BE_ON, hallMayBeOn, stoppedSentence } from '../../../shared/screens/screens-summary';
import { useMode } from '../operator/top-bar/mode-store';
import { useControlsDisplay } from './controls-display';
import { connectScreens, screensAction, useScreens } from './screens-store';

/*
 * A hall screen that stopped (Session 26h). When Main gives up on one of its outputs (its window kept
 * failing; the watchdog, Session 23), the screen is black and Screens says so, but nobody looks there in
 * the middle of a sabha. So a notice rises in the window, in Pro Mode and in Simple Mode alike, naming the
 * screen, with Try again as its one primary. It stays until the screen is back or the operator closes it,
 * and comes again if the screen stops again later. It sits in the window's flow under the header, so it
 * never covers the show controls (Next, Back, the layer bar, Simple Mode's too).
 *
 * The hall's screen dark because the computer cannot tell its display from one like it that is set Not used
 * (alpha.31, display-match.ts) is said here too, with Show it there.
 */

const NONE: ReadonlySet<string> = new Set();

export function StoppedScreens() {
  // The snapshot itself (a new list from a selector would render for ever); what is stopped is worked out below.
  const snapshot = useScreens((s) => s.snapshot);
  const [closed, setClosed] = useState<ReadonlySet<string>>(NONE);
  const [failed, setFailed] = useState<Readonly<Record<string, string>>>({});
  useEffect(() => {
    connectScreens();
  }, []);
  const controls = useControlsDisplay();
  const pro = useMode((s) => s.mode) !== 'simple';
  const mayBeOn =
    snapshot && controls !== null ? hallMayBeOn(snapshot, controls) : new Map<string, DisplayInfo>();
  const stopped = [
    ...(snapshot?.status.filter((st) => st.state === 'stopped').map((st) => st.screenId) ?? []),
    ...mayBeOn.keys(),
  ];
  // A screen that is back is forgotten here, so it raises the notice again if it stops again.
  const stoppedKey = stopped.join(' ');
  const [seenKey, setSeenKey] = useState(stoppedKey);
  if (seenKey !== stoppedKey) {
    setSeenKey(stoppedKey);
    setClosed((was) => new Set([...was].filter((id) => stopped.includes(id))));
    setFailed({});
  }
  const shown = stopped.filter((id) => !closed.has(id));
  if (!snapshot || shown.length === 0) return null;
  // Two of one name (two TVs of one model) told apart, "… (2)", as Screens says it (S1-1).
  const names = screenLabels(snapshot.groups.flatMap((g) => g.screens));
  return (
    <div className="shrink-0 space-y-2 px-3 pt-2" data-testid="stopped-screens">
      {shown.map((id) => {
        const name = names.get(id) ?? 'A screen';
        const like = mayBeOn.get(id);
        const close = () => {
          setClosed((was) => new Set([...was, id]));
        };
        if (like)
          return (
            <Notice
              key={id}
              tone="danger"
              title={`The hall’s screen “${name}” is dark`}
              data-testid="hall-dark-notice"
              data-screen={id}
              onDismiss={close}
              actions={
                pro && (
                  <Button
                    variant="primary"
                    size="sm"
                    data-testid="hall-dark-show-there"
                    onClick={() =>
                      void screensAction((consent) =>
                        window.drashti.screens.setJob(like.id, 'audience', consent),
                      )
                    }
                  >
                    Show it there
                  </Button>
                )
              }
            >
              {HALL_MAY_BE_ON}
              {!pro && ' Pro Mode has a button for it here.'}
            </Notice>
          );
        return (
          <Notice
            key={id}
            tone="danger"
            title={`“${name}” has stopped`}
            data-testid="screen-stopped-notice"
            data-screen={id}
            onDismiss={close}
            actions={
              <Button
                variant="primary"
                size="sm"
                data-testid="screen-stopped-try-again"
                onClick={() => {
                  void window.drashti.screens.tryAgain(id).then((r) => {
                    if (!r.ok) setFailed((was) => ({ ...was, [id]: r.message }));
                  });
                }}
              >
                Try again
              </Button>
            }
          >
            {/* Kept failing (black), or held for the owner (QA23-HEARTBEAT-1, A): kept as it is, not answering. */}
            {stoppedSentence(
              snapshot.status.find((st) => st.screenId === id) ?? {
                screenId: id,
                state: 'stopped',
                displayId: null,
              },
            )}
            {failed[id] && <span className="block">{failed[id]}</span>}
          </Notice>
        );
      })}
    </div>
  );
}
