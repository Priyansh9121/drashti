import { useEffect, useRef, useState } from 'react';
import { Words31 } from '../ui/movement/Answers31';
import type { LiveFit } from '../../../shared/engine/state';
import type { VideoInput } from '../../../shared/video-and-sound/video-inputs';
import { REPORT_PRIVATE_ATTR } from '../../../shared/help/report-private';
import { wirelessCameraId } from '../../../shared/phones/wireless-camera';
import type {
  WirelessCameraPairingResult,
  WirelessCamerasResult,
  WirelessCamerasStatus,
} from '../../../shared/phones/wireless-camera-api';
import { pulsePressed31 } from '../motion/showpieces/pulse';
import { QrCode } from '../network/QrCode';
import { insetCard } from '../ui/lists/cards';
import { Button } from '../ui/buttons/Button';
import { Dialog } from '../ui/dialogs/Dialog';
import { Field, Select, TextInput } from '../ui/panels/Field';
import { Notice } from '../ui/dialogs/Notice';
import { InputPicture, useSmallPicture } from './InputPicture';
import { closeInputDialog, NO_INPUTS, saveInput, useVideoInputs } from './video-inputs-store';
import { FIT_WORDS, nameProblem, nextInputName, NO_SOUND, RENAMING } from './words';
import { MoreAbout } from '../ui/panels/MoreAbout';
import { Waiting } from '../ui/numbers/Waiting';

type Pairing = Extract<WirelessCameraPairingResult, { ok: true }>['pairing'];
const stateWords = {
  waiting: 'Waiting for Start on the phone',
  ready: 'Ready',
  streaming: 'Showing a picture',
  disconnected: 'Not connected',
};

/** Native certificate selection stays in Main. This view receives only an origin, safe state and short-lived pairing URL. */
export function WirelessCameraDialog({ editing, back }: { editing: VideoInput | null; back?: () => void }) {
  const inputs = useVideoInputs((s) => s.inputs) ?? NO_INPUTS;
  const [currentId, setCurrentId] = useState<string | null>(editing?.id ?? null);
  const current = inputs.find((input) => input.id === currentId) ?? editing;
  const [name, setName] = useState(() => editing?.name ?? nextInputName(inputs));
  const [fit, setFit] = useState<LiveFit>(editing?.fit ?? 'fit');
  const [status, setStatus] = useState<WirelessCamerasStatus | null>(null);
  const [origin, setOrigin] = useState('');
  const [expires, setExpires] = useState<number | null>(null);
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const mounted = useRef(true);
  const stillOpen = (): boolean => mounted.current;
  const pendingPair = useRef<string | null>(null);
  const statusRevision = useRef(0);
  const api = window.drashti.wirelessCameras;
  const cameraId = current ? wirelessCameraId(current.device) : null;
  const camera = status?.cameras.find((camera) => camera.id === cameraId);
  const picture = useSmallPicture(current?.device ?? null);
  const nameError = nameProblem(name, inputs, currentId);
  useEffect(() => {
    mounted.current = true;
    const revision = statusRevision.current;
    const changed = api.onChanged((view) => {
      statusRevision.current++;
      if (mounted.current) {
        setStatus(view);
        if (!view.on) {
          pendingPair.current = null;
          setPairing(null);
        }
      }
    });
    void api
      .status()
      .then((view) => {
        if (mounted.current && revision === statusRevision.current) setStatus(view);
      })
      .catch(() => undefined);
    void api
      .readConfig()
      .then((view) => {
        if (mounted.current) {
          setOrigin(view.origin ?? '');
          setExpires(view.expiresAt);
        }
      })
      .catch(() => undefined);
    return () => {
      mounted.current = false;
      changed();
      if (pendingPair.current) void api.cancelPairing(pendingPair.current).catch(() => undefined);
    };
  }, [api]);
  useEffect(() => {
    if (!pairing) return;
    const timer = setTimeout(
      () => {
        void api.cancelPairing(pairing.inputId).catch(() => undefined);
        pendingPair.current = null;
        setPairing(null);
      },
      Math.max(0, pairing.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [api, pairing]);
  const run = async (task: () => Promise<WirelessCamerasResult | WirelessCameraPairingResult>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const revision = statusRevision.current;
    try {
      const result = await task();
      if (!mounted.current) {
        if (result.ok && 'pairing' in result)
          void api.cancelPairing(result.pairing.inputId).catch(() => undefined);
        return;
      }
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      if (revision === statusRevision.current) setStatus(result.status);
      if (!result.status.on) {
        pendingPair.current = null;
        setPairing(null);
      }
      if ('pairing' in result) {
        pendingPair.current = result.pairing.inputId;
        setCurrentId(result.pairing.inputId);
        setPairing(result.pairing);
      }
    } catch {
      if (mounted.current) setProblem('The camera connection could not be completed. Try again.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const configure = () =>
    run(async () => {
      const result = await api.configure(origin.trim());
      if (result.ok && stillOpen()) {
        const view = await api.readConfig();
        if (stillOpen()) {
          setExpires(view.expiresAt);
          setSetup(false);
        }
      }
      return result;
    });
  const save = async () => {
    if (nameError || busy) return;
    if (!currentId) {
      await run(() => api.create(name.trim(), fit));
      return;
    }
    if (!current) return;
    setBusy(true);
    const message = await saveInput(current, { name: name.trim(), fit, device: current.device });
    if (!mounted.current) return;
    setBusy(false);
    if (message) setProblem(message);
    else {
      pulsePressed31({ mine: true });
      closeInputDialog();
    }
  };
  const cancelPairing = () => {
    if (pairing) void api.cancelPairing(pairing.inputId).catch(() => undefined);
    pendingPair.current = null;
    setPairing(null);
  };
  return (
    <Dialog
      title={editing ? `Change “${editing.name}”` : 'Phone or tablet camera'}
      subtitle="Use a phone’s or tablet’s camera as a video input, over the hall’s Wi-Fi."
      onClose={closeInputDialog}
      closeLabel="Close phone or tablet camera"
      size="lg"
      testId="wireless-camera-dialog"
      footer={
        <>
          {back && !currentId && <Button onClick={back}>Computer camera</Button>}
          <Button onClick={closeInputDialog}>Close</Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={nameError !== null || (currentId ? !current : !status?.on)}
            onClick={() => void save()}
          >
            {currentId ? 'Save' : 'Add and pair'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {problem && (
          <Notice tone="danger" compact>
            {problem}
          </Notice>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name" error={nameError}>
            <TextInput
              value={name}
              maxLength={60}
              spellCheck={false}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Fit">
            <Select value={fit} onChange={(event) => setFit(event.target.value === 'fill' ? 'fill' : 'fit')}>
              <option value="fit">{FIT_WORDS.fit.choice}</option>
              <option value="fill">{FIT_WORDS.fill.choice}</option>
            </Select>
          </Field>
        </div>
        {editing && <p className="text-xs text-muted">{RENAMING}</p>}
        {currentId && (
          <div className="space-y-2">
            <InputPicture capture={picture} className="mx-auto w-64" />
            <p className="text-sm text-muted" role="status">
              {camera?.state === 'waiting' && <Waiting kind="joining" className="mr-1.5" />}
              {camera ? stateWords[camera.state] : 'Not connected'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button busy={busy} disabled={!status?.on} onClick={() => void run(() => api.pair(currentId))}>
                Pair or reconnect…
              </Button>
              <Button
                busy={busy}
                disabled={!status?.on}
                onClick={() => void run(() => api.disconnect(currentId))}
              >
                Disconnect
              </Button>
            </div>
          </div>
        )}
        {pairing && (
          <div {...insetCard('space-y-2')} {...{ [REPORT_PRIVATE_ATTR]: '' }}>
            <p className="text-sm">
              Scan this code with the phone or tablet, then press Start there. Keep this window open. The code
              works once, for two minutes.
            </p>
            <div className="flex justify-center">
              <QrCode text={pairing.url} label="Private camera pairing code" />
            </div>
            <Field label="Or enter this private address on the phone">
              <TextInput readOnly value={pairing.url} onFocus={(event) => event.target.select()} />
            </Field>
            <Button size="sm" onClick={cancelPairing}>
              Hide pairing code
            </Button>
          </div>
        )}
        <div {...insetCard('space-y-2')}>
          <p className="text-sm font-bold">
            Secure camera connections:{' '}
            {status?.state === 'starting' && <Waiting kind="joining" className="mr-1.5" />}
            <Words31>
              {status?.state === 'connected'
                ? 'On'
                : status?.state === 'starting'
                  ? 'Starting…'
                  : status?.state === 'failed'
                    ? 'Could not start'
                    : 'Off'}
            </Words31>
          </p>
          <div className="flex flex-wrap gap-2">
            {status?.configured && (
              <Button busy={busy} onClick={() => void run(() => api.setOn(!status.on))}>
                {status.on ? 'Stop connections' : 'Start connections'}
              </Button>
            )}
            <Button disabled={busy} onClick={() => setSetup((open) => !open)}>
              {status?.configured ? 'Change secure setup…' : 'Set up secure connections…'}
            </Button>
            {status?.configured && (
              <Button busy={busy} onClick={() => void run(() => api.forget())}>
                Forget secure setup
              </Button>
            )}
          </div>
          {setup && (
            <div className="space-y-3" {...{ [REPORT_PRIVATE_ATTR]: '' }}>
              <p className="text-sm text-muted">
                For whoever looks after the network. It needs an HTTPS address of this computer, and a
                certificate your phones already trust, for exactly that name and port. Drashti asks for the
                certificate chain and its private key.
              </p>
              <p className="text-xs text-muted">
                Offline use needs a supplied private-CA certificate already trusted by the phones and local
                name resolution. A public-CA certificate can be provisioned with Internet access for a name
                that resolves to this computer on the LAN. Drashti does not provision certificates or change
                any device’s trust.
              </p>
              <Field
                label="Secure camera origin"
                hint="For example, https://camera.example:8443. An address on your own network is required."
              >
                <TextInput
                  value={origin}
                  maxLength={300}
                  placeholder="https://camera.example:8443"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => setOrigin(event.target.value)}
                />
              </Field>
              {expires && (
                <p className="text-xs text-muted">
                  Certificate expires {new Date(expires).toLocaleDateString()}.
                </p>
              )}
              <Button busy={busy} disabled={!origin.trim()} onClick={() => void configure()}>
                Choose certificate and key, then start
              </Button>
            </div>
          )}
        </div>
        <p className="text-sm text-muted">To put it up, choose it in Media.</p>
        <MoreAbout label="If the phone loses its connection">
          <p>The last picture stays up. The same phone connects again while its browser tab is open.</p>
          <p>After Disconnect, Stop connections or a restart of Drashti, pair it again.</p>
        </MoreAbout>
        <p className="text-xs text-muted">{NO_SOUND}</p>
      </div>
    </Dialog>
  );
}
