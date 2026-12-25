import type { IpcMainInvokeEvent } from 'electron';
import { STOPPED_REFUSAL } from '../../../shared/access/access';
import { IPC, type InvokeChannel } from '../../../shared/bridge/ipc';
import { SIMPLE_MODE_REFUSAL } from '../../../shared/controls/mode';
import { readWifiJoin, type WifiJoinResult } from '../../../shared/phones/wifi-qr';
import { handle, refusalFor, refusedLater } from '../../ipc/handle';
import type { WifiCredentialStore } from './wifi-credential-store';

/** A read refused: it did not come from the operator window. */
const READ_REFUSED = 'Only the operator window can read Wi-Fi details.';
/** A save or a forget refused for the same reason (D7: the owner's words, O23 A, 3 Dec 2026). */
const CHANGE_REFUSED = 'Only the operator window can change Wi-Fi details.';

/** Separate authenticated operator requests: never NetworkService, a worker message, a status event or phone API. */
export function registerWifiJoinIpc(deps: {
  store: Pick<WifiCredentialStore, 'read' | 'save' | 'forget'>;
  fromOperator(event: IpcMainInvokeEvent): boolean;
  proMode(): boolean;
}): void {
  const refusal = (
    event: IpcMainInvokeEvent,
    writing: boolean,
    simple: () => WifiJoinResult = () => ({ ok: false, message: SIMPLE_MODE_REFUSAL }),
  ): WifiJoinResult | null => {
    if (!deps.fromOperator(event)) return { ok: false, message: writing ? CHANGE_REFUSED : READ_REFUSED };
    if (writing && !deps.proMode()) return simple();
    return null;
  };
  /**
   * A write asked again when its turn comes in the store's queue, and just before it is put in place (sec27c
   * SHOULD-1; lead review SHOULD-B1, NIT-B1): the IPC's own gates (its page, access, Simple Mode's lock), then the
   * window and the mode, can change while it waits. Each refusal in the words it already has.
   */
  const refusedAtTurn = (channel: InvokeChannel, event: IpcMainInvokeEvent): WifiJoinResult | null => {
    // Simple Mode answers in its lock's own words, as the wrapper does at once: Simple-only access is never told of a
    // way to Pro Mode (lead re-review NIT-3; the owner's decision of 29 Oct 2026).
    const simple = (): WifiJoinResult =>
      (refusalFor(channel)?.() as WifiJoinResult | undefined) ?? { ok: false, message: SIMPLE_MODE_REFUSAL };
    const why = refusedLater(channel, event);
    if (why === 'access') return { ok: false, message: STOPPED_REFUSAL };
    if (why === 'simple') return simple();
    if (why === 'page') return { ok: false, message: CHANGE_REFUSED };
    return refusal(event, true, simple);
  };
  handle(IPC.wifiJoin.read, (event) => refusal(event, false) ?? deps.store.read());
  handle(IPC.wifiJoin.save, (event, raw) => {
    const refused = refusal(event, true);
    if (refused) return refused;
    const parsed = readWifiJoin(raw);
    // Asked again when its turn comes in the store's queue (sec27c SHOULD-1): the mode or the window can change
    // while it waits behind another.
    return parsed.ok
      ? deps.store.save(parsed.details, () => refusedAtTurn(IPC.wifiJoin.save, event))
      : parsed;
  });
  handle(
    IPC.wifiJoin.forget,
    (event) => refusal(event, true) ?? deps.store.forget(() => refusedAtTurn(IPC.wifiJoin.forget, event)),
  );
}
