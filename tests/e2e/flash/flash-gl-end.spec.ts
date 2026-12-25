import { expect, test } from '@playwright/test';
import type { TransitionKind } from '../../../src/shared/slides/model';
import { PHASE2_TRANSITIONS } from '../../../src/shared/decks/phase2-transition-registry';
import { failuresOf, flashTransitions, keep, type Results } from './flash';
import {
  chipOf,
  machineName,
  machineOf,
  packagedDrawsNoGl,
  webglName,
  webglReadingOf,
} from '../stream/webgl-reading';

/**
 * The WebGL transitions (Ripple, Noise dissolve, Curtain, Page turn, Particles to words, Swirl, Pixels settle) end with
 * no white frame, on the hall or the stream (bh-review, alpha.29's static review). Their layer
 * (render/transition/transition-shader-binding.ts, TransitionShaderEffects.tsx) used to let its context go before hiding its canvas;
 * output-effect-three now hides it first and releases after the same delay as the volume transitions. Those too
 * (Depth shutters, Nested frame passage) once released at once, and
 * the next frame on screen was white over the whole slide (sc-orn12's flash sweep), so theirs now goes 250 ms after the
 * layer leaves (render/lower-third/max/gpu-release.ts; flash-29-gpu-end.spec.ts holds them to it). flash-29-gpu-end covers those two
 * only; this holds the seven shader kinds to the same bar: Bold (Calm draws them as the Fade), each run's GPU layer
 * shown (its canvas painted, so the WebGL path itself is judged, never only its Fade), and no frame lighter than both
 * slides by more than flash-pixels' 0.1. Asked 1 s (each kind's own length is 0.9-1.3 s): its two pictures are
 * captured before it draws, so a shortest 300 ms run could end before it painted.
 *
 * Skipped where a packaged Drashti draws no GL transition (the lead's ruling on O29, 17 Dec): these kinds are drawn
 * with WebGL only on a capable computer (render/transition/big-moments/output-effect-session.ts, maxEffectsAllowed); anywhere else each plays
 * its Fade, so there is no GL end to judge. CI has two such: its Windows (WebGL only in software, on Microsoft's Basic
 * Render Driver: minimal) and its Mac VM (three cores: light). The tests pin the capable profile, and on both the layer
 * never painted within its run (reh2, finalm35-p5: never shown, so only the fallback was judged). Decided by the
 * product's own rule (webgl-reading.ts, shared/screens/capability-profile.ts readCapability and maxDrawsOn), the renderer, the
 * cores and memory and why said either way. A capable computer (Apple silicon, a discrete GPU, enough cores) runs it.
 * As of alpha.29 (GA29) that is no CI computer: it is judged only on a capable Mac run by hand (an M5, ×2, 17 Dec).
 */
test.use({ screenshot: 'off', trace: 'off', video: 'off' });
// A recorded white frame is a safety failure; a later clean run cannot clear it.
test.describe.configure({ retries: 0 });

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

/** Machines as their pages read them: a capable computer's 8 cores, and GitHub's Mac VM (3) and Windows (4). */
const ROOMY = { cores: 8, memoryGb: 16 } as const;
const MAC_VM = { cores: 3, memoryGb: 8 } as const;
const WINDOWS_CI = { cores: 4, memoryGb: 16 } as const;

test('it is skipped only where a packaged Drashti draws these kinds as their Fade: never on a capable computer', () => {
  for (const caveat of [false, true]) {
    for (const gl of [RENDERERS.windowsCi, RENDERERS.swiftShader])
      expect(
        packagedDrawsNoGl('yes', { ...gl, caveat }, WINDOWS_CI),
        `${gl.renderer}, caveat ${String(caveat)}`,
      ).toMatch(/^minimal \(.*software-webgl.*\)$/u);
  }
  // GitHub's Mac VM: Apple's GPU, but three cores: light, so a packaged Drashti plays the Fade.
  expect(packagedDrawsNoGl('yes', { ...RENDERERS.macVm, caveat: false }, MAC_VM)).toBe('light (few-cores)');
  // The product's own line for cores (shared/appearance/drawing/moving.ts isSlow: 4 or fewer).
  expect(packagedDrawsNoGl('yes', { ...RENDERERS.appleM1, caveat: false }, { cores: 4 })).toBe(
    'light (few-cores)',
  );
  expect(packagedDrawsNoGl('yes', { ...RENDERERS.appleM1, caveat: false }, { cores: 5 })).toBeNull();
  // Capable: drawn, so judged (an M5's or a PC's GPU with 8 cores; the paravirtual GPU too, given the cores).
  for (const name of ['macVm', 'appleM1', 'appleM5', 'nvidia'] as const)
    expect(packagedDrawsNoGl('yes', { ...RENDERERS[name], caveat: false }, ROOMY), name).toBeNull();
  // This M5 as its pages read it (10 cores, 16 GB): capable, as gl-end printed on it.
  expect(
    packagedDrawsNoGl('yes', { ...RENDERERS.appleM5, caveat: false }, { cores: 10, memoryGb: 16 }),
  ).toBeNull();
  // Intel graphics: light, as the product reads it.
  expect(packagedDrawsNoGl('yes', { ...RENDERERS.intelUhd, caveat: false }, ROOMY)).toBe(
    'light (intel-graphics)',
  );
  // A chip's WebGL made only with a performance caveat, and Chromium compositing without a chip: minimal.
  expect(packagedDrawsNoGl('yes', { ...RENDERERS.appleM5, caveat: true }, ROOMY)).toBe(
    'minimal (webgl-caveat)',
  );
  expect(packagedDrawsNoGl('no', { ...RENDERERS.appleM5, caveat: false }, ROOMY)).toBe('minimal (no-chip)');
  // Nothing learned (no WebGL context with a chip; cores and memory unknown): it runs, as the product draws them.
  expect(packagedDrawsNoGl('yes', null, ROOMY)).toBeNull();
  expect(packagedDrawsNoGl('yes', { ...RENDERERS.appleM5, caveat: false }, {})).toBeNull();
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
        // Every recorded screen read (one GPU process draws them all, so they agree): any one where a packaged Drashti
        // draws no GL transition skips the whole test, as the GL layer must be shown on every screen.
        const chip = await chipOf(app);
        const fade: string[] = [];
        for (const s of surfaces) {
          const reading = await webglReadingOf(s.page);
          const machine = await machineOf(s.page);
          const why = packagedDrawsNoGl(chip, reading, machine);
          const read = `${webglName(reading)}, chip ${chip}, ${machineName(machine)}`;
          console.log(
            `P_EVIDENCE_V1 gl-end webgl on the ${s.name}: ${read}: ${why === null ? 'capable, drawn, judged' : `${why}, skipped`}`,
          );
          if (why !== null) fade.push(`the ${s.name}: ${read}, ${why}`);
        }
        test.skip(
          fade.length > 0,
          `a packaged Drashti draws no GL transition here, only its Fade: ${fade.join('; ')}`,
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
