import { expect, test } from '@playwright/test';
import type { TransitionKind } from '../../src/shared/model';
import { PHASE2_TRANSITIONS } from '../../src/shared/phase2-transition-registry';
import { failuresOf, flashTransitions, keep, type Results } from './flash-29';
import { chipOf, packagedDrawsNoWebGl, webglName, webglReadingOf } from './webgl-reading';

/**
 * The WebGL transitions (Ripple, Noise dissolve, Curtain, Page turn, Particles to words, Swirl, Pixels settle) end with
 * no white frame, on the hall or the stream (bh-review, alpha.29's static review). Their layer
 * (render/transition-shader-binding.ts, TransitionShaderEffects.tsx) lets its WebGL context go at its end and as React
 * takes it away, at once; the GPU transitions drawn as volumes (Depth shutters, Nested frame passage) did so too, and
 * the next frame on screen was white over the whole slide (sc-orn12's flash sweep), so theirs now goes 250 ms after the
 * layer leaves (render/gpu-release.ts; flash-29-gpu-end.spec.ts holds them to it). flash-29-gpu-end covers those two
 * only; this holds the seven shader kinds to the same bar: Bold (Calm draws them as the Fade), each run's GPU layer
 * shown (its canvas painted, so the WebGL path itself is judged, never only its Fade), and no frame lighter than both
 * slides by more than flash-pixels' 0.1. Asked 1 s (each kind's own length is 0.9-1.3 s): its two pictures are
 * captured before it draws, so a shortest 300 ms run could end before it painted.
 *
 * Skipped where a packaged Drashti draws no WebGL (the lead's ruling on O29, 17 Dec): where WebGL is drawn only in
 * software (CI's Windows: ANGLE on Microsoft's Basic Render Driver), its profile is minimal and these kinds play their
 * Fade, so there is no GL end to judge; the tests pin the capable profile, and there the layer mostly never painted
 * within its run (reh2: never shown, so only the fallback was judged). Decided by the product's own rule
 * (webgl-reading.ts, shared/capability-profile.ts readCapability), the renderer and why said either way. Any chip, CI's
 * Mac VM included, runs it.
 */
test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const GL_KINDS: TransitionKind[] = PHASE2_TRANSITIONS.filter((t) => 'shader' in t).map((t) => t.kind);
const REPEATS = 2;
const ASKED_MS = 1000;

/** WebGL renderers seen tonight, as their pages name them (the product's capability-profile.test.ts strings). */
const RENDERERS = {
  // reh2's Windows jobs (153455076527, 153455076454): TRPROOF webgl software.
  windowsCi: {
    renderer: 'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    vendor: 'Google Inc. (Microsoft)',
  },
  swiftShader: {
    renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    vendor: 'Google Inc. (Google)',
  },
  // GitHub's Mac VM (Apple M1 (Virtual)): Apple's paravirtual GPU.
  macVm: {
    renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)',
    vendor: 'Google Inc. (Apple)',
  },
  appleM1: {
    renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)',
    vendor: 'Google Inc. (Apple)',
  },
  appleM5: {
    renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)',
    vendor: 'Google Inc. (Apple)',
  },
  nvidia: {
    renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    vendor: 'Google Inc. (NVIDIA)',
  },
  intelUhd: {
    renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    vendor: 'Google Inc. (Intel)',
  },
} as const;

test('it is skipped only where a packaged Drashti draws no WebGL: software WebGL, never a chip or the Mac VM', () => {
  for (const caveat of [false, true]) {
    expect(
      packagedDrawsNoWebGl('yes', { ...RENDERERS.windowsCi, caveat }),
      `CI's Windows, caveat ${String(caveat)}`,
    ).toContain('software-webgl');
    expect(
      packagedDrawsNoWebGl('yes', { ...RENDERERS.swiftShader, caveat }),
      `SwiftShader, caveat ${String(caveat)}`,
    ).toContain('software-webgl');
  }
  for (const [name, gl] of Object.entries(RENDERERS))
    if (name !== 'windowsCi' && name !== 'swiftShader')
      expect(packagedDrawsNoWebGl('yes', { ...gl, caveat: false }), name).toBeNull();
  // A chip's WebGL made only with a performance caveat is drawn in software too: minimal, as the product reads it.
  expect(packagedDrawsNoWebGl('yes', { ...RENDERERS.macVm, caveat: true })).toBe('webgl-caveat');
  // Chromium compositing without a chip: minimal, whatever WebGL says.
  expect(packagedDrawsNoWebGl('no', { ...RENDERERS.appleM5, caveat: false })).toBe('no-chip');
  // No WebGL context at all, with a chip: nothing learned, so it runs (and fails, should the GL layer never be shown).
  expect(packagedDrawsNoWebGl('yes', null)).toBeNull();
});

test('a WebGL transition ends with no white frame, on the hall or the stream', async () => {
  test.setTimeout(120_000 + GL_KINDS.length * 2 * REPEATS * 12_000);
  expect(new Set(GL_KINDS)).toEqual(
    new Set(['gl-ripple', 'gl-noise', 'gl-curtain', 'gl-page', 'gl-particles', 'gl-swirl', 'gl-pixel']),
  );
  const results: Results = {};
  try {
    await flashTransitions(GL_KINDS, results, {
      movements: ['bold'],
      repeats: REPEATS,
      durationMs: ASKED_MS,
      // Bold draws each as itself, for the length asked (catalogue-motion.ts drawnSlideTransition): never the Fade.
      drawn: (kind) => ({ kind, ms: ASKED_MS }),
      shown: 'canvas[data-transition-shader]',
      // Where a packaged Drashti draws no WebGL, there is no GL end to judge: skipped, the renderer and why said.
      before: async (surfaces, app) => {
        // Every recorded screen read (one GPU process draws them all, so they agree): any one minimal skips the whole
        // test, as the GL layer must be shown on every screen.
        const chip = await chipOf(app);
        const minimal: string[] = [];
        for (const s of surfaces) {
          const reading = await webglReadingOf(s.page);
          const why = packagedDrawsNoWebGl(chip, reading);
          console.log(
            `P_EVIDENCE_V1 gl-end webgl on the ${s.name}: ${webglName(reading)}, chip ${chip}: ${why === null ? 'drawn, judged' : `minimal (${why}), skipped`}`,
          );
          if (why !== null) minimal.push(`the ${s.name}: ${webglName(reading)}, chip ${chip}, ${why}`);
        }
        test.skip(
          minimal.length > 0,
          `a packaged Drashti draws no WebGL here (minimal): ${minimal.join('; ')}`,
        );
      },
    });
  } finally {
    keep('gl-end', GL_KINDS.length, results);
  }
  expect(Object.keys(results)).toHaveLength(GL_KINDS.length * 2 * REPEATS);
  const lighter: string[] = [];
  for (const [run, bySurface] of Object.entries(results))
    for (const [surface, m] of Object.entries(bySurface)) {
      // P_EVIDENCE_V1: each recording's light, first, last and highest (a white end frame is a high over both).
      console.log(
        `P_EVIDENCE_V1 gl-end ${run} on the ${surface}: start ${String(m.start)} end ${String(m.end)} high ${String(m.high)} low ${String(m.low)}, ${String(m.frames)} frames, ${String(m.perSecond)}/s, longest gap ${String(m.gapMs)} ms`,
      );
      if (m.high > Math.max(m.start, m.end) + 0.1)
        lighter.push(
          `${run} on the ${surface}: a frame of ${String(m.high)}, from ${String(m.start)} to ${String(m.end)}`,
        );
    }
  expect(lighter).toEqual([]);
  expect(failuresOf(results)).toEqual([]);
});
