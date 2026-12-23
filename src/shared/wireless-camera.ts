import { z } from 'zod';

/** Bounded signaling only; authentication and device identity come from the paired transport, never this payload. */
export const CAMERA_SIGNAL_MAX_BYTES = 72 * 1024;
export const CAMERA_ICE_MAX = 64;
export const cameraIdSchema = z.uuid();
const sessionId = cameraIdSchema;
const sdp = z
  .string()
  .min(1)
  .max(64 * 1024);
const candidate = z
  .object({
    candidate: z.string().max(4096),
    sdpMid: z.string().max(256).nullable(),
    sdpMLineIndex: z.number().int().min(0).max(255).nullable(),
    usernameFragment: z.string().max(256).nullable().optional(),
  })
  .strict();
export const cameraSignalSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('offer'), sessionId, sdp }).strict(),
  z.object({ type: z.literal('answer'), sessionId, sdp }).strict(),
  z.object({ type: z.literal('ice'), sessionId, candidate }).strict(),
  z.object({ type: z.literal('stop'), sessionId }).strict(),
]);
export type CameraSignal = z.infer<typeof cameraSignalSchema>;

/** A bounded set of simultaneous phones, with independent sessions for the pages drawing each input. */
export const CAMERA_INPUTS_MAX = 8;
export const CAMERA_RECEIVERS_MAX = 8;
export const CAMERA_INVITATION_MS = 2 * 60 * 1000;
/** Drashti says a word to each camera phone this often; one that hears nothing for longer than two of them has lost it. */
export const CAMERA_HERE_MS = 20_000;
export const CAMERA_SILENT_MS = 2 * CAMERA_HERE_MS + 5000;
export const CAMERA_SESSION_PROTOCOL = 'drashti-camera-v1';
const credential = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
export const cameraPhoneMessageSchema = z.union([
  z.object({ type: z.literal('join'), invitation: credential }).strict(),
  z.object({ type: z.literal('resume'), cameraId: sessionId, credential }).strict(),
  z.object({ type: z.literal('ready'), ready: z.boolean() }).strict(),
  cameraSignalSchema,
]);
export type CameraPhoneMessage = z.infer<typeof cameraPhoneMessageSchema>;
const cameraServerMessageSchema = z.union([
  z.object({ type: z.literal('here') }).strict(),
  z.object({ type: z.literal('paired'), cameraId: sessionId, credential: credential.optional() }).strict(),
  cameraSignalSchema,
]);
export type CameraServerMessage = z.infer<typeof cameraServerMessageSchema>;

/** Public operator state never contains an admission credential, address, SDP or ICE candidate. */
export interface WirelessCameraView {
  id: string;
  name: string;
  state: 'waiting' | 'ready' | 'streaming' | 'disconnected';
  receivers: number;
}

/** Measure the complete UTF-8 wire message before parsing, including escaped Unicode and all fields. */
export function readCameraSignal(wire: string): CameraSignal | null {
  if (
    wire.length > CAMERA_SIGNAL_MAX_BYTES ||
    new TextEncoder().encode(wire).byteLength > CAMERA_SIGNAL_MAX_BYTES
  )
    return null;
  try {
    const result = cameraSignalSchema.safeParse(JSON.parse(wire) as unknown);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function readCameraPhoneMessage(wire: string): CameraPhoneMessage | null {
  if (
    wire.length > CAMERA_SIGNAL_MAX_BYTES ||
    new TextEncoder().encode(wire).byteLength > CAMERA_SIGNAL_MAX_BYTES
  )
    return null;
  try {
    const result = cameraPhoneMessageSchema.safeParse(JSON.parse(wire) as unknown);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function readCameraServerMessage(wire: string): CameraServerMessage | null {
  if (
    wire.length > CAMERA_SIGNAL_MAX_BYTES ||
    new TextEncoder().encode(wire).byteLength > CAMERA_SIGNAL_MAX_BYTES
  )
    return null;
  try {
    const result = cameraServerMessageSchema.safeParse(JSON.parse(wire) as unknown);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** A per-computer capture key carried by existing named inputs. It contains no address or admission secret. */
export function wirelessCameraDevice(cameraId: string): string {
  return `drashti-camera:${sessionId.parse(cameraId)}`;
}

export function wirelessCameraId(device: string | null): string | null {
  if (device === null) return null;
  const match = /^drashti-camera:([0-9a-f-]+)$/iu.exec(device);
  const parsed = sessionId.safeParse(match?.[1]);
  return parsed.success ? parsed.data : null;
}

/** A phone answers the receiver's offer; neither side may substitute another signaling session. */
export function acceptsCameraSignal(
  signal: CameraSignal,
  session: string,
  from: 'phone' | 'receiver',
): boolean {
  return (
    signal.sessionId === session &&
    (signal.type === 'ice' ||
      signal.type === 'stop' ||
      (from === 'phone' ? signal.type === 'answer' : signal.type === 'offer'))
  );
}

export const cameraCaptureOptionsSchema = z
  .object({
    facing: z.enum(['user', 'environment']).default('environment'),
    quality: z.enum(['auto', 'high']).default('auto'),
    deviceId: z.string().min(1).max(512).optional(),
  })
  .strict();
export type CameraCaptureOptions = z.input<typeof cameraCaptureOptionsSchema>;
export interface CameraCaptureConstraints {
  audio: false;
  video: {
    deviceId?: { exact: string };
    facingMode?: { ideal: 'user' | 'environment' };
    width: { ideal: number };
    height: { ideal: number };
    frameRate: { ideal: number; max: number };
  };
}
export function cameraCaptureConstraints(raw: CameraCaptureOptions): CameraCaptureConstraints {
  const options = cameraCaptureOptionsSchema.parse(raw);
  return {
    audio: false,
    video: {
      ...(options.deviceId
        ? { deviceId: { exact: options.deviceId } }
        : { facingMode: { ideal: options.facing } }),
      width: { ideal: options.quality === 'high' ? 1920 : 1280 },
      height: { ideal: options.quality === 'high' ? 1080 : 720 },
      frameRate: { ideal: 30, max: 30 },
    },
  };
}
