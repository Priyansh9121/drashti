import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Size } from '../../../shared/scaling';
import type {
  Phase2TransitionKind,
  TransitionTextureEffect,
} from '../../../shared/phase2-transition-registry';
import type { EffectFailure } from './catalogue-motion';
import { bindTransitionShader } from './transition-shader-binding';

export function TransitionShaderEffects({
  kind,
  shader,
  host,
  incoming,
  outgoing,
  incomingPictures,
  outgoingPictures,
  incomingOrnaments,
  outgoingOrnaments,
  size,
  scope,
  gpu,
  reducedPreview,
  onFailure,
}: {
  kind: Phase2TransitionKind;
  shader: TransitionTextureEffect;
  host: RefObject<HTMLDivElement | null>;
  incoming: RefObject<HTMLDivElement | null>;
  outgoing: RefObject<HTMLDivElement | null>;
  incomingPictures?: RefObject<HTMLDivElement | null>;
  outgoingPictures?: RefObject<HTMLDivElement | null>;
  incomingOrnaments: RefObject<HTMLDivElement | null>;
  outgoingOrnaments: RefObject<HTMLDivElement | null>;
  size: Size;
  scope: 'output' | 'preview' | 'operator';
  gpu: boolean;
  reducedPreview: boolean;
  onFailure: (kind: Phase2TransitionKind, what: EffectFailure) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Which canvas: a fresh one each time the binding gave its context back and is asked to draw again.
  const [surface, setSurface] = useState(0);
  const { width, height } = size;
  useLayoutEffect(() => {
    // The effects host is this canvas's parent. Mounted with it in one commit, its ref is not attached yet when this
    // runs (React runs a child's layout effects first), and this effect would never run again: no shader drew and every
    // GL transition was a plain Fade on screens. Its element is already in the page as the canvas's parent.
    const hostElement =
      host.current ?? (canvas.current?.parentElement as HTMLDivElement | null | undefined) ?? null;
    if (!hostElement || !canvas.current) return;
    const roots = (refs: (RefObject<HTMLDivElement | null> | undefined)[]) =>
      refs.map((ref) => ref?.current ?? null).filter((node): node is HTMLDivElement => node !== null);
    const binding = bindTransitionShader({
      host: hostElement,
      canvas: canvas.current,
      kind,
      shader,
      size: { width, height },
      scope,
      active: true,
      visible: true,
      gpu,
      reducedPreview,
      // Whirlwind alone needs WebGL2: a chip that refuses it still draws every other change.
      onFailure: () => onFailure(kind, shader === 'whirlwind' ? 'kind' : 'chip'),
      onCaptureFailure: () => onFailure(kind, 'slide'),
      incoming: () =>
        shader === 'photo-tunnel' || shader === 'whirlwind'
          ? roots([incomingPictures, incomingOrnaments, incoming])
          : shader === 'letter-portal'
            ? roots([incomingPictures, incomingOrnaments, incoming])
            : roots([
                ...(shader === 'gold-dust' || shader === 'line-drawing' ? [incomingPictures] : []),
                incomingOrnaments,
                incoming,
              ]),
      outgoing: () =>
        shader === 'photo-tunnel' || shader === 'whirlwind'
          ? roots([outgoingPictures, outgoingOrnaments, outgoing])
          : shader === 'letter-portal'
            ? roots([outgoingPictures, outgoingOrnaments, outgoing])
            : roots([
                ...(shader === 'gold-dust' || shader === 'line-drawing' ? [outgoingPictures] : []),
                outgoingOrnaments,
                outgoing,
              ]),
      ...(shader === 'letter-portal'
        ? { outgoingShape: () => roots([outgoing]), outgoingBackground: () => roots([outgoingPictures]) }
        : {}),
      ...(shader === 'gold-dust' ||
      shader === 'line-drawing' ||
      shader === 'photo-tunnel' ||
      shader === 'whirlwind'
        ? {
            incomingBackground: () => roots([incomingPictures]),
            outgoingBackground: () => roots([outgoingPictures]),
          }
        : {}),
      onCanvasSpent: () => setSurface((value) => value + 1),
    });
    return () => binding?.dispose();
  }, [
    kind,
    shader,
    host,
    incoming,
    outgoing,
    incomingPictures,
    outgoingPictures,
    incomingOrnaments,
    outgoingOrnaments,
    width,
    height,
    scope,
    gpu,
    reducedPreview,
    onFailure,
    surface,
  ]);
  if (scope === 'operator' || (scope === 'preview' && reducedPreview) || !gpu) return null;
  return (
    <canvas
      key={surface}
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
