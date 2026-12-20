import { useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { CombinationToolId, GroupColourContext } from '../../../shared/appearance/combination-contract';
import { over } from '../../../shared/contrast';
import { afterLayout, type AfterLayout } from './after-layout';
import type { Icon } from './icons';
import {
  displayGroupColour,
  groupIdentityStyle,
  playlistIdentityColour,
  surfaceColour,
  toolIdentityStyle,
  type PlaylistIdentity,
} from './identity-colours';
import './identity-colours.css';

/** Shared by top bars, rails and grids. Its parent retains the tool's name and interaction. */
export function ToolIdentityIcon({
  id,
  icon: Shape,
  size = 18,
  shape = 'round',
}: {
  id: CombinationToolId;
  icon: Icon;
  /** The arrangement owns geometry; the identity remains the same in a top bar, rail or grid. */
  size?: number;
  shape?: 'round' | 'square';
}) {
  return (
    <span
      aria-hidden="true"
      data-tool-icon={id}
      data-console-icon30=""
      data-console-motion-paint30=""
      style={{
        ...toolIdentityStyle(id),
        width: size,
        height: `var(--room-tool-icon-box, ${size}px)`,
        borderRadius: shape === 'square' ? 'var(--radius-md)' : '50%',
      }}
    >
      <Shape size={(size * 2) / 3} />
    </span>
  );
}

/** Beside the existing name and kind, never replacing either. */
export function PlaylistIdentityDot({ id }: { id: PlaylistIdentity }) {
  return (
    <span
      aria-hidden="true"
      data-playlist-identity={id}
      style={{ '--identity-list-dot': playlistIdentityColour(id) } as CSSProperties}
    />
  );
}

interface SurfaceWatch {
  listeners: Set<() => void>;
  observer: MutationObserver;
}
const surfaceWatches = new WeakMap<Element, SurfaceWatch>();

/** One shared observer per root/view, rather than one observer per slide. */
function watchSurfaceChanges(element: Element, draw: () => void): () => void {
  let watch = surfaceWatches.get(element);
  if (!watch) {
    const listeners = new Set<() => void>();
    const observer = new MutationObserver(() => {
      for (const listener of listeners) listener();
    });
    observer.observe(element, { attributes: true });
    watch = { listeners, observer };
    surfaceWatches.set(element, watch);
  }
  watch.listeners.add(draw);
  return () => {
    watch.listeners.delete(draw);
    if (watch.listeners.size === 0) {
      watch.observer.disconnect();
      surfaceWatches.delete(element);
    }
  };
}

/** Actual adjacent background, including translucent layers; no guessed zone or legacy colour. */
function adjacentSurface(node: HTMLElement): string | null {
  const layers: { colour: string; alpha: number }[] = [];
  for (let at = node.parentElement; at; at = at.parentElement) {
    const found = surfaceColour(getComputedStyle(at).backgroundColor);
    if (!found) return null;
    const { colour, alpha } = found;
    if (alpha === 1) return layers.reduceRight((bg, layer) => over(layer.colour, layer.alpha, bg), colour);
    if (alpha > 0) layers.push({ colour, alpha });
  }
  return null;
}

const rowDraws = new WeakMap<Document, AfterLayout>();

/**
 * The bars' drawings a row's pointer and focus ask for, made after the frame's styles and layout (ui/after-layout.ts),
 * one ResizeObserver for each document; none where its window has no ResizeObserver (those draw at once, as before).
 */
function drawsAfterLayout(doc: Document): AfterLayout | null {
  const Observer = doc.defaultView?.ResizeObserver;
  if (typeof Observer !== 'function') return null;
  let draws = rowDraws.get(doc);
  if (!draws) {
    draws = afterLayout((deliver) => {
      const observer = new Observer((entries) => {
        deliver(entries.map((entry) => entry.target));
      });
      return {
        observe: (target) => observer.observe(target),
        unobserve: (target) => observer.unobserve(target),
      };
    });
    rowDraws.set(doc, draws);
  }
  return draws;
}

/** Saved/imported colour takes precedence; AA correction is display-only and measured against this mark's surface. */
export function GroupColourBar({
  name,
  saved,
  context = 'stage',
  surfaceKey,
  className,
}: {
  name: string;
  saved: string | null;
  context?: GroupColourContext;
  /** LIVE/NEXT/found change the surrounding card at once. */
  surfaceKey?: string;
  className?: string;
}) {
  const bar = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = bar.current;
    if (!node) return;
    if (saved === null) {
      node.style.removeProperty('--identity-group-display');
      return;
    }
    // Measured (read) apart from drawn (write), so a row's bars can all be measured before any is drawn.
    let shown: string | null = null;
    const read = () => {
      const surface = adjacentSurface(node);
      shown = surface ? displayGroupColour(saved, surface) : null;
    };
    const write = () => {
      if (shown !== null) node.style.setProperty('--identity-group-display', shown);
    };
    const draw = () => {
      read();
      write();
    };
    draw();
    const stop = watchSurfaceChanges(node.ownerDocument.documentElement, draw);
    const view = node.closest('[data-playlist-layout]');
    const stopView = view ? watchSurfaceChanges(view, draw) : () => undefined;
    const button = node.closest('button');
    // The row's pointer and focus: measured once the frame they change is worked out, never at the event (E191).
    const later = drawsAfterLayout(node.ownerDocument);
    const halves = { read, write };
    const redraw = () => {
      if (later && button) later.request(button, halves);
      else draw();
    };
    const events = ['pointerenter', 'pointerleave', 'focusin', 'focusout'] as const;
    for (const event of events) button?.addEventListener(event, redraw);
    return () => {
      stop();
      stopView();
      for (const event of events) button?.removeEventListener(event, redraw);
      if (later && button) later.cancel(button, halves);
    };
  }, [saved, surfaceKey]);
  return (
    <span
      ref={bar}
      aria-hidden="true"
      data-testid={context === 'stage' ? 'group-color' : undefined}
      data-group-colour-bar={context}
      data-group-name={name}
      title={name || undefined}
      className={className}
      style={groupIdentityStyle(name, saved)}
    />
  );
}
