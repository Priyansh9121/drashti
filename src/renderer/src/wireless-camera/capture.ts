import { cameraCaptureConstraints, type CameraCaptureOptions } from '../../../shared/phones/wireless-camera';

interface CaptureDeps {
  secure(): boolean;
  request(constraints: MediaStreamConstraints): Promise<MediaStream>;
}
const browser: CaptureDeps = {
  secure: () => {
    const devices = Reflect.get(navigator, 'mediaDevices') as MediaDevices | undefined;
    return globalThis.isSecureContext && typeof devices?.getUserMedia === 'function';
  },
  request: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
};
const release = (stream: MediaStream) => {
  for (const track of stream.getTracks()) track.stop();
};

/** One phone's camera. Permission is requested only by start(), never by loading or constructing this module. */
export class WirelessCameraCapture {
  private generation = 0;
  private active: MediaStream | null = null;
  constructor(private readonly deps: CaptureDeps = browser) {}
  get stream(): MediaStream | null {
    return this.active;
  }

  async start(options: CameraCaptureOptions = {}): Promise<MediaStream> {
    const constraints = cameraCaptureConstraints(options);
    if (!this.deps.secure())
      throw new Error('Camera access needs a secure connection. Reopen the secure camera link.');
    this.stop();
    const generation = this.generation;
    const stream = await this.deps.request(constraints);
    if (generation !== this.generation) {
      release(stream);
      throw new Error('This camera connection was replaced.');
    }
    const video = stream.getVideoTracks()[0];
    if (
      stream.getVideoTracks().length !== 1 ||
      stream.getAudioTracks().length !== 0 ||
      video?.readyState !== 'live'
    ) {
      release(stream);
      throw new Error('The device did not provide a video-only camera stream.');
    }
    this.active = stream;
    video.addEventListener(
      'ended',
      () => {
        if (this.active === stream) this.stop();
      },
      { once: true },
    );
    return stream;
  }

  /** Safe during a permission prompt: a late grant is immediately released instead of reviving an old session. */
  stop(): void {
    this.generation++;
    const stream = this.active;
    this.active = null;
    if (stream) release(stream);
  }
}
