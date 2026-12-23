import { RELAY_DEVICE_KINDS } from '../../../shared/phone-relay';
import { useState } from 'react';
import { DEVICE_KIND_LABEL, DEVICE_NAME_MAX } from '../../../shared/network';
import type { DeviceKind } from '../../../shared/network';
import type { PhoneRelayConfig, PhoneRelayOffer, PhoneRelayStatus } from '../../../shared/phone-relay';
import { REPORT_PRIVATE_ATTR } from '../../../shared/report-private';
import { useTimeOfDay } from '../render/useNow';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { Field, Select, TextInput } from '../ui/Field';
import { QrCode } from './QrCode';

export interface RelayCardProps {
  editable: boolean;
  status: PhoneRelayStatus;
  config: PhoneRelayConfig | null;
  offer: PhoneRelayOffer | null;
  busy?: boolean;
  pairingPending?: boolean;
  urgentBusy?: Partial<Record<'off' | 'cancel' | 'forget', boolean>>;
  error?: string | null;
  onConfigure: (endpoint: string) => void | Promise<void>;
  onSetOn: (on: boolean) => void | Promise<void>;
  onStartPairing: (kind: DeviceKind, name?: string) => void | Promise<void>;
  onCancelPairing: () => void | Promise<void>;
  onForget: () => void | Promise<void>;
}

const PRIVATE = { [REPORT_PRIVATE_ATTR]: '' };
const FAILED = 'The relay settings could not be changed. Try again.';
const REASONS: Record<Exclude<PhoneRelayStatus['reason'], null>, string> = {
  'not-configured': 'Add a relay address to use phones from another network.',
  'trusted-client-unavailable': 'The trusted phone client is not configured on this computer.',
  'secure-storage-unavailable': 'Secure storage is unavailable on this computer.',
  'network-off': 'Turn on the phone network to use phones from another network.',
  'connection-failed': 'Phones on this Wi-Fi still work. Check this computer’s internet connection.',
};

function statusWords(status: PhoneRelayStatus): string {
  if (!status.configured || status.state === 'not-configured')
    return 'From any network is not configured on this computer.';
  if (!status.on || status.state === 'off') return 'From any network is off.';
  if (status.state === 'connecting') return 'Connecting to the relay.';
  if (status.state === 'failed') return 'Drashti could not connect to the relay.';
  if (status.peers < 1) return 'Relay connected; waiting for a phone.';
  return `Relay connected; ${status.peers} ${status.peers === 1 ? 'phone' : 'phones'} connected.`;
}

/** Private controls are a separate mounted subtree, so entering Simple also discards their local form/modal state. */
function RelayProControls({
  status,
  config,
  offer,
  busy = false,
  pairingPending = false,
  urgentBusy = {},
  error = null,
  onConfigure,
  onSetOn,
  onStartPairing,
  onCancelPairing,
  onForget,
}: Omit<RelayCardProps, 'editable'>) {
  const [endpoint, setEndpoint] = useState(config?.endpoint ?? '');
  const [kind, setKind] = useState<(typeof RELAY_DEVICE_KINDS)[number]>('remote');
  const [name, setName] = useState('');
  const [confirmForget, setConfirmForget] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const now = useTimeOfDay(1000);
  const canPair = status.on && status.state === 'connected' && status.canEnable;
  const currentOffer =
    canPair && offer && Number.isFinite(offer.expiresAt) && offer.expiresAt > now ? offer : null;
  const failure = error ?? localError;

  const run = (action: () => void | Promise<void>, urgent = false) => {
    if (busy && !urgent) return;
    setLocalError(null);
    try {
      const pending = action();
      void Promise.resolve(pending).catch(() => {
        setLocalError(FAILED);
      });
    } catch {
      setLocalError(FAILED);
    }
  };

  return (
    <>
      {failure && (
        <p
          role="alert"
          className="rounded-md border border-danger p-2 text-sm break-words text-danger-fg"
          data-testid="relay-error"
          {...PRIVATE}
        >
          {failure}
        </p>
      )}
      <form
        className="space-y-2"
        data-testid="relay-config"
        {...PRIVATE}
        onSubmit={(event) => {
          event.preventDefault();
          const value = endpoint.trim();
          if (value !== '') run(() => onConfigure(value));
        }}
      >
        <Field label="Encrypted relay address">
          <TextInput
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            data-testid="relay-endpoint"
            {...PRIVATE}
          />
        </Field>
        <Button type="submit" disabled={busy || endpoint.trim() === ''} data-testid="relay-configure">
          Use this address
        </Button>
      </form>
      <Button
        aria-pressed={status.on}
        disabled={status.on ? urgentBusy.off : busy || !status.canEnable}
        data-testid="relay-onoff"
        wrap
        onClick={() => run(() => onSetOn(!status.on), status.on)}
      >
        {status.on ? 'Turn off from any network' : 'Turn on from any network'}
      </Button>
      {currentOffer ? (
        <div className="flex flex-wrap items-start gap-4" data-testid="relay-offer" {...PRIVATE}>
          <div
            className="shrink-0 rounded-md bg-white p-2"
            style={{ forcedColorAdjust: 'none' }}
            {...PRIVATE}
          >
            <QrCode text={currentOffer.url} label="QR code to pair a phone from any network" />
          </div>
          <div className="min-w-0 flex-1 basis-40 space-y-2">
            <p className="text-sm font-medium break-words text-fg" {...PRIVATE}>
              {currentOffer.name}
            </p>
            <p className="text-sm text-muted">Works once, for two minutes.</p>
            <Button
              disabled={urgentBusy.cancel}
              data-testid="relay-cancel-pairing"
              onClick={() => run(onCancelPairing, true)}
            >
              Cancel pairing
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-2"
          {...PRIVATE}
          onSubmit={(event) => {
            event.preventDefault();
            if (canPair) run(() => onStartPairing(kind, name.trim() || undefined));
          }}
        >
          <Field label="Device type">
            <Select
              value={kind}
              disabled={busy || !canPair}
              data-testid="relay-kind"
              onChange={(event) => {
                const selected = RELAY_DEVICE_KINDS.find((value) => value === event.target.value);
                if (selected) setKind(selected);
              }}
            >
              {RELAY_DEVICE_KINDS.map((value) => (
                <option key={value} value={value}>
                  {DEVICE_KIND_LABEL[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Name (optional)">
            <TextInput
              value={name}
              maxLength={DEVICE_NAME_MAX}
              disabled={busy || !canPair}
              autoComplete="off"
              data-testid="relay-pair-name"
              {...PRIVATE}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Button type="submit" disabled={busy || !canPair} data-testid="relay-pair">
            Pair from any network
          </Button>
        </form>
      )}
      {pairingPending && !currentOffer && (
        <Button
          disabled={urgentBusy.cancel}
          data-testid="relay-cancel-pairing"
          onClick={() => run(onCancelPairing, true)}
        >
          Cancel pairing
        </Button>
      )}
      <Button
        variant="ghost"
        disabled={urgentBusy.forget}
        data-testid="relay-forget"
        wrap
        onClick={() => setConfirmForget(true)}
      >
        Forget relay on this computer…
      </Button>
      {confirmForget && (
        <ConfirmDialog
          title="Forget relay on this computer?"
          confirmLabel="Forget relay"
          testId="relay-forget-confirm"
          onCancel={() => setConfirmForget(false)}
          onConfirm={() => {
            setConfirmForget(false);
            run(onForget, true);
          }}
        >
          <p>
            Paired phones from other networks will need to pair again. This computer forgets its relay setup.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

/** Props-only Phones view. Main owns actual operator/Pro authorization and every relay mutation. */
export function RelayCard({ editable, ...props }: RelayCardProps) {
  const reason = props.status.reason === null ? null : REASONS[props.status.reason];
  return (
    <section aria-label="From any network" data-testid="relay-card" className="space-y-3">
      <h3 aria-label="From any network" className="text-2xs font-bold tracking-wider text-heading uppercase">
        From any network
      </h3>
      <p role="status" data-testid="relay-status" className="text-sm text-muted">
        {statusWords(props.status)}
      </p>
      {reason && <p className="text-sm text-muted">{reason}</p>}
      {editable && <RelayProControls key={props.config?.endpoint ?? ''} {...props} />}
    </section>
  );
}
