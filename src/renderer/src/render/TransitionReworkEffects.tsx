import { useId, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { TransitionReworkKind } from '../../../shared/transition-reworks-29';
import type { Size } from '../../../shared/scaling';
import { bindTransitionRework } from './transition-rework-binding';

/** Native words/pictures remain siblings. This component owns only abstract decoration and no animation loop. */
export function TransitionReworkEffects({
  kind,
  host,
  incoming,
  outgoing,
  size,
  scope,
  gpu,
  reducedPreview = false,
  onFailure,
}: {
  kind: TransitionReworkKind;
  host: RefObject<HTMLDivElement | null>;
  incoming: RefObject<HTMLDivElement | null>;
  outgoing: RefObject<HTMLDivElement | null>;
  size: Size;
  scope: 'output' | 'preview' | 'operator';
  gpu: boolean;
  reducedPreview?: boolean;
  onFailure: (kind: TransitionReworkKind) => void;
}) {
  const svg = useRef<SVGSVGElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const id = useId();
  const { width, height } = size;
  useLayoutEffect(() => {
    if (
      !host.current ||
      !svg.current ||
      !canvas.current ||
      scope === 'operator' ||
      (scope === 'preview' && reducedPreview)
    )
      return;
    const style = getComputedStyle(host.current);
    const binding = bindTransitionRework({
      host: host.current,
      canvas: canvas.current,
      svg: svg.current,
      kind,
      idPrefix: id,
      size: { width, height },
      scope,
      active: true,
      visible: true,
      gpu,
      reducedPreview,
      onFailure: () => onFailure(kind),
      palette: {
        accent: style.getPropertyValue('--slide-transition-accent').trim() || '#c2a26c',
        ground: style.getPropertyValue('--slide-transition-ground').trim() || '#1e2530',
      },
      words: () =>
        [outgoing.current, incoming.current].filter((root): root is HTMLDivElement => root !== null),
    });
    return () => binding?.dispose();
  }, [kind, id, host, incoming, outgoing, width, height, scope, gpu, reducedPreview, onFailure]);
  if (scope === 'operator' || (scope === 'preview' && reducedPreview)) return null;
  return (
    <div
      data-transition-rework={kind}
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, zIndex: 3, pointerEvents: 'none', overflow: 'hidden' }}
    >
      <svg
        ref={svg}
        width="100%"
        height="100%"
        style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}
      />
      <canvas
        ref={canvas}
        width={width}
        height={height}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'none' }}
      />
    </div>
  );
}
