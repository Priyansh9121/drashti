import { CameraSignalingHub, type CameraReceiverLease } from './signaling-hub';
import { CameraSecureServer, type CameraSecureServerOptions } from './secure-server';
import type {
  CameraKeptInput,
  CameraWorkerAnswer,
  FromCameraWorker,
  ToCameraWorker,
} from './worker-protocol';

type CameraListener = Pick<CameraSecureServer, 'start' | 'stop'>;
type CameraListenerFactory = (options: CameraSecureServerOptions, hub: CameraSignalingHub) => CameraListener;

/** So many are told: a phone that makes one error after another fills no log. */
const TROUBLES_TOLD = 20;

/**
 * One phone's bad message never ends the other cameras: their pairings are kept in this process alone, so an error nobody
 * handled is told (its kind only) and the process goes on, as Main does.
 */
export function outlive(
  on: Pick<NodeJS.EventEmitter, 'on'>,
  post: (message: FromCameraWorker) => void,
): void {
  let told = 0;
  on.on('uncaughtException', (error: unknown) => {
    if (told++ < TROUBLES_TOLD)
      post({ type: 'trouble', error: error instanceof Error ? error.name : typeof error });
  });
}

/** The utility entry and lifecycle tests use this same production runtime and server factory. */
export function runCameraWorker(
  post: (message: FromCameraWorker) => void,
  listener: CameraListenerFactory = (options, hub) => new CameraSecureServer(options, hub),
): (message: ToCameraWorker) => void {
  let hub: CameraSignalingHub;
  const makeHub = () => {
    const created = new CameraSignalingHub((view) => {
      if (hub === created) post({ type: 'view', view });
    });
    return created;
  };
  hub = makeHub();
  let server: CameraListener | null = null;
  let generation = 0;
  let running = false;
  let startingRequest: string | null = null;
  let kept: CameraKeptInput[] = [];
  const receivers = new Map<string, { owner: string; lease: CameraReceiverLease }>();
  const receiverRequests = new Map<string, string>();
  const invitationRequests = new Map<string, string>();
  const reply = (requestId: string, answer: CameraWorkerAnswer) => post({ type: 'reply', requestId, answer });
  const replaceHub = () => {
    const retired = hub;
    hub = makeHub();
    retired.stop();
    hub.restore(kept);
  };
  return (message) => {
    switch (message.type) {
      case 'start': {
        if (server) {
          reply(message.requestId, { ok: false });
          return;
        }
        const issued = ++generation;
        running = false;
        replaceHub();
        const sessionHub = hub;
        let opening: CameraListener;
        try {
          opening = listener(message.options, sessionHub);
        } catch {
          reply(message.requestId, { ok: false });
          return;
        }
        server = opening;
        startingRequest = message.requestId;
        void opening
          .start()
          .then(() => {
            if (server === opening && generation === issued) {
              running = true;
              reply(message.requestId, { ok: true });
            } else {
              void opening.stop();
              reply(message.requestId, { ok: false });
            }
          })
          .catch(() => {
            if (server === opening) {
              server = null;
              running = false;
              startingRequest = null;
            }
            if (hub === sessionHub) replaceHub();
            void opening.stop();
            reply(message.requestId, { ok: false });
          });
        return;
      }
      case 'stop': {
        generation++;
        running = false;
        const closing = server;
        server = null;
        startingRequest = null;
        invitationRequests.clear();
        replaceHub();
        if (!closing) {
          reply(message.requestId, { ok: true });
          return;
        }
        void closing
          .stop()
          .then(() => reply(message.requestId, { ok: true }))
          .catch(() => reply(message.requestId, { ok: false }));
        return;
      }
      case 'restore':
        if (hub.restore(message.inputs)) {
          kept = message.inputs.map((input) => ({ ...input }));
          const ids = new Set(kept.map((input) => input.id));
          for (const id of invitationRequests.keys()) if (!ids.has(id)) invitationRequests.delete(id);
        }
        return;
      case 'cancel': {
        const sessionId = receiverRequests.get(message.requestId);
        if (sessionId) receivers.get(sessionId)?.lease.close();
        receiverRequests.delete(message.requestId);
        for (const [cameraId, requestId] of invitationRequests) {
          if (requestId !== message.requestId) continue;
          invitationRequests.delete(cameraId);
          hub.disconnect(cameraId);
        }
        if (startingRequest === message.requestId) {
          generation++;
          running = false;
          const closing = server;
          server = null;
          startingRequest = null;
          replaceHub();
          if (closing) void closing.stop();
        }
        return;
      }
      case 'disconnect':
        invitationRequests.delete(message.cameraId);
        hub.disconnect(message.cameraId);
        return;
      case 'cancel-invitation':
        invitationRequests.delete(message.cameraId);
        hub.cancelInvitation(message.cameraId);
        return;
      case 'invite': {
        const invitation = running ? hub.reinvite(message.cameraId) : null;
        if (invitation) invitationRequests.set(message.cameraId, message.requestId);
        reply(message.requestId, invitation ? { ok: true, invitation } : { ok: false });
        return;
      }
      case 'attach': {
        if (!running) {
          reply(message.requestId, { ok: false });
          return;
        }
        let sessionId: string | null = null;
        const lease = hub.attach(message.cameraId, {
          signal: (signal) => {
            if (sessionId) post({ type: 'signal', owner: message.owner, sessionId, signal });
          },
          closed: () => {
            if (!sessionId) return;
            receivers.delete(sessionId);
            receiverRequests.delete(message.requestId);
            post({ type: 'closed', owner: message.owner, sessionId });
          },
        });
        if (!lease) {
          reply(message.requestId, { ok: false });
          return;
        }
        sessionId = lease.sessionId;
        receivers.set(sessionId, { owner: message.owner, lease });
        receiverRequests.set(message.requestId, sessionId);
        reply(message.requestId, { ok: true, sessionId });
        return;
      }
      case 'signal': {
        const receiver = receivers.get(message.sessionId);
        if (receiver?.owner === message.owner) receiver.lease.signal(message.wire);
        return;
      }
      case 'playing': {
        const receiver = receivers.get(message.sessionId);
        if (receiver?.owner === message.owner) receiver.lease.playing(message.on);
        return;
      }
      case 'release': {
        const receiver = receivers.get(message.sessionId);
        if (receiver?.owner === message.owner) receiver.lease.close();
        return;
      }
      case 'owner-gone':
        for (const receiver of [...receivers.values()])
          if (receiver.owner === message.owner) receiver.lease.close();
    }
  };
}
