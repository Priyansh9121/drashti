import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { CameraCaptureOptions } from '../../../../shared/phones/wireless-camera';
import { CameraPhoneClient, type CameraPhoneView } from '../../wireless-camera/phone-client';
import '../../render/letters/fonts.css';
import '../../styles/app.css';
import '../layout-phone.css';
import { Waiting } from '../../ui/numbers/Waiting';

// Admission is a fragment, never a request/query. Remove it before rendering or reporting any page error.
const parameters = new URLSearchParams(location.hash.replace(/^#/u, ''));
const invitation = parameters.get('invite');
history.replaceState(null, '', location.pathname);

function CameraApp() {
  const [view, setView] = useState<CameraPhoneView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [quality, setQuality] = useState<'auto' | 'high'>('auto');
  const preview = useRef<HTMLVideoElement>(null);
  const client = useMemo(() => {
    if (!globalThis.isSecureContext || location.protocol !== 'https:') return null;
    return new CameraPhoneClient(location.origin, setView);
  }, []);
  useEffect(() => {
    if (!client) return;
    client.connect(invitation);
    const visibility = () => {
      if (document.visibilityState === 'hidden') client.hidden();
      else client.visible();
    };
    const leaving = () => client.close();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', leaving);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', leaving);
      client.close();
    };
  }, [client]);
  const current = view ?? client?.snapshot;
  const stream = current?.capture.stream ?? null;
  useEffect(() => {
    const element = preview.current;
    if (!element) return;
    element.srcObject = stream;
    if (stream) void element.play().catch(() => undefined);
    return () => {
      element.srcObject = null;
    };
  }, [stream]);
  const starting = current?.capture.state === 'starting';
  const connected = current?.connection === 'connected';
  const unavailable = !client || current?.connection === 'unavailable';
  const start = () => {
    if (!client) return;
    setProblem(null);
    const options: CameraCaptureOptions = { facing, quality };
    void client.startCamera(options).catch(() => {
      setProblem(
        'The camera could not start. Allow camera access in this browser, then press Start camera again.',
      );
    });
  };
  const status = unavailable
    ? 'Open a new secure camera link from Drashti.'
    : !connected
      ? 'Reconnecting to Drashti…'
      : current.capture.state === 'live'
        ? 'Sending the camera picture to Drashti'
        : stream
          ? 'Camera ready — choose this input in Drashti to show it'
          : starting
            ? 'Waiting for camera permission…'
            : 'Connected — camera is off';
  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 p-5 pb-8"
      aria-label="Drashti camera"
    >
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Drashti camera</h1>
        <p className="text-base text-muted">
          Send this phone or tablet’s picture as a named video input. Its microphone stays off.
        </p>
      </header>
      <div className="relative aspect-video overflow-hidden rounded-xl border border-line bg-black">
        <video
          ref={preview}
          muted
          playsInline
          autoPlay
          className="h-full w-full object-contain"
          aria-label="Your camera preview"
        />
        {!stream && (
          <p className="absolute inset-0 grid place-items-center p-5 text-center text-base text-white">
            Camera is off
          </p>
        )}
      </div>
      <p role="status" aria-live="polite" className="text-base" data-testid="camera-status">
        {!unavailable && (!connected || starting) && <Waiting kind="joining" className="mr-2" />}
        {status}
      </p>
      {problem && (
        <p role="alert" className="rounded-lg border border-line p-3 text-base">
          {problem}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-base">
          Camera
          <select
            value={facing}
            disabled={Boolean(stream) || starting}
            onChange={(event) => setFacing(event.target.value === 'user' ? 'user' : 'environment')}
            className="min-h-11 rounded-md border border-line bg-panel px-3 text-fg"
          >
            <option value="environment">Back camera</option>
            <option value="user">Front camera</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-base">
          Picture size
          <select
            value={quality}
            disabled={Boolean(stream) || starting}
            onChange={(event) => setQuality(event.target.value === 'high' ? 'high' : 'auto')}
            className="min-h-11 rounded-md border border-line bg-panel px-3 text-fg"
          >
            <option value="auto">Prefer 720p</option>
            <option value="high">Prefer 1080p</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={!connected || Boolean(stream) || starting}
          onClick={start}
          className="min-h-11 flex-1 rounded-lg border border-line bg-accent px-4 py-2 text-base font-bold text-on-accent disabled:opacity-50"
        >
          Start camera
        </button>
        <button
          type="button"
          disabled={!stream && !starting}
          onClick={() => client?.stopCamera()}
          className="min-h-11 flex-1 rounded-lg border border-line bg-panel px-4 py-2 text-base font-bold disabled:opacity-50"
        >
          Stop camera
        </button>
      </div>
      <p className="text-base text-muted">
        Keep this page open while using the camera. Leaving or hiding it stops the camera. Nothing goes on the
        audience screens until the operator chooses this input.
      </p>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing camera page root.');
createRoot(root, {
  // Camera links carry private admission; report only fixed words, never an error object or URL.
  onUncaughtError: () => console.error('The camera page stopped.'),
  onCaughtError: () => console.error('The camera page could not finish that change.'),
}).render(
  <StrictMode>
    <CameraApp />
  </StrictMode>,
);
