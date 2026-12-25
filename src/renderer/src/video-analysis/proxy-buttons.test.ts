import { describe, expect, it } from 'vitest';
import type { VideoProxy } from '../../../shared/video-and-sound/video-copies';
import { proxyButtons } from './proxy-buttons';

/*
 * The lighter-copy panel's buttons (ProxyInfo.tsx). N34 S2 (alpha.27): a ready copy this computer can do without (main
 * says `stoppable`: it is not slow) offers Stop, so showings play the original again; Retry then uses the same copy.
 */

const proxy = (state: VideoProxy['state'], stoppable?: boolean): VideoProxy => ({
  mediaId: 'placeholder-video',
  state,
  required: true,
  readyMediaId: state === 'ready' ? 'placeholder-copy' : null,
  progress: null,
  width: 1920,
  height: 1080,
  note: null,
  message: null,
  ...(stoppable === undefined ? {} : { stoppable }),
});

describe('the lighter-copy panel’s buttons', () => {
  it('offer Stop while a copy is checked or prepared, Retry once it is stopped or failed, as before', () => {
    for (const state of ['checking', 'waiting', 'preparing'] as const)
      expect(proxyButtons(proxy(state))).toEqual({ stop: true, retry: false });
    for (const state of ['stopped', 'failed'] as const)
      expect(proxyButtons(proxy(state))).toEqual({ stop: false, retry: true });
    expect(proxyButtons(proxy('not-needed'))).toEqual({ stop: false, retry: false });
    expect(proxyButtons(null)).toEqual({ stop: false, retry: false });
  });
  it('offer Stop for a ready copy only where this computer can do without it', () => {
    expect(proxyButtons(proxy('ready', true))).toEqual({ stop: true, retry: false });
    expect(proxyButtons(proxy('ready', false))).toEqual({ stop: false, retry: false });
    expect(proxyButtons(proxy('ready'))).toEqual({ stop: false, retry: false });
  });
});
