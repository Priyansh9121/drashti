export const OPERATOR_PROTECTED =
  '[data-show-control], [data-a11y-picture], body.output, [data-slide-row], [data-queue-item], [data-testid="playlist-item"]';

/** A face is a sibling of content, never a transformed ancestor of a show control or readable word. */
export function operatorTargetSafe(target: HTMLElement, surface = false): boolean {
  if (!target.isConnected || target.closest(OPERATOR_PROTECTED)) return false;
  if (!surface && target.querySelector(`${OPERATOR_PROTECTED}, [data-live-dot], [data-live-edge]`))
    return false;
  return !target.matches(
    ':disabled, [aria-disabled="true"], [aria-current="true"], [data-live="true"], [data-dragging]',
  );
}

/** Intersect the actual viewport with every clipping ancestor, including horizontal/offscreen clipping. */
export function operatorTargetVisible(target: HTMLElement): boolean {
  // A leaving ghost (operator-bindings.ts) is inert by design, paint alone: only what holds it can hide it.
  const holder = target.dataset['operatorMotionPaint'] === 'ghost' ? target.parentElement : target;
  if (!target.isConnected || target.hidden || holder?.closest('[hidden], [inert], [data-aside="true"]'))
    return false;
  const win = target.ownerDocument.defaultView;
  if (!win || win.document.hidden) return false;
  const rect = target.getBoundingClientRect();
  let left = Math.max(0, rect.left),
    right = Math.min(win.innerWidth, rect.right);
  let top = Math.max(0, rect.top),
    bottom = Math.min(win.innerHeight, rect.bottom);
  for (let parent: HTMLElement | null = target; parent; parent = parent.parentElement) {
    const style = win.getComputedStyle(parent);
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return false;
    if (parent === target) continue;
    // A box is read only for an ancestor that clips (this runs every frame an effect plays: alpha.29 sc-panim).
    const clipX = style.overflowX !== 'visible',
      clipY = style.overflowY !== 'visible';
    if (!clipX && !clipY) continue;
    const box = parent.getBoundingClientRect();
    if (clipX) {
      left = Math.max(left, box.left + parent.clientLeft);
      right = Math.min(right, box.left + parent.clientLeft + parent.clientWidth);
    }
    if (clipY) {
      top = Math.max(top, box.top + parent.clientTop);
      bottom = Math.min(bottom, box.top + parent.clientTop + parent.clientHeight);
    }
  }
  return right > left && bottom > top;
}

export type OperatorPaintKind = 'face' | 'light' | 'line' | 'ring' | 'digit' | 'icon';
export interface OperatorPaint {
  node: HTMLSpanElement;
  remove: () => void;
}

const hosts = new WeakMap<HTMLElement, { count: number; position: string; isolation: string }>();
/** Called only after the runtime's Reduced, safety, visibility and budget gates. It never copies native words. */
export function createOperatorPaint(host: HTMLElement, kind: OperatorPaintKind): OperatorPaint {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  if (!view) throw new Error('Operator paint needs its active window');
  const style = view.getComputedStyle(host);
  let lease = hosts.get(host);
  if (!lease) {
    lease = { count: 0, position: host.style.position, isolation: host.style.isolation };
    hosts.set(host, lease);
    if (style.position === 'static') host.style.position = 'relative';
    host.style.isolation = 'isolate';
  }
  lease.count++;
  const node = doc.createElement('span');
  node.dataset['operatorMotionPaint'] = kind;
  node.setAttribute('aria-hidden', 'true');
  node.inert = true;
  Object.assign(node.style, {
    position: 'absolute',
    inset: '-2px',
    pointerEvents: 'none',
    borderRadius: style.borderRadius,
    zIndex: '-1',
    backgroundColor: style.backgroundColor,
    border: `1px solid ${style.borderColor}`,
    boxSizing: 'border-box',
    color: style.color,
  });
  if (kind === 'light')
    Object.assign(node.style, {
      inset: '2px auto auto calc(50% - 18px)',
      width: '36px',
      height: '36px',
      border: '0',
      borderRadius: '50%',
      backgroundColor: style.borderColor,
      opacity: '0',
    });
  if (kind === 'line')
    Object.assign(node.style, {
      inset: 'auto 0 0',
      height: '2px',
      border: '0',
      borderRadius: '0',
      backgroundColor: style.borderColor,
    });
  if (kind === 'ring')
    Object.assign(node.style, {
      inset: '-2px',
      borderRadius: '50%',
      border: `1px solid ${style.backgroundColor}`,
      backgroundColor: 'transparent',
    });
  if (kind === 'digit')
    Object.assign(node.style, {
      zIndex: '1',
      border: '0',
      borderRadius: '0',
      backgroundColor: 'transparent',
      font: style.font,
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'pre',
      overflow: 'hidden',
    });
  if (kind === 'icon')
    Object.assign(node.style, {
      zIndex: '1',
      border: '0',
      backgroundColor: 'transparent',
      borderRadius: '0',
    });
  let frame: HTMLSpanElement | null = null;
  if (kind === 'digit') {
    frame = doc.createElement('span');
    frame.dataset['operatorMotionPaint'] = 'digit-clip';
    frame.setAttribute('aria-hidden', 'true');
    frame.inert = true;
    Object.assign(frame.style, {
      position: 'absolute',
      inset: '0',
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: '1',
    });
    Object.assign(node.style, { inset: '0' });
    frame.append(node);
    host.append(frame);
  } else host.append(node);
  let removed = false;
  return {
    node,
    remove: () => {
      if (removed) return;
      removed = true;
      (frame ?? node).remove();
      const held = hosts.get(host);
      if (!held || --held.count > 0) return;
      if (host.style.position === 'relative') host.style.position = held.position;
      if (host.style.isolation === 'isolate') host.style.isolation = held.isolation;
      hosts.delete(host);
    },
  };
}
