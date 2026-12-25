import { useLayoutEffect, useRef, useState } from 'react';
import { Words31 } from '../ui/movement/Answers31';
import type { OscStatus } from '../../../shared/controls/osc';
import { Button } from '../ui/buttons/Button';
import { Dialog } from '../ui/dialogs/Dialog';
import { Field, Textarea, TextInput } from '../ui/panels/Field';
import { Notice } from '../ui/dialogs/Notice';
import { Loading } from '../ui/panels/States';
import { Toggle } from '../ui/buttons/Toggle';
import { Tooltip } from '../ui/panels/Tooltip';
import { cx } from '../ui/drawing/cx';
import { useMode } from '../operator/top-bar/mode-store';
import { closeOsc, openOsc, saveOsc, useOsc } from './osc-store';
import { MoreAbout } from '../ui/panels/MoreAbout';
import { Waiting } from '../ui/numbers/Waiting';

/**
 * Keep the enabled door visible even with OSC control's section folded away, in either mode. Drawn as the states
 * beside it are, as the network's badge is (alpha.28 UI pass, P1: audit topbar T5; a 28 px ghost button in sentence
 * case until then, read as neither a state nor a button): 22 px, its words in capitals, in a 24 px target that answers
 * the pointer and a press, with a tooltip saying what it opens.
 */
export function OscBadge() {
  const status = useOsc((s) => s.status);
  if (!status?.settings.enabled) return null;
  const listening = status.state === 'listening';
  return (
    <Tooltip content="OSC: opens its settings" side="bottom">
      <button
        type="button"
        data-testid="osc-badge"
        // It answers the pointer and a press on its badge (operator/top-bar/layout-topbar.css).
        data-bar-answer={listening ? 'badge' : 'badge-warning'}
        onClick={openOsc}
        className="inline-flex min-h-6 shrink-0 items-center rounded-sm"
      >
        <span
          className={cx(
            'inline-flex items-center rounded-sm border px-1.5 text-2xs leading-5 font-bold tracking-wide whitespace-nowrap uppercase',
            listening
              ? 'border-accent/60 bg-panel-2 text-fg'
              : 'border-warning/60 bg-warning-bg text-warning-fg',
          )}
        >
          {listening ? 'OSC on' : 'OSC needs attention'}
        </span>
      </button>
    </Tooltip>
  );
}

export function OscControl() {
  const { open, status, error } = useOsc();
  const pro = useMode((s) => s.mode === 'pro');
  if (!open) return null;
  if (!status)
    return (
      <Dialog title="OSC control" onClose={closeOsc} closeLabel="Close OSC" testId="osc-dialog">
        {/* The shared Loading (ui29 audit TL12), at once: the wait is for the main process. */}
        {error ? <Notice tone="danger">{error}</Notice> : <Loading immediate label="Loading OSC settings…" />}
      </Dialog>
    );
  return <OscDialog key={pro ? 'pro' : 'simple'} status={status} error={error} pro={pro} />;
}

function OscDialog({ status, error, pro }: { status: OscStatus; error: string | null; pro: boolean }) {
  const [enabled, setEnabled] = useState(status.settings.enabled);
  const [port, setPort] = useState(String(status.settings.port));
  const [senders, setSenders] = useState(status.settings.senders.join('\n'));
  const [busy, setBusy] = useState(false);
  const onSwitch = useRef<HTMLButtonElement>(null);
  const turnsOff = useRef(false);
  // Turned off, the key that did it goes: the keyboard to the switch that turns it on again.
  useLayoutEffect(() => {
    if (!busy && turnsOff.current && !status.settings.enabled) onSwitch.current?.focus();
  }, [busy, status.settings.enabled]);
  const save = async (off = false) => {
    turnsOff.current = off;
    setBusy(true);
    await saveOsc(
      off
        ? { ...status.settings, enabled: false }
        : {
            enabled,
            port: Number(port),
            senders: senders
              .split(/[\n,]+/u)
              .map((a) => a.trim())
              .filter(Boolean),
          },
    );
    if (off) setEnabled(false);
    setBusy(false);
  };
  return (
    <Dialog
      title="OSC control"
      subtitle="Let a sound or lighting console run the show over the local network."
      size="md"
      onClose={closeOsc}
      testId="osc-dialog"
      closeLabel="Close OSC"
      bodyClassName="space-y-4"
      // Its Save and Turn off in the footer, as most dialogs' (ui29 audit TL12): Turn off first, Save, the main
      // action, last (ui/dialog-footers.test.ts).
      footer={
        <>
          {status.settings.enabled && (
            <Button
              variant="secondary"
              onClick={() => {
                void save(true);
              }}
              busy={busy}
              disabled={!pro}
              data-testid="osc-off"
            >
              Turn OSC off
            </Button>
          )}
          <Button
            variant="primary"
            onClick={() => {
              void save();
            }}
            busy={busy}
            disabled={!pro}
            data-testid="osc-save"
          >
            Save OSC settings
          </Button>
        </>
      }
    >
      {!pro && <Notice tone="warning">Set up OSC in Pro Mode on this computer.</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
      {status.message && <Notice tone="warning">{status.message}</Notice>}
      <p role="status" className="text-sm" data-testid="osc-state">
        {status.state === 'starting' && <Waiting kind="joining" className="mr-1.5" />}
        <Words31>
          {status.state === 'listening'
            ? 'Listening for listed senders'
            : status.state === 'failed'
              ? 'Could not listen'
              : status.state === 'starting'
                ? 'Starting…'
                : 'OSC is off'}
        </Words31>
      </p>
      <Toggle
        ref={onSwitch}
        label="Enable OSC control"
        checked={enabled}
        onChange={setEnabled}
        disabled={!pro || busy}
        data-testid="osc-enabled"
      />
      <Field label="UDP port" hint="9000 unless your console uses another port; 1024 to 65535.">
        <TextInput
          inputMode="numeric"
          value={port}
          onChange={(e) => setPort(e.target.value)}
          disabled={!pro || busy}
          data-testid="osc-port"
        />
      </Field>
      <Field
        label="Allowed sender addresses"
        hint="One local IPv4 address per line. 127.0.0.1 means this computer. No names or address ranges."
      >
        <Textarea
          rows={3}
          value={senders}
          onChange={(e) => setSenders(e.target.value)}
          disabled={!pro || busy}
          data-testid="osc-senders"
        />
      </Field>
      <MoreAbout label="Keeping it safe">
        <p>OSC has no password: use the mandir’s own network, and list only the senders you trust.</p>
        <p>Nothing listens until it is turned on here and saved.</p>
        <p>The API guide lists the /drashti/ addresses. Drashti sends no replies.</p>
        <p>In Simple Mode a sender can do only what Simple Mode does.</p>
      </MoreAbout>
      <p className="text-xs text-muted" data-testid="osc-counts">
        {status.actions} actions run · {status.dropped} packets or actions refused · {status.pending} waiting
      </p>
    </Dialog>
  );
}
