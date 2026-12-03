import type { IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/ipc';
import { SIMPLE_MODE_REFUSAL } from '../../shared/mode';
import { readWifiJoin, type WifiJoinResult } from '../../shared/wifi-qr';
import { handle } from '../ipc/handle';
import type { WifiCredentialStore } from './wifi-credential-store';

/** Separate authenticated operator requests: never NetworkService, a worker message, a status event or phone API. */
export function registerWifiJoinIpc(deps: {
  store: Pick<WifiCredentialStore, 'read' | 'save' | 'forget'>;
  fromOperator(event: IpcMainInvokeEvent): boolean;
  proMode(): boolean;
}): void {
  const refusal = (event: IpcMainInvokeEvent, writing: boolean): WifiJoinResult | null => {
    if (!deps.fromOperator(event))
      return { ok: false, message: 'Only the operator window can read Wi-Fi details.' };
    if (writing && !deps.proMode()) return { ok: false, message: SIMPLE_MODE_REFUSAL };
    return null;
  };
  handle(IPC.wifiJoin.read, (event) => refusal(event, false) ?? deps.store.read());
  handle(IPC.wifiJoin.save, (event, raw) => {
    const refused = refusal(event, true);
    if (refused) return refused;
    const parsed = readWifiJoin(raw);
    // Asked again when its turn comes in the store's queue (sec27c SHOULD-1): the mode or the window can change
    // while it waits behind another.
    return parsed.ok ? deps.store.save(parsed.details, () => refusal(event, true)) : parsed;
  });
  handle(
    IPC.wifiJoin.forget,
    (event) => refusal(event, true) ?? deps.store.forget(() => refusal(event, true)),
  );
}
