import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * A Max lower third's light (alpha.28's VP9-with-alpha clips) asks the page's one capability probe (sc-plow): as
 * before wherever Main pins capable, and its Pro version on a computer that is not capable.
 */

function page(mode: string | undefined, renderer: string | null, cores = 10) {
  const dataset: Record<string, string | undefined> = { chip: 'yes' };
  if (mode !== undefined) dataset['perfMode'] = mode;
  let contexts = 0;
  vi.stubGlobal('window', { drashti: {} });
  vi.stubGlobal('navigator', { hardwareConcurrency: cores, deviceMemory: 8 });
  vi.stubGlobal('document', {
    documentElement: { dataset },
    querySelector: () => null,
    createElement: () => ({
      width: 0,
      height: 0,
      getContext() {
        contexts++;
        if (renderer === null) return null;
        return {
          getExtension: (name: string) =>
            name === 'WEBGL_debug_renderer_info'
              ? { UNMASKED_RENDERER_WEBGL: 1, UNMASKED_VENDOR_WEBGL: 2 }
              : name === 'WEBGL_lose_context'
                ? { loseContext: () => undefined }
                : null,
          getParameter: (p: number) => (p === 1 ? renderer : ''),
        };
      },
    }),
  });
  return { contexts: () => contexts };
}

const allowedOn = async (mode: string | undefined, renderer: string | null, cores?: number) => {
  vi.resetModules();
  const p = page(mode, renderer, cores);
  const { maxLightAllowed } = await import('./max-light-allowed');
  const first = maxLightAllowed();
  // Asked once a page.
  expect(maxLightAllowed()).toBe(first);
  return { allowed: first, contexts: p.contexts() };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a Max lower third’s light', () => {
  const M1 = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)';
  const UHD = 'ANGLE (Intel, ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)';
  const SWIFT = 'Google SwiftShader';

  it('plays as before where Main pins capable: any real graphics chip, never a software renderer', async () => {
    expect((await allowedOn('capable', M1)).allowed).toBe(true);
    expect((await allowedOn('capable', UHD)).allowed).toBe(true);
    expect((await allowedOn(undefined, UHD, 2)).allowed).toBe(true);
    expect((await allowedOn('capable', SWIFT)).allowed).toBe(false);
    expect((await allowedOn('capable', null)).allowed).toBe(false);
  });

  it('reads WebGL once a page, through the one probe', async () => {
    expect((await allowedOn('auto', M1)).contexts).toBe(1);
  });

  it('plays its Pro version on a computer that is not capable', async () => {
    expect((await allowedOn('auto', M1)).allowed).toBe(true);
    expect((await allowedOn('auto', UHD)).allowed).toBe(false);
    expect((await allowedOn('auto', M1, 4)).allowed).toBe(false);
    expect((await allowedOn('light', M1)).allowed).toBe(false);
  });
});
