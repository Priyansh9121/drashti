import { describe, expect, it } from 'vitest';
import { acceptsCameraSignal, cameraCaptureConstraints, readCameraSignal } from './wireless-camera';
const session = ['11111111', '1111', '4111', '8111', '111111111111'].join('-');
const other = ['22222222', '2222', '4222', '8222', '222222222222'].join('-');
const encode = (value: unknown) => JSON.stringify(value);

describe('bounded camera signaling and capture settings', () => {
  it('binds each direction and rejects a stale session', () => {
    const offer = { type: 'offer' as const, sessionId: session, sdp: 'v=0\r\ns=Placeholder camera\r\n' };
    expect(readCameraSignal(encode(offer))).toEqual(offer);
    expect(acceptsCameraSignal(offer, session, 'receiver')).toBe(true);
    expect(acceptsCameraSignal(offer, session, 'phone')).toBe(false);
    expect(acceptsCameraSignal({ ...offer, type: 'answer' }, session, 'phone')).toBe(true);
    expect(acceptsCameraSignal({ ...offer, type: 'answer' }, other, 'phone')).toBe(false);
  });
  it('rejects identity injection, extra fields and invalid candidate indices', () => {
    for (const value of [
      null,
      [],
      { type: 'stop', sessionId: session, deviceId: 'another-device' },
      { type: 'offer', sessionId: session, sdp: '' },
      {
        type: 'ice',
        sessionId: session,
        candidate: { candidate: 'Placeholder', sdpMid: null, sdpMLineIndex: -1 },
      },
    ])
      expect(readCameraSignal(encode(value))).toBeNull();
    expect(readCameraSignal('not JSON')).toBeNull();
  });
  it('bounds the complete UTF-8 message and SDP, including escaped Unicode payloads', () => {
    expect(
      readCameraSignal(encode({ type: 'offer', sessionId: session, sdp: 'x'.repeat(65536) })),
    ).not.toBeNull();
    expect(
      readCameraSignal(encode({ type: 'offer', sessionId: session, sdp: 'x'.repeat(65537) })),
    ).toBeNull();
    expect(
      readCameraSignal(encode({ type: 'offer', sessionId: session, sdp: 'અ'.repeat(30000) })),
    ).toBeNull();
  });
  it('uses an explicitly selected device without also requesting a conflicting facing mode', () => {
    const constraints = cameraCaptureConstraints({ deviceId: 'Placeholder camera', quality: 'high' });
    expect(constraints.audio).toBe(false);
    expect(constraints.video).toEqual({
      deviceId: { exact: 'Placeholder camera' },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30, max: 30 },
    });
    expect(() => cameraCaptureConstraints({ deviceId: '' })).toThrow();
  });
});
