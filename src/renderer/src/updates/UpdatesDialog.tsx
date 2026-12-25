import { useEffect } from 'react';
import { create } from 'zustand';
import type { UpdateView } from '../../../shared/help/updates';
import { formatBytes } from '../../../shared/words/format';
import { insetCard } from '../ui/lists/cards';
import { Badge } from '../ui/drawing/Badge';
import { Button } from '../ui/buttons/Button';
import { ComingIn } from '../ui/numbers/ComingIn';
import { Dialog } from '../ui/dialogs/Dialog';
import { Download, FolderOpen, RefreshCw } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import {
  beginWork30,
  progressWork30,
  settleWork30,
  updatePhaseWork30,
  useWorkHold30,
  useWorkProps30,
} from '../operator/start/operator-work';
import { Toggle } from '../ui/buttons/Toggle';
import { useMode } from '../operator/top-bar/mode-store';
import { MoreAbout } from '../ui/panels/MoreAbout';
import { WaitWords } from '../ui/numbers/Waiting';

/*
 * Help > Check for Updates… (Session 14, Pro Mode): which version this is,
 * Check now, and for a newer release Download, then Install when Drashti
 * quits. Drashti never installs by itself and never restarts itself; Simple
 * Mode never sees this. The status bar says when one is available or waiting
 * to install.
 */

const useUpdates = create<{ view: UpdateView | null; open: boolean }>(() => ({ view: null, open: false }));

let downloadWork: string | null = null;
function observeDownload(view: UpdateView): void {
  if (!downloadWork) return;
  progressWork30(
    'update-download',
    downloadWork,
    view.progress && view.progress.total > 0 ? view.progress.done / view.progress.total : undefined,
  );
  const outcome = updatePhaseWork30(view.phase);
  if (outcome === null) return;
  settleWork30('update-download', downloadWork, outcome);
  downloadWork = null;
}
async function downloadUpdate30(): Promise<void> {
  const id = beginWork30('update-download');
  downloadWork = id;
  try {
    const result = await window.drashti.updates.download();
    if (result.ok && downloadWork === id) observeDownload(result.view);
    if (!result.ok && downloadWork === id) {
      settleWork30('update-download', id, false);
      downloadWork = null;
    }
  } catch {
    if (downloadWork === id) {
      settleWork30('update-download', id, false);
      downloadWork = null;
    }
  }
}
let connected = false;

export function connectUpdates(): void {
  if (connected) return;
  connected = true;
  window.drashti.updates.onChanged((view) => {
    observeDownload(view);
    useUpdates.setState({ view });
  });
  window.drashti.updates.onOpen(() => {
    useUpdates.setState({ open: true });
  });
  void window.drashti.updates.view().then((view) => {
    useUpdates.setState({ view });
  });
}

export const closeUpdates = () => {
  useUpdates.setState({ open: false });
};

export function UpdatesDialog() {
  const work = useWorkProps30('update-download');
  const holdOrigin = useWorkHold30('update-download');
  const open = useUpdates((s) => s.open);
  const view = useUpdates((s) => s.view);
  useEffect(() => {
    connectUpdates();
  }, []);
  if (!open || !view) return null;
  const offer = view.offer;
  return (
    <Dialog
      title="Updates"
      size="md"
      onClose={closeUpdates}
      closeLabel="Close updates"
      testId="updates-dialog"
      footer={
        <>
          <Button
            className="mr-auto"
            icon={RefreshCw}
            data-testid="updates-check"
            busy={view.phase === 'checking'}
            disabled={view.phase === 'downloading' || view.phase === 'waiting'}
            onClick={() => void window.drashti.updates.check()}
          >
            Check now
          </Button>
          <Button onClick={closeUpdates}>Close</Button>
        </>
      }
    >
      <div className="space-y-4 text-sm" data-testid="updates-body" data-phase={view.phase}>
        <p role="status">
          This is Drashti <strong data-testid="updates-current">{view.current}</strong>.{' '}
          {view.phase === 'checking' && <WaitWords>Looking for a newer one…</WaitWords>}
          {view.phase === 'up-to-date' && 'It is the newest.'}
        </p>
        {offer && view.phase !== 'up-to-date' && (
          <div {...insetCard('space-y-2')} data-testid="updates-offer">
            <p className="flex items-center gap-2">
              <Badge tone="info">New</Badge>
              <span>
                Drashti <strong>{offer.version}</strong>
                {offer.size > 0 ? ` (${formatBytes(offer.size)})` : ''}
              </span>
            </p>
            {offer.notes && (
              <p className="whitespace-pre-line text-muted" data-testid="updates-notes">
                {offer.notes}
              </p>
            )}
            {(view.phase === 'available' || holdOrigin) && (
              <Button
                variant="primary"
                icon={Download}
                data-testid="updates-download"
                {...work}
                busy={view.phase !== 'available' || work.workState === 'busy'}
                onClick={() => void downloadUpdate30()}
              >
                Download
              </Button>
            )}
            {(view.phase === 'downloading' || view.phase === 'waiting') && view.progress && (
              <div className="space-y-1" role="status">
                <span
                  className="sr-only"
                  role="progressbar"
                  aria-label="Downloading the update"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={
                    view.progress.total > 0
                      ? Math.round((100 * view.progress.done) / view.progress.total)
                      : undefined
                  }
                />
                <p className="flex items-center gap-2 text-muted">
                  <ComingIn
                    share={view.progress.total > 0 ? view.progress.done / view.progress.total : null}
                  />
                  {view.phase === 'waiting'
                    ? `Waiting: ${view.waitingFor ?? ''}. It goes on by itself afterwards.`
                    : `Downloading in the background: ${formatBytes(view.progress.done)} of ${formatBytes(view.progress.total)}.`}
                </p>
                <Button size="sm" onClick={() => void window.drashti.updates.cancel()}>
                  Stop
                </Button>
              </div>
            )}
            {view.phase === 'ready' && (
              <div className="space-y-2" data-testid="updates-ready">
                <p className="flex items-center gap-2">
                  <span className="text-accent">
                    <ComingIn done />
                  </span>
                  Downloaded and checked.
                </p>
                {view.install === 'at-quit' ? (
                  <>
                    <Toggle
                      checked={view.installOnQuit}
                      label="Install it when Drashti quits (Drashti does not start again by itself)"
                      data-testid="updates-install-on-quit"
                      onChange={(on) => void window.drashti.updates.setInstallOnQuit(on)}
                    />
                    {view.installOnQuit && (
                      <p className="text-muted">
                        Once you have quit, leave the computer on for five minutes: nothing on the screen
                        shows it installing.
                      </p>
                    )}
                  </>
                ) : (
                  <Notice tone="info">
                    This copy of Drashti is not signed with an Apple Developer ID, so the Mac cannot install
                    the update by itself. After the sabha, quit Drashti, open the downloaded file and drag
                    Drashti into Applications.
                    <Button
                      size="sm"
                      icon={FolderOpen}
                      className="mt-2"
                      onClick={() => void window.drashti.updates.showFile()}
                    >
                      Show the file
                    </Button>
                  </Notice>
                )}
              </div>
            )}
          </div>
        )}
        {view.message && (
          <p role="alert" className="text-warning-fg" data-testid="updates-message">
            {view.message}
          </p>
        )}
        <Toggle
          checked={view.autoCheck}
          label="Look for a newer version once a day (it never downloads by itself)"
          data-testid="updates-auto-check"
          onChange={(on) => void window.drashti.updates.setAutoCheck(on)}
        />
        <MoreAbout label="When it downloads and installs">
          <p>A download is gentle, and waits while the stream is on air or recording.</p>
          <p>Nothing installs until Drashti quits, and then only if you said so.</p>
          <p>A node must run the same version as this computer: it offers to update when this one has.</p>
        </MoreAbout>
      </div>
    </Dialog>
  );
}

/** The status bar's word about an update (Pro Mode): one available, or waiting to install at quit. */
export function UpdateStatus() {
  const view = useUpdates((s) => s.view);
  const simple = useMode((s) => s.mode === 'simple');
  useEffect(() => {
    connectUpdates();
  }, []);
  // Simple Mode never sees updates.
  if (simple || !view?.offer) return null;
  const text =
    view.phase === 'ready' && view.installOnQuit
      ? `Drashti ${view.offer.version} installs when Drashti quits`
      : view.phase === 'ready'
        ? `Drashti ${view.offer.version} is downloaded`
        : view.phase === 'available'
          ? `Drashti ${view.offer.version} is available`
          : null;
  if (!text) return null;
  return (
    <button
      type="button"
      data-testid="update-status"
      onClick={() => {
        useUpdates.setState({ open: true });
      }}
      className="flex min-w-0 items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-accent hover:text-fg"
    >
      <Download size={13} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{text}</span>
    </button>
  );
}
