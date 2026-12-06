import { z } from 'zod';

/** Bounded signaling only; authentication and device identity come from the paired transport, never this payload. */
export const CAMERA_SIGNAL_MAX_BYTES = 72 * 1024;
export const CAMERA_ICE_MAX = 64;
const sessionId = z.uuid();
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
