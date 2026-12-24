import { READY_CANNOT_CHECK, type ReadyLine } from '../../../shared/ready';
import { relinkMedia } from '../library/import-store';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { AlertTriangle, CircleCheck } from '../ui/icons';
import { ConsoleIcon30 } from '../ui/ConsoleButtonPaint30';
import { cx } from '../ui/cx';
import { ReadySlip } from './ReadySlip';
import { checkReady, closeReady, useReady } from './ready-store';

/*
 * Ready? (Session 55, Part 8, H): each line green (nothing to do) or amber, with what to do; Test sound on the sound
 * line (the Setup wizard's test tone, to the chosen output) and Find missing media… on the files line; what it cannot
 * check, under them. The lines are printed on a paper slip (ReadySlip.tsx).
 */

async function testSound(): Promise<void> {
  try {
    const status = await window.drashti.audio.getOutput();
    await window.drashti.setup.testTone(status.chosen);
  } catch {
    // Nothing to say: the line itself says where sound goes.
  }
}

function Line({ line, missing }: { line: ReadyLine; missing: string[] }) {
  const Icon = line.ok ? CircleCheck : AlertTriangle;
  return (
    <li
      className={cx(
        'flex gap-3 px-3',
        // What needs a look stands in a box, and first; the rest is a plain list (alpha.31: eight boxes alike hid the two).
        line.ok ? 'py-1' : 'py-2',
      )}
      data-slip-line=""
      data-slip-look={line.ok ? undefined : ''}
      data-testid={`ready-${line.id}`}
      data-ready={line.ok ? 'green' : 'amber'}
      data-unknown={line.unknown === true ? 'true' : undefined}
    >
      <span data-slip-ink="" className="mt-0.5 shrink-0">
        <ConsoleIcon30 icon={Icon} size={18} className={line.ok ? 'text-success' : undefined} />
      </span>
      <div data-slip-ink="" className="min-w-0 flex-1">
        {/* Each part its own box (P0's Ek/Rekha fit sweep: a wrapped inline span's box spans both lines and meets the
            title's), so the said words wrap on their own. */}
        <p className="flex flex-wrap gap-x-1 text-sm">
          <span className="font-bold">
            {line.title}
            <span aria-hidden="true">:</span>
            <span className="sr-only">{line.ok ? ': ready. ' : ': look at this. '}</span>
          </span>
          <span data-testid={`ready-${line.id}-said`}>{line.said}</span>
        </p>
        {line.todo !== null && (
          <p className="mt-0.5 text-sm font-medium" data-testid={`ready-${line.id}-todo`}>
            {line.todo}
          </p>
        )}
      </div>
      {line.id === 'sound' && (
        <Button size="sm" variant="secondary" onClick={() => void testSound()} data-testid="ready-test-sound">
          Test sound
        </Button>
      )}
      {line.id === 'files' && !line.ok && missing.length > 0 && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            closeReady();
            void relinkMedia(missing);
          }}
          data-testid="ready-find-missing"
        >
          Find missing media…
        </Button>
      )}
    </li>
  );
}

export function ReadyDialog() {
  const open = useReady((s) => s.open);
  const busy = useReady((s) => s.busy);
  const report = useReady((s) => s.report);
  const failed = useReady((s) => s.failed);
  if (!open) return null;
  const lines = report?.lines ?? [];
  const look = lines.filter((l) => !l.ok);
  const amber = look.length;
  return (
    <Dialog
      title="Ready?"
      subtitle={
        report === null
          ? busy
            ? 'Checking…'
            : null
          : amber === 0
            ? 'Everything Drashti can check is ready.'
            : `${String(amber)} ${amber === 1 ? 'thing' : 'things'} to look at before the sabha.`
      }
      onClose={closeReady}
      size="md"
      bodyFocusable
      testId="ready-dialog"
      footer={
        <>
          <Button onClick={closeReady}>Close</Button>
          <Button
            // The thing to do once what is named has been put right.
            variant={amber > 0 ? 'primary' : 'secondary'}
            // Only said to be off while it checks: disabled, it lost the keyboard.
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) void checkReady();
            }}
            waits={busy}
            data-testid="ready-again"
          >
            {busy ? 'Checking…' : 'Check again'}
          </Button>
        </>
      }
    >
      <div aria-live="polite" aria-busy={busy}>
        {failed && (
          <p className="text-sm text-danger-fg" data-testid="ready-failed">
            Drashti could not check just now. Press Check again.
          </p>
        )}
        {report !== null && (
          <ReadySlip at={report.at} good={lines.length - amber} all={lines.length}>
            <ul className="flex flex-col gap-1.5" data-testid="ready-lines">
              {[...look, ...lines.filter((l) => l.ok)].map((line) => (
                <Line key={line.id} line={line} missing={report.missingMediaIds} />
              ))}
            </ul>
          </ReadySlip>
        )}
      </div>
      <div className="mt-3 text-sm text-muted" data-testid="ready-cannot-check">
        <p className="font-medium text-fg">What Ready? can’t check</p>
        <ul className="mt-1 list-disc pl-5">
          {READY_CANNOT_CHECK.map((words) => (
            <li key={words}>{words}</li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
