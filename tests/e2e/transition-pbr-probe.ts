import { loadThreeBackends } from '../../src/renderer/src/render/three-effects';
import { createTransitionReworkSurface } from '../../src/renderer/src/render/transition-rework-surface';
import { transitionReworkFrame } from '../../src/renderer/src/render/transition-reworks';
import type { TransitionReworkKind } from '../../src/shared/transition-reworks-29';

/*
 * The page side of trans-b's four-row real-3D PBR probe (REWORKS-R2-ALLOCATION.md, run-rework-gpu.cjs and
 * rework-gpu-entry.ts), bundled from the app's own source by ui29-transition-pbr.spec.ts and run in a private,
 * sandboxed, hidden window. The two real-3D reworks at the two operator sizes: real shader compilation and draws with
 * GL_NO_ERROR, non-empty volumes, a fully transparent endpoint, equal hashes for a repeated progress and different
 * ones for another, a real context loss that reports one failure and hides the canvas, idempotent disposal that
 * leaves no owned SVG node, and no frame requested by the seek-only effect. Pre-CSS canvas bytes only: this is not
 * proof of the native text mask, the app, BASICS or performance.
 */

export interface PbrPoint {
  /** The surface's paint: 'pending' only while three.js has not loaded (three-effects.ts). */
  ok: boolean | 'pending';
  hash: string;
  drawn: number;
  error: number;
}
export interface PbrRow {
  kind: TransitionReworkKind;
  size: { width: number; height: number };
  first: PbrPoint;
  other: PbrPoint;
  repeated: PbrPoint;
  endpoint: PbrPoint;
  failures: number;
  lost: boolean;
  fallback: boolean | 'pending';
  hiddenAfterLoss: boolean;
  ownedNodesAfterDispose: number;
}
export interface PbrResult {
  rows: PbrRow[];
  raf: number;
  renderer: string;
}

declare global {
  interface Window {
    runPbrProbe?: () => Promise<PbrResult>;
  }
}

window.runPbrProbe = async () => {
  // An output loads three.js before the show's first frame (its warm-up; three-effects.ts, sc-pstart), so its surfaces
  // draw at once. So does the probe: without it the first paint is 'pending' and the probe draws nothing.
  await loadThreeBackends();
  const old = window.requestAnimationFrame.bind(window);
  let raf = 0;
  window.requestAnimationFrame = () => {
    raf++;
    throw new Error('A seek-only effect requested its own frame');
  };
  const rows: PbrRow[] = [];
  let renderer = '';
  try {
    for (const size of [
      { width: 1024, height: 645 },
      { width: 1280, height: 720 },
    ])
      for (const kind of ['barn-doors-v', 'zoom-through'] as const) {
        const canvas = document.createElement('canvas');
        canvas.width = size.width;
        canvas.height = size.height;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        document.body.append(svg, canvas);
        let failures = 0;
        const surface = createTransitionReworkSurface({
          canvas,
          svg,
          kind,
          idPrefix: `probe-${kind}-${String(size.width)}`,
          scope: 'output',
          active: true,
          visible: true,
          gpu: true,
          palette: { accent: '#c2a26c', ground: '#1e2530' },
          onFailure: () => {
            failures++;
          },
        });
        if (!surface) throw new Error('The output surface was refused');
        // The renderer's own context, read once it exists, so the probe never sets its attributes.
        let gl: WebGL2RenderingContext | null = null;
        const paint = (p: number): PbrPoint => {
          const frame = transitionReworkFrame(kind, p, size);
          if (!frame) throw new Error('No approved rework');
          const ok = surface.paint(frame.rework, p, size);
          gl ??= canvas.getContext('webgl2');
          if (!gl) throw new Error('No WebGL2 context');
          const pixels = new Uint8Array(canvas.width * canvas.height * 4);
          gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          let hash = 2166136261;
          let drawn = 0;
          for (let i = 0; i < pixels.length; i++) {
            const byte = pixels[i] ?? 0;
            hash = Math.imul(hash ^ byte, 16777619) >>> 0;
            if (i % 4 === 3 && byte > 0) drawn++;
          }
          return { ok, hash: hash.toString(16), drawn, error: gl.getError() };
        };
        const first = paint(0.3);
        const other = paint(0.15);
        const repeated = paint(0.3);
        const endpoint = paint(1);
        const context = gl as WebGL2RenderingContext | null;
        if (!context) throw new Error('No WebGL2 context');
        if (!renderer) {
          const info = context.getExtension('WEBGL_debug_renderer_info');
          renderer = String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER));
        }
        const loss = context.getExtension('WEBGL_lose_context');
        if (!loss) throw new Error('Cannot exercise an actual context loss');
        const lost = new Promise<void>((resolve) => {
          canvas.addEventListener(
            'webglcontextlost',
            () => {
              resolve();
            },
            { once: true },
          );
        });
        loss.loseContext();
        await lost;
        const after = transitionReworkFrame(kind, 0.3, size);
        if (!after) throw new Error('Missing fallback source');
        const fallback = surface.paint(after.rework, 0.3, size);
        const hiddenAfterLoss = canvas.style.display === 'none';
        surface.dispose();
        surface.dispose();
        rows.push({
          kind,
          size,
          first,
          other,
          repeated,
          endpoint,
          failures,
          lost: context.isContextLost(),
          fallback,
          hiddenAfterLoss,
          ownedNodesAfterDispose: svg.childNodes.length,
        });
        svg.remove();
        canvas.remove();
      }
  } finally {
    window.requestAnimationFrame = old;
  }
  return { rows, raf, renderer };
};
