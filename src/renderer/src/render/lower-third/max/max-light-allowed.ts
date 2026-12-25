import { SOFTWARE_RENDERER } from '../../../../../shared/screens/capability-profile';
import { maxEffectsAllowed, webglReading } from '../../warm-up/capability';

/**
 * Whether this page may play a Max lower third's light (alpha.28): only a Drashti window that plays media (a phone's
 * page has no Drashti bridge; the studio's plays no media) on a computer with a graphics chip (no software renderer). Elsewhere the same template plays its Pro
 * version (the owner, 10 Dec 2026: "Show its Pro version"). Asked once a page, when a Max lower third first draws.
 * WebGL's renderer comes from the page's one capability probe (render/warm-up/capability.ts, sc-plow), and a computer that is
 * not capable (its clips are VP9 with alpha, decoded without the graphics chip's help on an Intel Mac) plays the Pro
 * version too.
 */
let allowed: boolean | undefined;

export function maxLightAllowed(): boolean {
  if (allowed !== undefined) return allowed;
  allowed = false;
  if (typeof window === 'undefined' || !('drashti' in window)) return allowed;
  // A page that plays no media (the Lower Thirds studio): its preview shows the Pro version.
  const policy =
    document.querySelector<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy"]')?.content ?? '';
  if (policy.includes("media-src 'none'")) return allowed;
  try {
    const renderer = webglReading()?.renderer ?? '';
    allowed = renderer !== '' && !SOFTWARE_RENDERER.test(renderer) && maxEffectsAllowed();
  } catch {
    allowed = false;
  }
  return allowed;
}
