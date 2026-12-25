import { useEffect, useState } from 'react';
import { type AccessView, LOCK_REASON_TEXT } from '../../../shared/access/access';
import { type AppInfo, describeAppInfo } from '../../../shared/help/app-info';
import { Button } from '../ui/buttons/Button';
import { LockCard } from './LockCard';
import { LOCK_REASON_TITLE } from './lock-titles';

/*
 * The operator window while this computer is not let in (Session 54): only in a self-test, which shows its own
 * placeholder content on the screens and never unlocks the controls. What Drashti is (the version line the self-test
 * reads, as the status bar's), and Quit.
 */
export function LockedHere({ view }: { view: AccessView }) {
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    void window.drashti.app.getInfo().then(setInfo);
  }, []);
  return (
    <LockCard
      mood="still"
      title={LOCK_REASON_TITLE['self-test'] ?? ''}
      data-testid="access-locked-here"
      data-reason={view.reason ?? ''}
      foot={
        <Button size="lg" onClick={() => void window.drashti.access.quit()}>
          Quit Drashti
        </Button>
      }
    >
      <p className="text-base">
        {view.reason ? LOCK_REASON_TEXT[view.reason] : 'This computer is not let in yet.'}
      </p>
      <p data-testid="app-info" className="text-sm text-faint">
        {info ? describeAppInfo(info) : ''}
      </p>
    </LockCard>
  );
}
