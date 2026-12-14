import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { Size } from '../../../shared/scaling';
import type { Phase2TransitionKind, TransitionShader } from '../../../shared/phase2-transition-registry';
import { bindTransitionShader } from './transition-shader-binding';

export function TransitionShaderEffects({
  kind,
  shader,
  host,
  incoming,
  outgoing,
  incomingOrnaments,
  outgoingOrnaments,
  size,
  scope,
  gpu,
  reducedPreview,
  onFailure,
}: {
  kind: Phase2TransitionKind;
  shader: TransitionShader;
  host: RefObject<HTMLDivElement | null>;
  incoming: RefObject<HTMLDivElement | null>;
  outgoing: RefObject<HTMLDivElement | null>;
  incomingOrnaments: RefObject<HTMLDivElement | null>;
  outgoingOrnaments: RefObject<HTMLDivElement | null>;
  size: Size;
  scope: 'output' | 'preview' | 'operator';
  gpu: boolean;
  reducedPreview: boolean;
  onFailure: (kind: Phase2TransitionKind, gpu: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width, height } = size;
  useLayoutEffect(() => {
    if (!host.current || !canvas.current) return;
    const roots = (refs: RefObject<HTMLDivElement | null>[]) =>
      refs.map((ref) => ref.current).filter((node): node is HTMLDivElement => node !== null);
    const binding = bindTransitionShader({
      host: host.current,
      canvas: canvas.current,
      kind,
      shader,
      size: { width, height },
      scope,
      active: true,
      visible: true,
      gpu,
      reducedPreview,
      onFailure: () => onFailure(kind, true),
      onCaptureFailure: () => onFailure(kind, false),
      incoming: () => roots([incomingOrnaments, incoming]),
      outgoing: () => roots([outgoingOrnaments, outgoing]),
    });
    return () => binding?.dispose();
  }, [
    kind,
    shader,
    host,
    incoming,
    outgoing,
    incomingOrnaments,
    outgoingOrnaments,
    width,
    height,
    scope,
    gpu,
    reducedPreview,
    onFailure,
  ]);
  if (scope === 'operator' || (scope === 'preview' && reducedPreview) || !gpu) return null;
  return (
    <canvas
      ref={canvas}
      data-transition-shader={shader}
      aria-hidden="true"
      width={width}
      height={height}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: 3,
        pointerEvents: 'none',
        display: 'none',
      }}
    />
  );
}
