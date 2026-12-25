import { HumanDate30 } from '../ui/numbers/HumanDate';
import { useState } from 'react';
import type { BackupSchedule, ScheduledBackupsView } from '../../../shared/library/backups';
import { BACKUP_KEEP_MAX, SCHEDULED_FOLDER } from '../../../shared/library/backups';
import { formatBytes } from '../../../shared/words/format';
import { useTimeOfDay } from '../render/timer/useNow';
import { Badge } from '../ui/drawing/Badge';
import { Button } from '../ui/buttons/Button';
import { DaysPicker } from '../ui/dialogs/DaysPicker';
import { Dialog } from '../ui/dialogs/Dialog';
import { Field, NumberInput, TextInput } from '../ui/panels/Field';
import { AlertTriangle, FolderOpen } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { Progress } from '../ui/numbers/Progress';
import { TimeLeft } from '../ui/numbers/TimeLeft';
import { Waiting } from '../ui/numbers/Waiting';
import { Checkbox, Toggle } from '../ui/buttons/Toggle';
import { closeBackups } from './backups-store';
import { MoreAbout } from '../ui/panels/MoreAbout';
import { TimeInput } from '../ui/numbers/TimeInput';

/*
 * File > Scheduled Backups… (Session 14): where they go, on which days and
 * when, how many are kept and whether the media goes too; how the last one
 * went and when the next is. Anyone in Pro Mode can look and change them.
 */

function Status({ view, now }: { view: ScheduledBackupsView; now: number }) {
  const last = view.last;
  // A finished one that left original documents out (alpha.15) is a warning too.
  const leftOut = last?.outcome === 'done' ? last.leftOut : undefined;
  const warn = last !== null && (last.outcome !== 'done' || leftOut !== undefined);
  return (
    <div className="space-y-2 text-sm" data-testid="backups-status">
      {view.state === 'running' && (
        <div className="space-y-1" role="status">
          <p>
            <Waiting
              kind="long"
              className="mr-1.5"
              done={
                view.progress && view.progress.total > 0
                  ? view.progress.done / view.progress.total
                  : undefined
              }
            />
            Backing up now
            {view.progress && view.progress.total > 0
              ? `: ${formatBytes(view.progress.done)} of ${formatBytes(view.progress.total)} of media`
              : '…'}
          </p>
          {view.progress && view.progress.total > 0 && (
            <>
              <Progress value={view.progress.done / view.progress.total} label="Backing up" />
              <TimeLeft done={view.progress.done / view.progress.total} />
            </>
          )}
        </div>
      )}
      {view.state === 'waiting' && view.waitingFor && (
        <Notice tone="info">Waiting: {view.waitingFor}. It goes on by itself afterwards.</Notice>
      )}
      {last && (
        <p data-testid="backups-last" className={warn ? 'text-warning-fg' : 'text-muted'}>
          {warn && <AlertTriangle size={14} aria-hidden="true" className="mr-1 inline" />}
          Last: <HumanDate30 value={last.at} now={now} showTime />,{' '}
          {last.outcome === 'done' ? 'backed up' : last.outcome === 'skipped' ? 'skipped' : 'stopped'}{' '}
          {last.message}
          {last.outcome === 'done' && last.files !== undefined
            ? ` ${String(last.copied ?? 0)} of ${String(last.files)} media files were new.`
            : ''}
          {leftOut ? ` ${leftOut}` : ''}
        </p>
      )}
      {last?.older && (
        <p data-testid="backups-older" className="text-warning-fg">
          <AlertTriangle size={14} aria-hidden="true" className="mr-1 inline" />
          {last.older}
        </p>
      )}
      {view.nextAt !== null && (
        <p data-testid="backups-next" className="text-muted">
          Next: <HumanDate30 value={view.nextAt} now={now} showTime />
        </p>
      )}
    </div>
  );
}

export function BackupsForm({ view }: { view: ScheduledBackupsView }) {
  const [f, setF] = useState<BackupSchedule>(view.schedule);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const now = useTimeOfDay(30_000) + view.offsetMs;
  const set = (patch: Partial<BackupSchedule>) => {
    setF((was) => ({ ...was, ...patch }));
    setProblem(null);
    setSaved(false);
  };
  const save = async () => {
    const result = await window.drashti.backups.save(f);
    if (result.ok) setSaved(true);
    else setProblem(result.message);
  };
  return (
    <Dialog
      title="Scheduled backups"
      subtitle="A copy of the whole library, made by itself on the days you choose."
      size="md"
      note={view.schedule.folder === null && 'Choose a folder and press Save first.'}
      onClose={closeBackups}
      closeLabel="Close scheduled backups"
      testId="backups-dialog"
      footer={
        <>
          <Button
            className="mr-auto"
            data-testid="backups-run-now"
            busy={view.state !== 'idle'}
            disabled={view.schedule.folder === null}
            onClick={() => {
              void window.drashti.backups.runNow().then((r) => {
                if (!r.ok) setProblem(r.message);
              });
            }}
          >
            Back up now
          </Button>
          <Button onClick={closeBackups}>Close</Button>
          <Button variant="primary" type="submit" form="backups-form" data-testid="backups-save">
            Save
          </Button>
        </>
      }
    >
      <form
        id="backups-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="flex items-center gap-3">
          <Toggle
            checked={f.enabled}
            label="Back up by itself"
            data-testid="backups-enabled"
            onChange={(on) => set({ enabled: on })}
          />
          {view.schedule.enabled ? <Badge tone="success">On</Badge> : <Badge>Off</Badge>}
        </div>
        <Field
          label="Into this folder (a USB stick or another drive is best)"
          hint={`Drashti makes a folder “${SCHEDULED_FOLDER}” there, and only ever removes backups it made in it.`}
        >
          <div className="flex gap-2">
            <TextInput
              readOnly
              value={f.folder ?? 'None chosen yet'}
              className="flex-1"
              data-testid="backups-folder"
            />
            <Button
              type="button"
              icon={FolderOpen}
              data-testid="backups-choose"
              onClick={() => {
                void window.drashti.backups.pickFolder().then((r) => {
                  if (!r.ok) setProblem(r.message);
                  else if (r.folder) set({ folder: r.folder });
                });
              }}
            >
              Choose…
            </Button>
          </div>
        </Field>
        <fieldset className="space-y-2">
          <legend className="d-label">Every week on</legend>
          <DaysPicker days={f.days} onChange={(days) => set({ days })} />
        </fieldset>
        <div className="flex flex-wrap gap-4">
          <Field label="At (this computer’s clock)">
            <TimeInput data-testid="backups-time" value={f.time} onChange={(time) => set({ time })} />
          </Field>
          <Field label="Keep the last">
            <NumberInput
              data-testid="backups-keep"
              unit="backups"
              min={1}
              max={BACKUP_KEEP_MAX}
              value={f.keep}
              onChange={(e) => set({ keep: Math.round(Number(e.target.value) || 1) })}
            />
          </Field>
        </div>
        <Checkbox
          label="Pictures, videos and sounds too (each is copied once, then only what is new)"
          checked={f.media}
          onChange={(e) => set({ media: e.target.checked })}
        />
        <Status view={view} now={now} />
        <MoreAbout label="When it runs, and how to bring one back">
          <p>It runs in the background, gently, and waits while the stream is on air or recording.</p>
          <p>If the drive is not plugged in at the time, that backup is skipped and a card says so.</p>
          <p>A backup missed while Drashti was closed is not made later: press Back up now.</p>
          <p>To bring one back, choose File › Restore Library…</p>
        </MoreAbout>
        {problem && (
          <p role="alert" className="text-sm text-danger-fg" data-testid="backups-problem">
            {problem}
          </p>
        )}
        {saved && <Notice tone="success">Saved.</Notice>}
      </form>
    </Dialog>
  );
}
