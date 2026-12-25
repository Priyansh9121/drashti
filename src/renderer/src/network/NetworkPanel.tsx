import { Words31 } from '../ui/movement/Answers31';
import { GlideDetails30 } from '../ui/movement/GlideDetails';
import { humanDate30 } from '../ui/numbers/human-date';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  DEVICE_KIND_HELP,
  DEVICE_KIND_LABEL,
  DEVICE_KINDS,
  type DeviceInfo,
  type DeviceKind,
  type NetworkStatus,
  type SecureAddressView,
} from '../../../shared/phones/network';
import { DialogAsk } from '../help/WhatIsThis';
import { Badge } from '../ui/drawing/Badge';
import { Button } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { ConfirmDialog, Dialog } from '../ui/dialogs/Dialog';
import { Faces } from '../ui/drawing/Faces';
import { Field, NumberInput, TextInput } from '../ui/panels/Field';
import { MessageSquare, Pencil, Smartphone, TabletSmartphone, Trash2 } from '../ui/drawing/icons';
import type { Icon } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { SectionTitle } from '../ui/panels/Panel';
import { Toggle } from '../ui/buttons/Toggle';
import { useTimeOfDay } from '../render/timer/useNow';
import { closeNetwork, networkAction, useNetwork } from './network-store';
import { ChatInviteSection } from '../chat/ChatInvite';
import { CodeShown } from '../ui/numbers/CodeBoxes';
import { QR_CARD31, QrCode } from './QrCode';
import { WifiJoinCard } from './WifiJoinCard';
import { notUsed, notUsedDevices } from './not-used';
import { useMode } from '../operator/top-bar/mode-store';
import { REPORT_PRIVATE_ATTR } from '../../../shared/help/report-private';
import { MoreAbout } from '../ui/panels/MoreAbout';

/*
 * The local network's panel (Pro Mode): on or off, the address a phone
 * opens, pairing a device with a QR code or a code to type, and the paired
 * devices (renamed, removed). A sheet on the right, like Screens and Stream.
 */

const KIND_ICON: Record<DeviceKind, Icon> = {
  remote: Smartphone,
  stage: TabletSmartphone,
  chat: MessageSquare,
};

/** "just now", "5 min ago", "3 h ago", or the date. */
export function seenWords(iso: string | null, now: number): string {
  if (!iso) return 'Not seen yet';
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 60_000) return 'Seen just now';
  if (ms < 3_600_000) return `Seen ${Math.floor(ms / 60_000)} min ago`;
  if (ms < 86_400_000) return `Seen ${Math.floor(ms / 3_600_000)} h ago`;
  return `Seen ${humanDate30(iso, now).label}`;
}

/** Phones reach Drashti over plain HTTP (security NET-1, disclosed in docs/admin-guide.md and the manual). */
const NOT_ENCRYPTED =
  'Phones connect without encryption. Pair them only on a Wi-Fi that visitors do not join.';
/** alpha.28: with the secure address on, what still goes without encryption (the Chat QR's, the move period's). */
export const SECURE_ON =
  'Remote and Stage phones paired now connect securely. Chat QR phones, and phones paired before alpha.28, connect without encryption: keep them on a Wi-Fi that visitors do not join.';

/** This computer moved to another network while Phones listened (alpha.28): codes shown before name its old address. */
export const MOVED = 'This computer moved to another network: scan the new code.';
/** Its address is an iPhone's Personal Hotspot's (172.20.10.x): a phone on another Wi-Fi cannot reach it. */
export const HOTSPOT = 'This computer is on a phone’s hotspot: phones must join that same hotspot.';

/** A kind's help after "device:", its first letter small (Pro Mode, PowerPoint and PDF keep their capitals). */
const firstLower = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;

export function OnOff({ status }: { status: NetworkStatus }) {
  const notEncryptedId = useId();
  const listening = status.state === 'listening';
  // alpha.28: while a Remote or Stage pairing will be secure (its address opens at the first one), the secure lines
  // are there from the moment Phones listens: nothing above a new pairing code grows as the address opens (the
  // browser's scroll anchoring would then move the code from where Phones brought it).
  const secureState = status.secure?.state;
  const secureLines =
    listening && (secureState === 'waiting' || secureState === 'starting' || secureState === 'on');
  const firstHost = /^https?:\/\/([^/:]+)/u.exec(status.addresses[0] ?? '')?.[1];
  const secureAddress =
    status.secure?.address ??
    (secureLines && status.secure && firstHost ? `https://${firstHost}:${String(status.secure.port)}` : null);
  return (
    <section className="space-y-3">
      <Toggle
        size="lg"
        checked={status.on}
        label="Let paired phones and tablets connect"
        onChange={(on) => void networkAction(() => window.drashti.network.setOn(on))}
        describedBy={notEncryptedId}
        data-testid="network-switch"
      />
      <div className="text-sm" data-testid="network-state" aria-live="polite">
        {!status.on && <p className="text-muted">Off. Nothing on the network can reach Drashti.</p>}
        {status.state === 'starting' && (
          <p className="text-muted">
            <Words31>Starting…</Words31>
          </p>
        )}
        {listening && (
          <div className="space-y-1">
            <p className="text-fg">On. On a phone connected to this computer’s Wi-Fi, open:</p>
            <ul className="space-y-0.5" data-testid="network-addresses">
              {[
                ...(secureAddress ? [secureAddress] : []),
                ...status.addresses,
                ...(status.localName ? [status.localName] : []),
              ].map((a) => (
                <li key={a} className="font-mono text-sm text-fg select-all">
                  {a}
                </li>
              ))}
              {status.addresses.length === 0 && (
                <li className="text-warning-fg">This computer is not on a network now.</li>
              )}
            </ul>
            {/* Which network this computer is on now (alpha.28, the owner's 11 Dec "says unreachable"): it follows a
                move while Phones listens, and the codes below are drawn again at the new address. */}
            {status.here?.address && (
              <p className="text-fg" data-testid="network-here">
                {`This computer is at ${status.here.address} now.`}
              </p>
            )}
            {status.localName && (
              <p className="text-xs text-faint">
                The name ending “.local” keeps working if the number changes, but not every phone knows it.
              </p>
            )}
          </div>
        )}
      </div>
      {status.state === 'failed' && status.message && <Notice tone="warning">{status.message}</Notice>}
      {listening && status.here?.moved && (
        <Notice tone="warning" data-testid="network-moved">
          {MOVED}
        </Notice>
      )}
      {listening && status.here?.hotspot && (
        <Notice tone="info" role="status" data-testid="network-hotspot">
          {HOTSPOT}
        </Notice>
      )}
      {/* Security NET-1 (alpha.27, option D; the words are the owner's to confirm): always there, on or
          off, and said with the switch. Not a live region: the state line above is the one that changes. */}
      <Notice tone="info" role="none" data-testid="network-not-encrypted">
        <span id={notEncryptedId}>{secureLines ? SECURE_ON : NOT_ENCRYPTED}</span>
      </Notice>
      {listening && (status.secure?.state === 'unavailable' || status.secure?.state === 'failed') && (
        <Notice tone="warning" data-testid="network-secure-problem">
          {status.secure.message ??
            'Drashti’s secure address is not open: Remote and Stage phones pair on the plain address.'}
        </Notice>
      )}
    </section>
  );
}

/** Which port Phones listens on: seldom touched, so behind its own line at the foot (alpha.31). */
function Port({ status }: { status: NetworkStatus }) {
  const [port, setPort] = useState(String(status.port));
  return (
    <MoreAbout label="Change the port">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void networkAction(() => window.drashti.network.setPort(Number(port)));
        }}
      >
        <Field label="Port" hint="1024 to 65535; paired phones need pairing again after a change.">
          {/* Use this port beside its field, centred on it (alpha.27, ui-dialogs11: on the form's foot it sat beside the
              hint, 20 px below the field). */}
          <div className="flex items-center gap-2">
            <NumberInput
              min={1024}
              max={65535}
              value={port}
              onChange={(e) => setPort(e.target.value)}
              data-testid="network-port"
            />
            <Button type="submit" disabled={Number(port) === status.port}>
              Use this port
            </Button>
          </div>
        </Field>
      </form>
    </MoreAbout>
  );
}

/**
 * alpha.28: under a secure pairing QR, closed to one line (a phone needs it once). Open, the trust guide's QR, before
 * the pairing QR, and the code to compare in the phone's settings. The guide is on the plain address and never holds
 * a pairing code. Its QR has its own test id, so the pairing QR stays the offer's one "qr-code".
 */
function FirstTime({ secure, trustUrl }: { secure: SecureAddressView; trustUrl: string }) {
  return (
    <GlideDetails30 className="border-t border-line pt-3 text-sm" data-testid="pairing-first-time">
      <summary className="cursor-pointer font-medium text-fg">First time on this phone?</summary>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <QrCode text={trustUrl} label="QR code for Drashti’s trust guide" testId="trust-qr-code" />
        <div className="min-w-0 space-y-1">
          <p className="text-muted">
            Scan this first: it shows how to get Drashti’s certificate and trust it. Then scan the pairing QR
            code.
          </p>
          <p className="text-muted">
            In the phone’s settings, “{secure.authority ?? 'Drashti phones'}” must have a SHA-256 fingerprint
            starting:
          </p>
          <p className="font-mono break-all text-fg select-all" data-testid="secure-fingerprint">
            {secure.fingerprint}
          </p>
        </div>
      </div>
    </GlideDetails30>
  );
}

function Pairing({ status }: { status: NetworkStatus }) {
  const now = useTimeOfDay(1000);
  const [name, setName] = useState('');
  const offer = status.pairing;
  const secure = status.secure;
  // A new code comes into view whole, under step 1's Wi-Fi QR too, by the least scroll, at once (never smoothly, so
  // reduced motion is kept), and in the same frame as it shows; one already whole is left where it is, and the
  // keyboard stays where it was (alpha.27). Only a code that comes while Phones is open: one already standing as it
  // opens is left where it is, so step 1 shows first (the Wi-Fi card reads its QR a moment later, and would push a
  // code scrolled to at once back under the fold; the owner's ruling B).
  const offerRef = useRef<HTMLElement>(null);
  const code = offer?.code;
  const seen = useRef(code);
  useLayoutEffect(() => {
    if (code && code !== seen.current)
      offerRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    seen.current = code;
  }, [code]);
  if (status.state !== 'listening')
    return (
      <section className="space-y-2">
        <SectionTitle>2. Pair a device</SectionTitle>
        <p className="text-sm text-muted">Turn on “Let paired phones and tablets connect” first.</p>
      </section>
    );
  if (offer) {
    const left = Math.max(0, Math.ceil((offer.expiresAt - now) / 1000));
    return (
      <section ref={offerRef} className="space-y-3" data-testid="pairing-offer">
        <SectionTitle>2. Pair “{offer.name}”</SectionTitle>
        <div {...QR_CARD31}>
          <QrCode text={offer.url} label={`QR code that pairs a ${DEVICE_KIND_LABEL[offer.kind]} device`} />
          <div className="min-w-0 space-y-2">
            <p className="text-sm text-muted">
              Scan it with the phone’s camera, or open the address above and type:
            </p>
            <CodeShown
              code={offer.code}
              className="h-12 max-w-72! text-3xl font-bold text-fg"
              data-testid="pairing-code"
              {...{ [REPORT_PRIVATE_ATTR]: '' }}
            />
            <p className="text-xs text-muted" aria-live="off">
              Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}. It becomes a{' '}
              {DEVICE_KIND_LABEL[offer.kind]} device: {firstLower(DEVICE_KIND_HELP[offer.kind])}
            </p>
            <Button
              data-tilt-still31=""
              onClick={() => void networkAction(() => window.drashti.network.cancelPairing())}
            >
              Cancel
            </Button>
          </div>
        </div>
        {secure?.state === 'on' && secure.trustUrl && offer.url.startsWith('https:') && (
          <FirstTime secure={secure} trustUrl={secure.trustUrl} />
        )}
      </section>
    );
  }
  return (
    <section className="space-y-3">
      <SectionTitle>2. Pair a device</SectionTitle>
      <Field label="Name (optional)" hint="So you can tell devices apart: “Lead singer’s tablet”.">
        <TextInput
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          data-testid="pair-name"
        />
      </Field>
      <div className="grid gap-2">
        {DEVICE_KINDS.map((kind) => {
          const KindIcon = KIND_ICON[kind];
          return (
            <button
              key={kind}
              type="button"
              data-testid={`pair-${kind}`}
              data-key31=""
              onClick={() =>
                void networkAction(() =>
                  window.drashti.network.startPairing(kind, name.trim() || undefined),
                ).then((r) => {
                  if (r.ok) setName('');
                })
              }
              className="flex items-start gap-3 rounded-lg border border-field bg-panel-2 px-3 py-2 text-left hover:border-muted"
            >
              <KindIcon size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-muted" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-fg">
                  Pair a {DEVICE_KIND_LABEL[kind]} device
                </span>
                <span className="block text-xs text-muted">{DEVICE_KIND_HELP[kind]}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * The words beside a device not used for 8 weeks (NET-1 question 2, the owner's option A, alpha.27; the recommended
 * words, the owner's to confirm). The button and its question are made from them, so they change together.
 */
const NOT_USED = 'Not used for 8 weeks';

/** Removes these devices one by one, as each row's Remove does, stopping at one that fails (its words shown). */
async function removeDevices(ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const result = await networkAction(() => window.drashti.network.revokeDevice(id));
    if (!result.ok) return;
  }
}

function DeviceRow({ device, now }: { device: DeviceInfo; now: number }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(device.name);
  const [removing, setRemoving] = useState(false);
  const KindIcon = KIND_ICON[device.kind];
  return (
    <li
      className="flex items-center gap-2 rounded-md border border-line bg-panel-2 px-2.5 py-2"
      data-testid="device-row"
    >
      <KindIcon data-lift-face31="" size={16} aria-hidden="true" className="shrink-0 text-muted" />
      {/* Its words, not the form that renames it: what is typed in and pressed keeps its place. */}
      <div data-lift-face31={renaming ? undefined : ''} className="min-w-0 flex-1">
        {renaming ? (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              void networkAction(() => window.drashti.network.renameDevice(device.id, name)).then((r) => {
                if (r.ok) setRenaming(false);
              });
            }}
          >
            <TextInput
              aria-label={`New name for ${device.name}`}
              value={name}
              maxLength={60}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              className="flex-1"
            />
            <Button type="submit" size="sm">
              Save
            </Button>
            <Button size="sm" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <span className="block truncate text-sm text-fg" title={device.name}>
            {device.name}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <Badge tone="neutral">{DEVICE_KIND_LABEL[device.kind]}</Badge>
          <span className={cx(device.connected ? 'text-success-fg' : 'text-muted')} data-testid="device-seen">
            <span
              title={device.lastSeenAt ? humanDate30(device.lastSeenAt, now).full : undefined}
              aria-label={
                !device.connected && device.lastSeenAt && now - Date.parse(device.lastSeenAt) >= 86400000
                  ? `Seen ${humanDate30(device.lastSeenAt, now).full}`
                  : undefined
              }
            >
              {device.connected ? 'Connected' : seenWords(device.lastSeenAt, now)}
            </span>
          </span>
          {notUsed(device, now) && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-fg" data-testid="device-not-used">
                {NOT_USED}
              </span>
            </>
          )}
        </span>
      </div>
      {!renaming && (
        <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setRenaming(true)}>
          Rename
        </Button>
      )}
      {!renaming && (
        <Button
          variant="ghost"
          size="sm"
          icon={Trash2}
          data-testid="remove-device"
          onClick={() => setRemoving(true)}
        >
          Remove
        </Button>
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove “${device.name}”?`}
          confirmLabel="Remove"
          forGood
          onCancel={() => setRemoving(false)}
          onConfirm={() => {
            setRemoving(false);
            void networkAction(() => window.drashti.network.revokeDevice(device.id));
          }}
          testId="remove-device-confirm"
        >
          <p>It is cut off at once. To use it again, pair it again.</p>
        </ConfirmDialog>
      )}
    </li>
  );
}

export function Devices({ status }: { status: NetworkStatus }) {
  const now = useTimeOfDay(30_000);
  // Option A: devices not used for 8 weeks are marked, and go only when the operator says so, never by themselves.
  // The question names those marked now; if none is left (one connected meanwhile), it is not asked.
  const unused = notUsedDevices(status.devices, now);
  const [asking, setAsking] = useState(false);
  // Closed, not just hidden: left open, the question would come up by itself when another device later reached 8
  // weeks. No test reaches this (a render test cannot connect a device while the question is open).
  if (asking && unused.length === 0) setAsking(false);
  return (
    <section className="space-y-2">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <SectionTitle>Paired devices</SectionTitle>
        <Faces what="Connected" names={status.devices.filter((d) => d.connected).map((d) => d.name)} />
      </div>
      {status.devices.length === 0 ? (
        <p className="text-sm text-muted">No phone or tablet is paired yet.</p>
      ) : (
        <ul className="space-y-1.5" data-testid="device-list" data-group-lift31="">
          {status.devices.map((d) => (
            <DeviceRow key={d.id} device={d} now={now} />
          ))}
        </ul>
      )}
      {unused.length > 0 && (
        <Button size="sm" icon={Trash2} data-testid="remove-not-used" onClick={() => setAsking(true)}>
          {`Remove devices ${firstLower(NOT_USED)}…`}
        </Button>
      )}
      {asking && unused.length > 0 && (
        <ConfirmDialog
          title={`Remove devices ${firstLower(NOT_USED)}?`}
          confirmLabel="Remove"
          forGood
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            void removeDevices(unused.map((d) => d.id));
          }}
          testId="remove-not-used-confirm"
        >
          <ul className="list-disc space-y-0.5 pl-5 text-fg">
            {unused.map((d) => (
              <li key={d.id} className="break-words">
                {d.name}
              </li>
            ))}
          </ul>
          <p>Each is cut off at once. To use one again, pair it again.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

export function NetworkPanel() {
  const pro = useMode((s) => s.mode === 'pro');
  const status = useNetwork((s) => s.status);
  const error = useNetwork((s) => s.error);
  return (
    <Dialog
      title="Phones and tablets"
      subtitle="Let a phone or tablet work the show, or be a stage screen."
      placement="right"
      size="md"
      onClose={closeNetwork}
      closeLabel="Close phones and tablets"
      bodyClassName="space-y-6"
      testId="network-panel"
      // Its ? (alpha.27, ui-top11: from beside the top bar's Phones), with Help on: the manual at phones and tablets.
      headerActions={<DialogAsk topic="phones" />}
    >
      {error && (
        <Notice tone="danger" onDismiss={() => useNetwork.setState({ error: null })}>
          {error}
        </Notice>
      )}
      <WifiJoinCard editable={pro} />
      {!pro && (
        <p className="text-sm text-muted">
          2. Pair with Drashti separately in Pro Mode. Existing paired phones keep their usual permissions.
        </p>
      )}
      {pro && status && (
        <>
          <OnOff status={status} />
          <Pairing status={status} />
          {/* The chat's QR (alpha.23): more people into the chat, each phone paired by itself, for today. */}
          <ChatInviteSection status={status} />
          <Devices status={status} />
          <div>
            <MoreAbout label="If a phone cannot connect">
              <p>It must be on the same Wi-Fi as this computer, one that lets phones reach it.</p>
              <p>
                This computer may ask whether Drashti may accept connections. Say yes: Allow on a Mac, Private
                networks on Windows.
              </p>
            </MoreAbout>
            <Port status={status} />
          </div>
        </>
      )}
    </Dialog>
  );
}
