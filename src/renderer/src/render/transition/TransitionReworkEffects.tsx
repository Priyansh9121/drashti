import { useId, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { TransitionReworkKind } from '../../../../shared/slides/transition-reworks';
import type { Size } from '../../../../shared/screens/scaling';
import { bindTransitionRework } from './rework/transition-rework-binding';

/** Native words/pictures remain siblings. This component owns only abstract decoration and no animation loop. */
export function TransitionReworkEffects({
  kind,
  host,
  incoming,
  outgoing,
  size,
  scope,
  onFailure,
}: {
  kind: TransitionReworkKind;
  host: RefObject<HTMLDivElement | null>;
  incoming: RefObject<HTMLDivElement | null>;
  outgoing: RefObject<HTMLDivElement | null>;
  size: Size;
  scope: 'output' | 'operator';
  onFailure: (kind: TransitionReworkKind) => void;
}) {
  const svg = useRef<SVGSVGElement>(null),
    root = useRef<HTMLDivElement>(null);
  const id = useId();
  const { width, height } = size;
  useLayoutEffect(() => {
    // The effects host is this layer's parent. Mounted with it in one commit, its ref is not attached yet when this
    // runs (React runs a child's layout effects first), and this effect would never run again: the transition drew no
    // decoration and cut no reading holes. Its element is already in the page as this layer's parent.
    const hostElement =
      host.current ?? (root.current?.parentElement as HTMLDivElement | null | undefined) ?? null;
    if (!hostElement || !svg.current || scope === 'operator') return;
    const binding = bindTransitionRework({
      host: hostElement,
      svg: svg.current,
      kind,
      idPrefix: id,
      size: { width, height },
      scope,
      active: true,
      visible: true,
      onFailure: () => onFailure(kind),
      accent: getComputedStyle(hostElement).getPropertyValue('--slide-transition-accent').trim() || '#c2a26c',
      words: () =>
        [outgoing.current, incoming.current].filter((root): root is HTMLDivElement => root !== null),
    });
    return () => binding?.dispose();
  }, [kind, id, host, incoming, outgoing, width, height, scope, onFailure]);
  if (scope === 'operator') return null;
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
    </div>
  );
}
