import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { TransitionReworkKind } from '../../../shared/transition-reworks-29';
import type { Size } from '../../../shared/scaling';
import { bindTransitionRework } from './transition-rework-binding';

/**
 * How long a finished layer keeps its GPU context after it has left the page. Let go at once, the context was lost while
 * the screen's compositor still held the layer's last frame, and the next frame on screen was white over the whole
 * slide but the words' places (sc-orn12's flash sweep: Bold Depth shutters and Nested frame passage, on the hall and the
 * stream). By then several frames without the layer are on screen.
 */
const REWORK_RELEASE_AFTER_MS = 250;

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
    canvas = useRef<HTMLCanvasElement>(null),
    root = useRef<HTMLDivElement>(null);
  const id = useId();
  // Which canvas: a fresh one each time the binding gave its surface back and is asked to draw again.
  const [canvasMount, setCanvasMount] = useState(0);
  const { width, height } = size;
  useLayoutEffect(() => {
    // The effects host is this layer's parent. Mounted with it in one commit, its ref is not attached yet when this
    // runs (React runs a child's layout effects first), and this effect would never run again: the transition drew no
    // decoration and cut no reading holes. Its element is already in the page as this layer's parent.
    const hostElement =
      host.current ?? (root.current?.parentElement as HTMLDivElement | null | undefined) ?? null;
    if (
      !hostElement ||
      !svg.current ||
      !canvas.current ||
      scope === 'operator' ||
      (scope === 'preview' && reducedPreview)
    )
      return;
    const style = getComputedStyle(hostElement);
    const binding = bindTransitionRework({
      host: hostElement,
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
      onCanvasSpent: () => setCanvasMount((value) => value + 1),
    });
    return () => {
      // A new binding on this host (a fresh canvas after our own release) still disposes this one at once.
      // eslint-disable-next-line no-restricted-syntax -- decides no frame: the layer has already left; only when its GPU context is let go
      if (binding) setTimeout(() => binding.dispose(), REWORK_RELEASE_AFTER_MS);
    };
  }, [kind, id, host, incoming, outgoing, width, height, scope, gpu, reducedPreview, onFailure, canvasMount]);
  if (scope === 'operator' || (scope === 'preview' && reducedPreview)) return null;
  return (
    <div
      ref={root}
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
        key={canvasMount}
        ref={canvas}
        width={width}
        height={height}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'none' }}
      />
    </div>
  );
}
