import type { IpcMainInvokeEvent } from 'electron';
import { IPC, type InvokeChannel } from '../../shared/ipc';
import { handle, refusedLater } from '../ipc/handle';
import type { WirelessCamerasService } from './camera-service';
import type { CameraReceiverOwners } from './receiver-owners';

interface Deps {
  service: WirelessCamerasService;
  owners: CameraReceiverOwners;
  operator: (event: IpcMainInvokeEvent) => boolean;
}
const no = { ok: false as const, message: 'Only the operator in Pro Mode can change camera connections.' };
const inputId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 512;

export function registerCameraIpc({ service, owners, operator }: Deps): void {
  const may = (channel: InvokeChannel, event: IpcMainInvokeEvent, args: readonly unknown[] = []) =>
    operator(event) && refusedLater(channel, event, args) === null;
  handle(IPC.wirelessCameras.status, (e) => owners.status(e));
  handle(IPC.wirelessCameras.readConfig, (e) =>
    may(IPC.wirelessCameras.readConfig, e) ? service.configView() : { origin: null, expiresAt: null },
  );
  handle(IPC.wirelessCameras.configure, (e, origin) => {
    const allowed = () => may(IPC.wirelessCameras.configure, e, [origin]);
    return allowed() && typeof origin === 'string' && origin.length <= 300
      ? service.configure(origin, allowed)
      : no;
  });
  handle(IPC.wirelessCameras.setOn, (e, on) => {
    const allowed = () => may(IPC.wirelessCameras.setOn, e, [on]);
    return allowed() && typeof on === 'boolean' ? service.setOn(on, allowed) : no;
  });
  handle(IPC.wirelessCameras.forget, (e) => service.forget(() => may(IPC.wirelessCameras.forget, e)));
  handle(IPC.wirelessCameras.create, (e, name, fit) => {
    const allowed = () => may(IPC.wirelessCameras.create, e, [name, fit]);
    return allowed() && typeof name === 'string' && name.length <= 60 && (fit === 'fit' || fit === 'fill')
      ? service.create(name, fit, allowed)
      : no;
  });
  handle(IPC.wirelessCameras.pair, (e, id) => {
    const allowed = () => may(IPC.wirelessCameras.pair, e, [id]);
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
}
