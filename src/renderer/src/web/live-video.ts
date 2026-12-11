import { api } from './device';

/*
 * A link to the video on the screens, made by Drashti for this phone or tablet and that video (alpha.28, a28-phone-4k):
 * a <video> cannot send the device's token, so it plays the file through this, only while the video is up.
 */

/** The link's address, or null when Drashti gives none (the video is no longer up, Drashti cannot be reached). */
export async function liveVideoLink(mediaId: string): Promise<string | null> {
  const r = await api<{ url: string }>(`/api/v1/media/${encodeURIComponent(mediaId)}/live-link`);
  return r.ok && typeof r.url === 'string' && r.url.startsWith('/api/v1/media/') ? r.url : null;
}
