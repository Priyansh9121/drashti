import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  acceptsCameraSignal,
  cameraIdSchema,
  CAMERA_ICE_MAX,
  CAMERA_INPUTS_MAX,
  CAMERA_INVITATION_MS,
  CAMERA_RECEIVERS_MAX,
  readCameraPhoneMessage,
  readCameraSignal,
  type CameraServerMessage,
  type CameraSignal,
  type WirelessCameraView,
} from '../../shared/phones/wireless-camera';
import { videoInputNameSchema, sameInputName } from '../../shared/video-and-sound/video-inputs';
import { RateLimiter, steadyNow, timeLeft } from '../network/server/limits';

export interface CameraPhoneConnection {
  /** False means the bounded transport cannot accept this message. */
  send(message: CameraServerMessage): boolean;
  close(): void;
}
export interface CameraReceiverConnection {
  signal(message: CameraSignal): void;
  closed(): void;
}
export interface CameraInvitation {
  cameraId: string;
  secret: string;
  expiresAt: number;
}
export interface CameraPhoneLease {
  cameraId: string;
  receive(wire: string): boolean;
  closed(): void;
}
export interface CameraReceiverLease {
  sessionId: string;
  signal(wire: string): boolean;
  /** Only a Main-owned receiver reports whether its media connection is live. */
  playing(on: boolean): void;
  close(): void;
}
interface Phone {
  connection: CameraPhoneConnection;
  key: string;
}
interface Receiver {
  id: string;
  connection: CameraReceiverConnection;
  offered: boolean;
  answered: boolean;
  phoneIce: number;
  receiverIce: number;
  playing: boolean;
}
interface Camera {
  id: string;
  name: string;
  invitation: { digest: Buffer; left: () => number } | null;
  credential: Buffer | null;
  phone: Phone | null;
  ready: boolean;
  receivers: Map<string, Receiver>;
}
const digest = (secret: string): Buffer => createHash('sha256').update(secret).digest();
const token = (): string => randomBytes(32).toString('base64url');
const credentialIs = (secret: string, expected: Buffer | null): boolean =>
  typeof secret === 'string' &&
  /^[A-Za-z0-9_-]{43}$/u.test(secret) &&
  expected !== null &&
  timingSafeEqual(digest(secret), expected);

/**
 * Main owns camera identity, admission and routing. A phone has camera-only authority; it can answer only offers
 * made for its own current socket. A receiver lease belongs to its trusted Main caller, never a network payload.
 * No secret survives this process and no video passes through this signaling hub.
 */
export class CameraSignalingHub {
  private readonly cameras = new Map<string, Camera>();
  private readonly limits: RateLimiter;
  constructor(
    private readonly changed: (view: WirelessCameraView[]) => void,
    /** A clock nobody can set: an invitation ends by it, or by the computer's own if that comes first. */
    private readonly now: () => number = steadyNow,
  ) {
    this.limits = new RateLimiter(64, 128, now);
  }

  view(): WirelessCameraView[] {
    return [...this.cameras.values()].map((camera) => ({
      id: camera.id,
      name: camera.name,
      state: [...camera.receivers.values()].some((receiver) => receiver.playing)
        ? 'streaming'
        : camera.ready && camera.phone
          ? 'ready'
          : camera.phone || (camera.invitation && camera.invitation.left() > 0)
            ? 'waiting'
            : 'disconnected',
      receivers: camera.receivers.size,
    }));
  }

  /** Main restores its own named input keys. This creates no invitation, credential or camera permission. */
  restore(inputs: readonly { id: string; name: string }[]): boolean {
    if (inputs.length > CAMERA_INPUTS_MAX) return false;
    const checked: { id: string; name: string }[] = [];
    for (const input of inputs) {
      const id = cameraIdSchema.safeParse(input.id);
      const name = videoInputNameSchema.safeParse(input.name);
      if (
        !id.success ||
        !name.success ||
        checked.some((other) => other.id === id.data || sameInputName(other.name, name.data))
      )
        return false;
      checked.push({ id: id.data, name: name.data });
    }
    const ids = new Set(checked.map((input) => input.id));
    for (const camera of [...this.cameras.values()]) {
      if (ids.has(camera.id)) continue;
      this.cameras.delete(camera.id);
      this.disconnectCamera(camera);
    }
    for (const input of checked) {
      const camera = this.cameras.get(input.id);
      if (camera) camera.name = input.name;
      else
        this.cameras.set(input.id, {
          ...input,
          invitation: null,
          credential: null,
          phone: null,
          ready: false,
          receivers: new Map(),
        });
    }
    this.changed(this.view());
    return true;
  }

  invite(name: string): CameraInvitation | null {
    const parsed = videoInputNameSchema.safeParse(name);
    if (
      !parsed.success ||
      this.cameras.size >= CAMERA_INPUTS_MAX ||
      [...this.cameras.values()].some((camera) => sameInputName(camera.name, parsed.data))
    )
      return null;
    const camera: Camera = {
      id: randomUUID(),
      name: parsed.data,
      invitation: null,
      credential: null,
      phone: null,
      ready: false,
      receivers: new Map(),
    };
    this.cameras.set(camera.id, camera);
    return this.newInvitation(camera);
  }

  /** Closing a pairing card revokes its unused invitation, while an admitted phone keeps its capture. */
  cancelInvitation(cameraId: string): void {
    const camera = this.cameras.get(cameraId);
    if (!camera?.invitation) return;
    camera.invitation = null;
    this.changed(this.view());
  }

  /** A fresh invitation revokes the old phone and every old in-flight signaling operation synchronously. */
  reinvite(cameraId: string): CameraInvitation | null {
    const camera = this.cameras.get(cameraId);
    if (!camera) return null;
    this.disconnectCamera(camera);
    return this.newInvitation(camera);
  }

  private newInvitation(camera: Camera): CameraInvitation {
    const secret = token();
    camera.invitation = { digest: digest(secret), left: timeLeft(CAMERA_INVITATION_MS, Date.now, this.now) };
    this.changed(this.view());
    // By the computer's clock, which Main and the window go by.
    return { cameraId: camera.id, secret, expiresAt: Date.now() + CAMERA_INVITATION_MS };
  }

  /** Called only after an adapter has required trusted HTTPS, exact Origin, local peer and bounded framing. */
  admit(wire: string, connection: CameraPhoneConnection): CameraPhoneLease | null {
    const message = readCameraPhoneMessage(wire);
    if (!message || (message.type !== 'join' && message.type !== 'resume')) return null;
    let camera: Camera | undefined;
    let credential: string | undefined;
    if (message.type === 'join') {
      camera = [...this.cameras.values()].find(
        (candidate) =>
          candidate.invitation !== null &&
          candidate.invitation.left() > 0 &&
          credentialIs(message.invitation, candidate.invitation.digest),
      );
      if (!camera) return null;
      // Consume the invitation before calling any transport callback.
      camera.invitation = null;
      credential = token();
      camera.credential = digest(credential);
    } else {
      camera = this.cameras.get(message.cameraId);
      if (!camera || !credentialIs(message.credential, camera.credential)) return null;
    }
    const admitted = camera;
    this.dropPhone(admitted);
    const phone: Phone = { connection, key: randomUUID() };
    admitted.phone = phone;
    const current = () => this.cameras.get(admitted.id) === admitted && admitted.phone === phone;
    if (
      !this.sendPhone(admitted, {
        type: 'paired',
        cameraId: admitted.id,
        ...(credential ? { credential } : {}),
      })
    )
      return null;
    this.changed(this.view());
    return {
      cameraId: admitted.id,
      receive: (raw) => {
        if (!current()) return false;
        const signal = readCameraPhoneMessage(raw);
        if (!signal || signal.type === 'join' || signal.type === 'resume' || !this.limits.take(phone.key)) {
          this.dropPhone(admitted);
          this.changed(this.view());
          return false;
        }
        if (signal.type === 'ready') {
          admitted.ready = signal.ready;
          if (!signal.ready) this.closeReceivers(admitted);
          this.changed(this.view());
          return true;
        }
        const receiver = admitted.receivers.get(signal.sessionId);
        // ICE/answers already in flight may arrive after a receiver was closed. They have no route or authority,
        // and must not disconnect this phone's other live receivers. The phone-wide rate bound still applies.
        if (!receiver) return true;
        if (
          !admitted.ready ||
          !acceptsCameraSignal(signal, receiver.id, 'phone') ||
          (signal.type === 'answer' && (!receiver.offered || receiver.answered)) ||
          (signal.type === 'ice' && (!receiver.offered || ++receiver.phoneIce > CAMERA_ICE_MAX))
        )
          return false;
        if (signal.type === 'answer') receiver.answered = true;
        if (signal.type === 'stop') this.closeReceiver(admitted, receiver, false);
        else {
          try {
            receiver.connection.signal(signal);
          } catch {
            this.closeReceiver(admitted, receiver, true);
            return false;
          }
        }
        return true;
      },
      closed: () => {
        if (!current()) return;
        this.dropPhone(admitted);
        this.changed(this.view());
      },
    };
  }

  attach(cameraId: string, connection: CameraReceiverConnection): CameraReceiverLease | null {
    const camera = this.cameras.get(cameraId);
    if (!camera?.phone || !camera.ready || camera.receivers.size >= CAMERA_RECEIVERS_MAX) return null;
    const receiver: Receiver = {
      id: randomUUID(),
      connection,
      offered: false,
      answered: false,
      phoneIce: 0,
      receiverIce: 0,
      playing: false,
    };
    camera.receivers.set(receiver.id, receiver);
    this.changed(this.view());
    const current = () =>
      camera.receivers.get(receiver.id) === receiver && this.cameras.get(cameraId) === camera;
    return {
      sessionId: receiver.id,
      signal: (raw) => {
        if (!current()) return false;
        const signal = readCameraSignal(raw);
        if (
          !signal ||
          !acceptsCameraSignal(signal, receiver.id, 'receiver') ||
          (signal.type === 'offer' && receiver.offered) ||
          (signal.type === 'ice' && (!receiver.offered || ++receiver.receiverIce > CAMERA_ICE_MAX)) ||
          !this.limits.take(receiver.id)
        ) {
          this.closeReceiver(camera, receiver, true);
          return false;
        }
        if (signal.type === 'offer') receiver.offered = true;
        if (signal.type === 'stop') this.closeReceiver(camera, receiver, true);
        else if (!this.sendPhone(camera, signal)) return false;
        return true;
      },
      playing: (on) => {
        if (!current() || !receiver.answered || receiver.playing === on) return;
        receiver.playing = on;
        this.changed(this.view());
      },
      close: () => {
        if (current()) this.closeReceiver(camera, receiver, true);
      },
    };
  }

  rename(cameraId: string, name: string): boolean {
    const camera = this.cameras.get(cameraId);
    const parsed = videoInputNameSchema.safeParse(name);
    if (
      !camera ||
      !parsed.success ||
      [...this.cameras.values()].some((other) => other !== camera && sameInputName(other.name, parsed.data))
    )
      return false;
    camera.name = parsed.data;
    this.changed(this.view());
    return true;
  }

  disconnect(cameraId: string): void {
    const camera = this.cameras.get(cameraId);
    if (!camera) return;
    this.disconnectCamera(camera);
    this.changed(this.view());
  }

  forget(cameraId: string): void {
    const camera = this.cameras.get(cameraId);
    if (!camera) return;
    this.cameras.delete(cameraId);
    this.disconnectCamera(camera);
    this.changed(this.view());
  }

  stop(): void {
    const all = [...this.cameras.values()];
    this.cameras.clear();
    for (const camera of all) this.disconnectCamera(camera);
    this.changed([]);
  }

  private disconnectCamera(camera: Camera): void {
    camera.invitation = null;
    camera.credential = null;
    this.dropPhone(camera);
  }

  private sendPhone(camera: Camera, message: CameraServerMessage): boolean {
    const phone = camera.phone;
    if (!phone) return false;
    try {
      if (phone.connection.send(message)) return true;
    } catch {
      // A gone or full transport owns no camera/receiver lease after this call.
    }
    this.dropPhone(camera);
    this.changed(this.view());
    return false;
  }

  private dropPhone(camera: Camera): void {
    const phone = camera.phone;
    camera.phone = null;
    camera.ready = false;
    this.closeReceivers(camera);
    if (!phone) return;
    this.limits.forget(phone.key);
    try {
      phone.connection.close();
    } catch {
      // Revoked before close: a transport failure cannot restore its authority.
    }
  }

  private closeReceivers(camera: Camera): void {
    for (const receiver of [...camera.receivers.values()]) this.closeReceiver(camera, receiver, false);
  }

  private closeReceiver(camera: Camera, receiver: Receiver, tellPhone: boolean): void {
    if (camera.receivers.get(receiver.id) !== receiver) return;
    camera.receivers.delete(receiver.id);
    this.limits.forget(receiver.id);
    try {
      receiver.connection.closed();
    } catch {
      // The revoked receiver cannot keep a route alive by throwing during cleanup.
    }
    if (tellPhone) this.sendPhone(camera, { type: 'stop', sessionId: receiver.id });
    this.changed(this.view());
  }
}
