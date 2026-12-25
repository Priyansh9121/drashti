import { useEffect, useSyncExternalStore } from 'react';
import type { DrashtiBridge } from '../../../../shared/bridge/bridge';
import { browserCameraReceivers } from './camera-receivers';
import { useStagePreview } from '../slide/live-here';
import type { InputCapture } from '../video/video-input';

const receivers = browserCameraReceivers(() => {
  const bridge = (globalThis as { drashti?: DrashtiBridge }).drashti;
  const api = bridge?.wirelessCameras;
  // Static render imports reach node/editor pages too; those pages have no receiver method authority.
  return api &&
    typeof api.status === 'function' &&
    typeof api.attach === 'function' &&
    typeof api.onChanged === 'function' &&
    typeof api.onReceiver === 'function'
    ? api
    : null;
});

/** The Stage preview never asks Main for status, a lease, signaling or capture. */
export function useWirelessInput(id: string | null): InputCapture {
  const preview = useStagePreview();
  const wanted = preview ? null : id;
  useEffect(() => (wanted === null ? undefined : receivers.hold(wanted)), [wanted]);
  return useSyncExternalStore(receivers.subscribe, () => receivers.snapshot(wanted));
}
