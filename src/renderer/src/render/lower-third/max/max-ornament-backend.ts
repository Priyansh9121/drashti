import { WebGLRenderer } from 'three';
import {
  ORNAMENT_LIVE_CHANNELS,
  type MaxOrnamentSpec,
  type OrnamentFrame,
} from '../../../../../shared/lower-thirds/volumes/max-ornament';
import type { OutputEffectBackend } from '../../transition/big-moments/output-effect-session';
import { compileOrnamentPrograms } from './max-ornament-programs';
import type { MaxOrnamentGPUFrame } from './max-ornament-surface';
import { buildMaxOrnamentGraph } from './max-ornament-three';

const valid = (frame: OrnamentFrame) =>
  [
    ...frame.camera,
    ...frame.light,
    ...frame.nodes.flatMap((node) => [
      node.x,
      node.y,
      node.z,
      node.rx,
      node.ry,
      node.rz,
      node.scale,
      node.opacity,
      node.sx ?? 1,
      node.sy ?? 1,
      node.sz ?? 1,
      ...(node.beads ?? []).flat(),
      ...ORNAMENT_LIVE_CHANNELS.map((key) => node[key] ?? 0),
      ...(node.path ?? []).flat(),
    ]),
  ].every(Number.isFinite);

/** Constructed only by the shared output/active-preview gate. One renderer, at most two overlapping scene roots. */
export function createMaxOrnamentBackend(
  canvas: HTMLCanvasElement,
  currentSpec: MaxOrnamentSpec,
  previousSpec?: MaxOrnamentSpec,
): OutputEffectBackend<MaxOrnamentGPUFrame> {
  const current = buildMaxOrnamentGraph(currentSpec);
  if (!current) throw new Error('Invalid abstract ornament');
  current.root.name = 'max-current';
  let previous: ReturnType<typeof buildMaxOrnamentGraph> = null;
  let renderer: WebGLRenderer | undefined;
  let disposed = false;
  let shaderFailed = false;
  const shaderReady = () => !shaderFailed;
  let releasePrograms = (): void => undefined;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    releasePrograms();
    if (previous) current.scene.remove(previous.root);
    previous?.dispose();
    current.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
  };
  try {
    previous = previousSpec ? buildMaxOrnamentGraph(previousSpec) : null;
    if (previousSpec && !previous) throw new Error('Invalid previous abstract ornament');
    if (previous) {
      previous.root.name = 'max-previous';
      current.scene.add(previous.root);
    }
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    renderer.debug.checkShaderErrors = true;
    renderer.debug.onShaderError = () => {
      shaderFailed = true;
    };
    // The kernel's whole program family, once a page, against this scene (its lights: the same program keys), so no
    // Max item's first entrance waits for a shader the page's first Max scene (the warm-up's) does not use
    // (max-ornament-programs.ts). Nothing of it is drawn; it is released with this backend.
    releasePrograms = compileOrnamentPrograms(renderer, current);
  } catch (error) {
    dispose();
    throw error;
  }
  const target = renderer;
  return {
    draw(shader, frame) {
      if (
        disposed ||
        shaderFailed ||
        shader !== 'max-ornament' ||
        !Number.isFinite(frame.progress) ||
        !Number.isFinite(frame.size.width) ||
        !Number.isFinite(frame.size.height) ||
        frame.size.width <= 0 ||
        frame.size.height <= 0 ||
        frame.size.width > 8192 ||
        frame.size.height > 8192 ||
        !valid(frame.current) ||
        (frame.previous && !valid(frame.previous))
      )
        return false;
      const width = Math.max(1, Math.round(frame.size.width)),
        height = Math.max(1, Math.round(frame.size.height));
      if (canvas.width !== width || canvas.height !== height) target.setSize(width, height, false);
      current.resize(width, height);
      current.apply(frame.current);
      if (previous) {
        previous.root.visible = frame.previous !== undefined;
        if (frame.previous) previous.apply(frame.previous);
      }
      target.render(current.scene, current.camera);
      return shaderReady() && !target.getContext().isContextLost();
    },
    dispose,
  };
}
