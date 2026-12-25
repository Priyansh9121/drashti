import { useContext, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { drawsWholeSlides, isHallMove } from '../../../../shared/slides/hall-moves';
import type { Size } from '../../../../shared/screens/scaling';
import type {
  Phase2TransitionKind,
  TransitionTextureEffect,
} from '../../../../shared/decks/phase2-transition-registry';
import type { EffectFailure } from './catalogue-motion';
import { bindTransitionShader } from './transition-shader-binding';
import { WarmDrawing } from '../warm-up/warm-drawing';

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
  scope: 'output' | 'operator';
  gpu: boolean;
  onFailure: (kind: Phase2TransitionKind, what: EffectFailure) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Which canvas: a fresh one each time the binding gave its context back and is asked to draw again.
  const [surface, setSurface] = useState(0);
  const unseen = useContext(WarmDrawing);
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
    const whole = drawsWholeSlides(shader);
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
      unseen,
      // Whirlwind, Through the universes and "Water, glass and light" need WebGL2: a chip that refuses it still draws
      // every other change.
      onFailure: () =>
        onFailure(
          kind,
          shader === 'whirlwind' || shader === 'universes' || isHallMove(shader) ? 'kind' : 'chip',
        ),
      onCaptureFailure: () => onFailure(kind, 'slide'),
      // One that draws whole slides is given their pictures too.
      incoming: () => roots([...(whole ? [incomingPictures] : []), incomingOrnaments, incoming]),
      outgoing: () => roots([...(whole ? [outgoingPictures] : []), outgoingOrnaments, outgoing]),
      ...(shader === 'letter-portal' ? { outgoingShape: () => roots([outgoing]) } : {}),
      ...(whole && !isHallMove(shader) && shader !== 'universes'
        ? {
            ...(shader === 'letter-portal' ? {} : { incomingBackground: () => roots([incomingPictures]) }),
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
    unseen,
    onFailure,
    surface,
  ]);
  if (scope === 'operator' || !gpu) return null;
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
