import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAMERA_SESSION_PROTOCOL } from '../../../shared/phones/wireless-camera';
import { CameraPhoneClient, type CameraResume } from './phone-client';
import { WirelessCameraSender } from './sender';
import { WirelessCameraCapture } from './capture';

const CAMERA = ['11111111', '1111', '4111', '8111', '111111111111'].join('-');
const INVITATION = 'placeholder'.padEnd(43, '-');
const CREDENTIAL = 'placeholder-resume'.padEnd(43, '-');
class Track extends EventTarget {
  kind = 'video';
  readyState = 'live';
  muted = false;
  stop = vi.fn(() => {
    this.readyState = 'ended';
  });
}
class Socket {
  readyState = 0;
  bufferedAmount = 0;
  protocol = CAMERA_SESSION_PROTOCOL;
  onopen: WebSocket['onopen'] = null;
  onmessage: WebSocket['onmessage'] = null;
  onerror: WebSocket['onerror'] = null;
  onclose: WebSocket['onclose'] = null;
  send = vi.fn((_message: string) => undefined);
  close = vi.fn(() => {
    this.readyState = 3;
  });
  open(): void {
    this.readyState = 1;
    this.onopen?.call(this as unknown as WebSocket, {} as Event);
  }
  message(value: unknown): void {
    this.onmessage?.call(this as unknown as WebSocket, { data: JSON.stringify(value) } as MessageEvent);
  }
  lose(code = 1006): void {
    this.readyState = 3;
    this.onclose?.call(this as unknown as WebSocket, { code } as CloseEvent);
  }
}
const active: CameraPhoneClient[] = [];
afterEach(() => {
  for (const client of active.splice(0)) client.close();
  vi.useRealTimers();
});
function fixture(secure = true) {
  let visible = true;
  let saved: CameraResume | null = null;
  const sockets: Socket[] = [];
  const track = new Track();
  const stream = {
    getVideoTracks: () => [track as unknown as MediaStreamTrack],
    getAudioTracks: () => [],
    getTracks: () => [track as unknown as MediaStreamTrack],
  } as unknown as MediaStream;
  const request = vi.fn((_constraints: MediaStreamConstraints) => Promise.resolve(stream));
  const capture = new WirelessCameraCapture({ secure: () => secure, request });
  const socket = vi.fn((_url: string, _protocol: string) => {
    const made = new Socket();
    sockets.push(made);
    return made as unknown as WebSocket;
  });
  const store = {
    read: () => saved,
    write: (value: CameraResume) => {
      saved = value;
    },
    clear: () => {
      saved = null;
    },
  };
  const client = new CameraPhoneClient(
    'https://cameras.example:8742',
    vi.fn(),
    { secure: () => secure, visible: () => visible, socket, store },
    (send, changed) => new WirelessCameraSender(send, changed, capture),
  );
  active.push(client);
  const paired = () => {
    const current = sockets.at(-1);
    if (!current) throw new Error('Expected a socket');
    current.open();
    current.message({ type: 'paired', cameraId: CAMERA, credential: CREDENTIAL });
    return current;
  };
  return {
    client,
    socket,
    sockets,
    track,
    stream,
    request,
    paired,
    hide: () => {
      visible = false;
      client.hidden();
    },
    show: () => {
      visible = true;
      client.visible();
    },
    saved: () => saved,
  };
}

describe('the phone camera connection and permission boundary', () => {
  it('connects only to exact-origin WSS and never asks for capture while pairing or reporting status', async () => {
    const f = fixture();
    f.client.connect(INVITATION);
    expect(f.socket).toHaveBeenCalledExactlyOnceWith(
      'wss://cameras.example:8742/camera-signal',
      CAMERA_SESSION_PROTOCOL,
    );
    const socket = f.paired();
    expect(JSON.parse(socket.send.mock.calls[0]?.[0] ?? 'null') as unknown).toEqual({
      type: 'join',
      invitation: INVITATION,
    });
    expect(f.request).not.toHaveBeenCalled();
    expect(f.client.snapshot.connection).toBe('connected');
    expect(JSON.stringify(f.client.snapshot)).not.toContain(CREDENTIAL);
    expect(JSON.stringify(f.client.snapshot)).not.toContain(INVITATION);
    expect(f.saved()).toEqual({ cameraId: CAMERA, credential: CREDENTIAL });
    await f.client.startCamera();
    expect(f.request).toHaveBeenCalledOnce();
    expect(f.request.mock.calls[0]?.[0]).toEqual({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
    });
    f.client.stopCamera();
    expect(f.track.stop).toHaveBeenCalledOnce();
  });

  it('refuses insecure or unusable links before either a socket or a camera permission prompt', async () => {
    const f = fixture(false);
    f.client.connect(INVITATION);
    expect(f.client.snapshot.connection).toBe('unavailable');
    expect(f.socket).not.toHaveBeenCalled();
    await expect(f.client.startCamera()).rejects.toThrow('Reconnect');
    expect(f.request).not.toHaveBeenCalled();
    expect(() => new CameraPhoneClient('http://cameras.example:8742', vi.fn())).toThrow('secure camera link');
    const other = fixture();
    other.client.connect('not an invitation');
    expect(other.socket).not.toHaveBeenCalled();
    expect(other.request).not.toHaveBeenCalled();
  });

  it('reconnects a network loss with its bound credential and cannot be stopped by an old socket’s later event', async () => {
    vi.useFakeTimers();
    const f = fixture();
    f.client.connect(INVITATION);
    const old = f.paired();
    await f.client.startCamera();
    const lateClose = old.onclose;
    old.lose();
    expect(f.client.snapshot.connection).toBe('disconnected');
    expect(f.track.stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    const current = f.sockets.at(-1);
    if (!current || current === old) throw new Error('Expected a replacement socket');
    current.open();
    expect(JSON.parse(current.send.mock.calls[0]?.[0] ?? 'null') as unknown).toEqual({
      type: 'resume',
      cameraId: CAMERA,
      credential: CREDENTIAL,
    });
    current.message({ type: 'paired', cameraId: CAMERA });
    lateClose?.call(old as unknown as WebSocket, { code: 1008 } as CloseEvent);
    expect(f.client.snapshot.connection).toBe('connected');
    expect(f.client.snapshot.capture.stream).toBe(f.stream);
    expect(f.track.stop).not.toHaveBeenCalled();
    expect(f.request).toHaveBeenCalledOnce();
  });

  it('a Wi-Fi gone without a word is noticed, and the camera comes back by itself (alpha.31)', async () => {
    vi.useFakeTimers();
    const f = fixture();
    f.client.connect(INVITATION);
    const old = f.paired();
    await f.client.startCamera();
    // Ten quiet minutes with Drashti there: the one connection stays.
    for (let i = 0; i < 30; i++) {
      await vi.advanceTimersByTimeAsync(20_000);
      old.message({ type: 'here' });
    }
    expect(f.client.snapshot.connection).toBe('connected');
    expect(f.sockets).toHaveLength(1);
    // Then not a word more, not even that it closed.
    await vi.advanceTimersByTimeAsync(50_000);
    expect(f.client.snapshot.connection, 'said over a connection long gone').not.toBe('connected');
    expect(f.sockets, 'tried again').toHaveLength(2);
    // A try that hangs is given up for the next one too, for as long as it takes.
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(f.sockets.length).toBeGreaterThan(8);
    const current = f.sockets.at(-1);
    if (current?.readyState === 3) await vi.advanceTimersByTimeAsync(15_000);
    const back = f.sockets.at(-1);
    if (!back) throw new Error('Expected a replacement socket');
    back.open();
    expect(JSON.parse(back.send.mock.calls[0]?.[0] ?? 'null') as unknown).toMatchObject({ type: 'resume' });
    back.message({ type: 'paired', cameraId: CAMERA });
    old.message({ type: 'here' });
    expect(f.client.snapshot.connection).toBe('connected');
    expect(JSON.parse(back.send.mock.calls[1]?.[0] ?? 'null') as unknown).toEqual({
      type: 'ready',
      ready: true,
    });
    expect(f.track.stop).not.toHaveBeenCalled();
    expect(f.request).toHaveBeenCalledOnce();
  });

  it('a policy revoke or hidden page stops capture, and returning to the tab never recaptures automatically', async () => {
    const f = fixture();
    f.client.connect(INVITATION);
    f.paired();
    await f.client.startCamera();
    f.hide();
    expect(f.track.stop).toHaveBeenCalledOnce();
    expect(f.client.snapshot.capture.state).toBe('off');
    f.show();
    const socket = f.sockets.at(-1);
    if (!socket) throw new Error('Expected a resumed connection');
    socket.open();
    socket.message({ type: 'paired', cameraId: CAMERA });
    expect(f.request).toHaveBeenCalledOnce();
    expect(f.client.snapshot.capture.stream).toBeNull();
    socket.lose(1008);
    expect(f.client.snapshot.connection).toBe('unavailable');
    expect(f.saved()).toBeNull();
    expect(f.request).toHaveBeenCalledOnce();
  });
});
