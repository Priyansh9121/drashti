import { describe, expect, it, vi } from 'vitest';
import { WirelessCameraCapture } from './capture';

function media(audio = false) {
  const ended: (() => void)[] = [];
  const video = {
    readyState: 'live',
    stop: vi.fn(),
    addEventListener: (_name: string, callback: () => void) => ended.push(callback),
  };
  const microphone = { stop: vi.fn() };
  const stream = {
    getTracks: () => (audio ? [video, microphone] : [video]),
    getVideoTracks: () => [video],
    getAudioTracks: () => (audio ? [microphone] : []),
  } as unknown as MediaStream;
  return { stream, video, microphone, ended };
}
const deferred = () => {
  let resolve: (stream: MediaStream) => void = () => undefined;
  const promise = new Promise<MediaStream>((done) => {
    resolve = done;
  });
  return { promise, resolve: (stream: MediaStream) => resolve(stream) };
};

describe('wireless phone camera ownership', () => {
  it('never asks for camera permission just by constructing the controller', () => {
    const request = vi.fn();
    new WirelessCameraCapture({ secure: () => true, request });
    expect(request).not.toHaveBeenCalled();
  });
  it('refuses an insecure origin before requesting permission', async () => {
    const request = vi.fn();
    const capture = new WirelessCameraCapture({ secure: () => false, request });
    await expect(capture.start()).rejects.toThrow('secure connection');
    expect(request).not.toHaveBeenCalled();
  });
  it('requests video only with bounded frame rate, and releases it on stop', async () => {
    const found = media();
    const request = vi.fn().mockResolvedValue(found.stream);
    const capture = new WirelessCameraCapture({ secure: () => true, request });
    expect(await capture.start()).toBe(found.stream);
    expect(request).toHaveBeenCalledExactlyOnceWith({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
    });
    capture.stop();
    capture.stop();
    expect(capture.stream).toBeNull();
    expect(found.video.stop).toHaveBeenCalledOnce();
  });
  it('releases a permission grant that completes after the operator stopped it', async () => {
    const pending = deferred();
    const found = media();
    const capture = new WirelessCameraCapture({ secure: () => true, request: () => pending.promise });
    const start = capture.start();
    capture.stop();
    pending.resolve(found.stream);
    await expect(start).rejects.toThrow('replaced');
    expect(found.video.stop).toHaveBeenCalledOnce();
    expect(capture.stream).toBeNull();
  });
  it('a stale first grant cannot replace or close the newer active camera', async () => {
    const first = deferred();
    const second = deferred();
    const old = media();
    const current = media();
    const request = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const capture = new WirelessCameraCapture({ secure: () => true, request });
    const oldStart = capture.start();
    const newStart = capture.start({ facing: 'user', quality: 'high' });
    second.resolve(current.stream);
    await newStart;
    first.resolve(old.stream);
    await expect(oldStart).rejects.toThrow('replaced');
    expect(capture.stream).toBe(current.stream);
    expect(current.video.stop).not.toHaveBeenCalled();
    expect(old.video.stop).toHaveBeenCalledOnce();
  });
  it('does not accept an unexpected audio track', async () => {
    const found = media(true);
    const capture = new WirelessCameraCapture({
      secure: () => true,
      request: () => Promise.resolve(found.stream),
    });
    await expect(capture.start()).rejects.toThrow('video-only');
    expect(found.video.stop).toHaveBeenCalledOnce();
    expect(found.microphone.stop).toHaveBeenCalledOnce();
    expect(capture.stream).toBeNull();
  });
  it('releases the stream when the device ends its video track', async () => {
    const found = media();
    const capture = new WirelessCameraCapture({
      secure: () => true,
      request: () => Promise.resolve(found.stream),
    });
    await capture.start();
    found.ended[0]?.();
    expect(capture.stream).toBeNull();
    expect(found.video.stop).toHaveBeenCalledOnce();
  });
});

it('refuses a stream whose camera ended while permission was being granted', async () => {
  const found = media();
  found.video.readyState = 'ended';
  const capture = new WirelessCameraCapture({
    secure: () => true,
    request: () => Promise.resolve(found.stream),
  });
  await expect(capture.start()).rejects.toThrow('video-only');
  expect(found.video.stop).toHaveBeenCalledOnce();
  expect(capture.stream).toBeNull();
});

it('invalid settings do not stop the current camera or trigger another permission request', async () => {
  const found = media();
  const request = vi.fn().mockResolvedValue(found.stream);
  const capture = new WirelessCameraCapture({ secure: () => true, request });
  await capture.start();
  await expect(capture.start({ quality: 'unsupported' } as never)).rejects.toThrow();
  expect(capture.stream).toBe(found.stream);
  expect(found.video.stop).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledOnce();
});
