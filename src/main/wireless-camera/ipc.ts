import type { IpcMainInvokeEvent } from 'electron';
import { IPC, type InvokeChannel } from '../../shared/bridge/ipc';
import { handle, refusedLater } from '../ipc/handle';
import type { WirelessCamerasService } from './camera-service';
import type { CameraReceiverOwners } from './receiver-owners';

export interface CameraIpcDeps {
  service: Pick<
    WirelessCamerasService,
    'configView' | 'configure' | 'setOn' | 'forget' | 'create' | 'pair' | 'cancelPairing' | 'disconnect'
  >;
  owners: Pick<CameraReceiverOwners, 'document' | 'status' | 'attach' | 'signal' | 'playing' | 'release'>;
  operator: (event: IpcMainInvokeEvent) => boolean;
}
const no = { ok: false as const, message: 'Only the operator in Pro Mode can change camera connections.' };
const inputId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 512;

export function registerCameraIpc({ service, owners, operator }: CameraIpcDeps): () => void {
  let setupEpoch = 0;
  const may = (channel: InvokeChannel, event: IpcMainInvokeEvent, args: readonly unknown[] = []) =>
    operator(event) && refusedLater(channel, event, args) === null;
  const issued = (channel: InvokeChannel, event: IpcMainInvokeEvent, args: readonly unknown[] = []) => {
    if (!may(channel, event, args)) return () => false;
    const document = owners.document(event);
    const epoch = setupEpoch;
    return () => epoch === setupEpoch && document() && may(channel, event, args);
  };
  handle(IPC.wirelessCameras.status, (e) => owners.status(e));
  handle(IPC.wirelessCameras.readConfig, (e) =>
    may(IPC.wirelessCameras.readConfig, e) ? service.configView() : { origin: null, expiresAt: null },
  );
  handle(IPC.wirelessCameras.configure, (e, origin) => {
    const allowed = issued(IPC.wirelessCameras.configure, e, [origin]);
    return allowed() && typeof origin === 'string' && origin.length <= 300
      ? service.configure(origin, allowed)
      : no;
  });
  handle(IPC.wirelessCameras.setOn, (e, on) => {
    const allowed = issued(IPC.wirelessCameras.setOn, e, [on]);
    return allowed() && typeof on === 'boolean' ? service.setOn(on, allowed) : no;
  });
  handle(IPC.wirelessCameras.forget, (e) => service.forget(issued(IPC.wirelessCameras.forget, e)));
  handle(IPC.wirelessCameras.create, (e, name, fit) => {
    const allowed = issued(IPC.wirelessCameras.create, e, [name, fit]);
    return allowed() && typeof name === 'string' && name.length <= 60 && (fit === 'fit' || fit === 'fill')
      ? service.create(name, fit, allowed)
      : no;
  });
  handle(IPC.wirelessCameras.pair, (e, id) => {
    const allowed = issued(IPC.wirelessCameras.pair, e, [id]);
    return allowed() && inputId(id) ? service.pair(id, allowed) : no;
  });
  handle(IPC.wirelessCameras.cancelPairing, (e, id) =>
    may(IPC.wirelessCameras.cancelPairing, e, [id]) && inputId(id) ? service.cancelPairing(id) : no,
  );
  handle(IPC.wirelessCameras.disconnect, (e, id) =>
    may(IPC.wirelessCameras.disconnect, e, [id]) && inputId(id) ? service.disconnect(id) : no,
  );
  handle(IPC.wirelessCameras.attach, (e, id) => owners.attach(e, id));
  handle(IPC.wirelessCameras.signal, (e, id, wire) => owners.signal(e, id, wire));
  handle(IPC.wirelessCameras.playing, (e, id, on) => {
    owners.playing(e, id, on);
    return null;
  });
  handle(IPC.wirelessCameras.release, (e, id) => {
    owners.release(e, id);
    return null;
  });
  // Called on every transition out of Pro. Returning to Pro cannot revive any previously issued callback.
  return () => {
    setupEpoch++;
  };
}
