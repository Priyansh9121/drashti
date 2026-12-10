/**
 * Whether this page may play a Max lower third's light (alpha.28): only a Drashti window that plays media (a phone's
 * page has no Drashti bridge; the studio's plays no media) on a computer with a graphics chip (no software renderer). Elsewhere the same template plays its Pro
 * version (the owner, 10 Dec 2026: "Show its Pro version"). Asked once a page, when a Max lower third first draws.
 */
let allowed: boolean | undefined;

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/iu;

export function maxLightAllowed(): boolean {
  if (allowed !== undefined) return allowed;
  allowed = false;
  if (typeof window === 'undefined' || !('drashti' in window)) return allowed;
  // A page that plays no media (the Lower Thirds studio): its preview shows the Pro version.
  const policy =
    document.querySelector<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy"]')?.content ?? '';
  if (policy.includes("media-src 'none'")) return allowed;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return allowed;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    allowed = renderer !== '' && !SOFTWARE.test(renderer);
  } catch {
    allowed = false;
  }
  return allowed;
}
