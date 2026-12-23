import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Ref } from 'react';
import { Words31 } from '../ui/Answers31';
import { REPORT_PRIVATE_ATTR } from '../../../shared/report-private';
import {
  encodeWifiQr,
  readWifiJoin,
  WIFI_ENTERPRISE_REFUSAL,
  type WifiJoinDetails,
  type WifiJoinResult,
} from '../../../shared/wifi-qr';
import { Button } from '../ui/Button';
import { Field, Select, TextInput } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { SectionTitle } from '../ui/Panel';
import { Checkbox } from '../ui/Toggle';
import { QrCode } from './QrCode';

const PRIVATE = { [REPORT_PRIVATE_ATTR]: '' };
const EMPTY: WifiJoinDetails = { ssid: '', password: '', authentication: 'WPA', hidden: false };
const FAILED = 'The Wi-Fi details could not be read or saved. Try again, or forget them on this computer.';

/** No password words printed; the camera needs the QR itself. Only mounted inside the operator's Phones panel. */
export function WifiJoinSummary({ details }: { details: WifiJoinDetails }) {
  return (
    <div className="flex flex-wrap items-start gap-4" {...PRIVATE}>
      <div className="shrink-0 rounded-md bg-white p-2" style={{ forcedColorAdjust: 'none' }} {...PRIVATE}>
        <QrCode text={encodeWifiQr(details)} label="QR code to join the Wi-Fi, before pairing with Drashti" />
      </div>
      <div className="min-w-0 flex-1 basis-40 space-y-2">
        <p className="text-sm font-medium break-words text-fg" data-testid="wifi-network-name" {...PRIVATE}>
          {details.ssid}
        </p>
        <p className="text-xs text-muted" {...PRIVATE}>
          {details.authentication === 'nopass'
            ? 'Open Wi-Fi · no password'
            : `${details.authentication === 'WEP' ? 'WEP' : 'Personal Wi-Fi'} · password in the QR`}
          {details.hidden ? ' · hidden network' : ''}
        </p>
        <p className="text-sm text-muted">
          Scan this first to join the Wi-Fi. Then scan the separate pairing QR below to connect to Drashti.
        </p>
      </div>
    </div>
  );
}

export function WifiJoinForm({
  details,
  busy,
  onSave,
  onCancel,
  nameRef,
}: {
  details: WifiJoinDetails;
  busy: boolean;
  onSave: (details: WifiJoinDetails) => void;
  onCancel: () => void;
  nameRef?: Ref<HTMLInputElement>;
}) {
  const [ssid, setSsid] = useState(details.ssid);
  const [password, setPassword] = useState(details.password);
  const [authentication, setAuthentication] = useState<string>(details.authentication);
  const [hidden, setHidden] = useState(details.hidden);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enterprise = authentication === 'enterprise';
  return (
    <form
      className="space-y-3"
      {...PRIVATE}
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        const parsed = readWifiJoin({ ssid, password, authentication, hidden });
        if (!parsed.ok) {
          setError(parsed.message);
          return;
        }
        setError(null);
        onSave(parsed.details);
      }}
    >
      <Field label="Network name" hint="Type it exactly as the Wi-Fi shows it; up to 32 bytes.">
        <TextInput
          ref={nameRef}
          value={ssid}
          onChange={(e) => setSsid(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          {...PRIVATE}
        />
      </Field>
      <Field label="Wi-Fi security">
        <Select
          value={authentication}
          onChange={(e) => {
            setAuthentication(e.target.value);
            setError(null);
            if (e.target.value === 'nopass') setPassword('');
          }}
          disabled={busy}
          {...PRIVATE}
        >
          <option value="WPA">Personal (WPA / WPA2 / WPA3)</option>
          <option value="WEP">WEP (older personal Wi-Fi)</option>
          <option value="nopass">Open (no password)</option>
          <option value="enterprise">Work or school (enterprise)</option>
        </Select>
      </Field>
      {enterprise ? (
        <Notice tone="warning">{WIFI_ENTERPRISE_REFUSAL}</Notice>
      ) : (
        authentication !== 'nopass' && (
          <>
            <Field label="Wi-Fi password">
              <TextInput
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                spellCheck={false}
                disabled={busy}
                {...PRIVATE}
              />
            </Field>
            <Checkbox
              label="Show Wi-Fi password"
              checked={showPassword}
              onChange={(e) => setShowPassword(e.target.checked)}
              disabled={busy}
              {...PRIVATE}
            />
          </>
        )
      )}
      <Checkbox
        label="Hidden network"
        checked={hidden}
        onChange={(e) => setHidden(e.target.checked)}
        disabled={busy}
        {...PRIVATE}
      />
      {error && <Notice tone="warning">{error}</Notice>}
      <p className="text-xs text-muted">
        Remembered only for this OS user on this computer. Anyone who photographs the QR can join this Wi-Fi.
        Pairing with Drashti is a separate step.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || enterprise}>
          Remember on this computer
        </Button>
        <Button onClick={onCancel} disabled={busy}>
          Cancel Wi-Fi changes
        </Button>
      </div>
    </form>
  );
}

/** Credentials live only in this mounted card, not a renderer store or localStorage. Close discards every draft. */
export function WifiJoinCard({ editable }: { editable: boolean }) {
  return <WifiJoinState key={editable ? 'pro' : 'simple'} editable={editable} />;
}

function WifiJoinState({ editable }: { editable: boolean }) {
  const [details, setDetails] = useState<WifiJoinDetails | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (busy) return;
    if (editing && !wasEditing.current) nameRef.current?.focus();
    else if (!editing && wasEditing.current) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing, busy]);
  useEffect(() => {
    let live = true;
    void window.drashti.wifiJoin
      .read()
      .then((result) => {
        if (!live) return;
        if (result.ok) setDetails(result.details);
        else setError(result.message);
        setLoaded(true);
      })
      .catch(() => {
        if (live) {
          setError(FAILED);
          setLoaded(true);
        }
      });
    return () => {
      live = false;
    };
  }, []);
  const change = async (run: () => Promise<WifiJoinResult>) => {
    if (!editable || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await run();
      if (result.ok) {
        setDetails(result.details);
        setEditing(false);
      } else setError(result.message);
    } catch {
      setError(FAILED);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-3 print:hidden" data-testid="wifi-join-card" {...PRIVATE}>
      <SectionTitle>1. Join the Wi-Fi</SectionTitle>
      {error && <Notice tone="warning">{error}</Notice>}
      {!loaded ? (
        <p role="status" className="text-sm text-muted">
          <Words31>Reading Wi-Fi details…</Words31>
        </p>
      ) : editable && editing ? (
        <WifiJoinForm
          details={details ?? EMPTY}
          nameRef={nameRef}
          busy={busy}
          onSave={(next) => void change(() => window.drashti.wifiJoin.save(next))}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          {details ? (
            <WifiJoinSummary details={details} />
          ) : (
            <p className="text-sm text-muted">
              No Wi-Fi QR configured. Join the computer’s Wi-Fi in the phone’s settings, then pair with
              Drashti.{!editable && ' Set up the QR in Pro Mode.'}
            </p>
          )}
          {editable && (
            <Button ref={editRef} onClick={() => setEditing(true)} disabled={busy}>
              {details ? 'Edit Wi-Fi details' : 'Set up Wi-Fi QR'}
            </Button>
          )}
        </>
      )}
      {editable && loaded && (details !== null || error !== null) && (
        <Button onClick={() => void change(() => window.drashti.wifiJoin.forget())} disabled={busy}>
          Forget Wi-Fi details
        </Button>
      )}
      <p className="text-xs text-muted">
        Joining Wi-Fi grants no Drashti permissions and does not turn on phone access. If the pairing page
        cannot open, use a Wi-Fi network that lets phones reach this computer.
      </p>
    </section>
  );
}
