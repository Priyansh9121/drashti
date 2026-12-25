import { useEffect } from 'react';
import { Button } from '../ui/buttons/Button';
import { AlertTriangle } from '../ui/drawing/icons';
import { connectBackups, useBackups } from './backups-store';

/**
 * The status bar's warning: a scheduled backup skipped or stopped (both modes), or (alpha.15) one that finished
 * without some original documents, until read.
 */
export function BackupWarning() {
  const warning = useBackups((s) => s.view?.warning ?? null);
  // Backing up again would not bring back an original left out of a finished backup: only OK, then.
  const finished = useBackups((s) => s.view?.last?.outcome === 'done');
  useEffect(() => {
    connectBackups();
  }, []);
  if (!warning) return null;
  return (
    <span
      data-testid="backup-warning"
      className="flex min-w-0 items-center gap-1.5 rounded-sm bg-warning-bg px-1.5 py-0.5 text-warning-fg"
    >
      <AlertTriangle size={13} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{warning}</span>
      {/* Its next step, the one primary of the warning (Session 26g). */}
      {!finished && (
        <Button
          variant="primary"
          size="sm"
          data-testid="backup-now"
          onClick={() => void window.drashti.backups.runNow()}
        >
          Back up now
        </Button>
      )}
      <button
        type="button"
        aria-label="Dismiss the backup warning"
        className="shrink-0 rounded-sm underline"
        onClick={() => void window.drashti.backups.dismiss()}
      >
        OK
      </button>
    </span>
  );
}
