import { WebGLRenderer } from 'three';
import type { TransitionReworkScene } from '../../../shared/transition-reworks-29';
import type { OutputEffectBackend } from './output-effect-session';
import type { ReworkGPUFrame } from './transition-rework-types';
import { buildTransitionReworkScene } from './transition-rework-three';

/** Only the shared output/visible-preview gate constructs this renderer. Native words and pictures never enter three. */
export function createTransitionReworkBackend(
  canvas: HTMLCanvasElement,
  kind: TransitionReworkScene,
  palette: { accent: string; ground: string },
): OutputEffectBackend<ReworkGPUFrame> {
  const graph = buildTransitionReworkScene(kind, palette);
  if (!graph) throw new Error('Missing approved transition scene');
  let renderer: WebGLRenderer | undefined;
  let disposed = false,
    shaderFailed = false,
    width = 0,
    height = 0;
  const shaderReady = () => !shaderFailed;
  const release = (action: () => void) => {
    try {
      action();
    } catch {
      /* Complete the remaining owned releases even after context loss. */
    }
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    release(() => graph.dispose());
    release(() => renderer?.dispose());
    release(() => renderer?.forceContextLoss());
  };
  try {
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
  } catch (error) {
    dispose();
    throw error;
  }
  const target = renderer;
  return {
    draw(key, frame) {
      if (
        disposed ||
        shaderFailed ||
        key !== kind ||
        !Number.isFinite(frame.progress) ||
        !Number.isFinite(frame.size.width) ||
        !Number.isFinite(frame.size.height) ||
        frame.size.width <= 0 ||
        frame.size.height <= 0 ||
        frame.size.width > 8192 ||
        frame.size.height > 8192 ||
        !graph.apply(frame.commands, frame.size)
      )
        return false;
      const nextWidth = Math.max(1, Math.round(frame.size.width)),
        nextHeight = Math.max(1, Math.round(frame.size.height));
      if (nextWidth !== width || nextHeight !== height) {
        target.setSize(nextWidth, nextHeight, false);
        width = nextWidth;
        height = nextHeight;
      }
      target.render(graph.scene, graph.camera);
      return shaderReady() && !target.getContext().isContextLost();
    },
    dispose,
  };
}
