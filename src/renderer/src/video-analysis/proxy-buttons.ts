import type { VideoProxy } from '../../../shared/video-and-sound/video-copies';

/**
 * The lighter-copy panel's buttons (ProxyInfo.tsx): Stop while a copy is checked or prepared, and (N34 S2, alpha.27)
 * once it is ready where this computer can do without it, so showings play the original again; Retry once it is
 * stopped or failed.
 */
export function proxyButtons(proxy: VideoProxy | null): { stop: boolean; retry: boolean } {
  if (!proxy) return { stop: false, retry: false };
  return {
    stop:
      proxy.state === 'checking' ||
      proxy.state === 'waiting' ||
      proxy.state === 'preparing' ||
      (proxy.state === 'ready' && proxy.stoppable === true),
    retry: proxy.state === 'failed' || proxy.state === 'stopped',
  };
}
