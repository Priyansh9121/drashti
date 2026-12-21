export interface HitRect30 {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** Half the free gap belongs to each neighbour; painted boxes never move. */
export function hitPadding30(box: HitRect30, neighbours: readonly HitRect30[]) {
  let left = Math.max(0, (32 - (box.right - box.left)) / 2),
    right = left;
  let top = Math.max(0, (32 - (box.bottom - box.top)) / 2),
    bottom = top;
  for (const other of neighbours) {
    if (other === box) continue;
    const ox = Math.max(0, (32 - (other.right - other.left)) / 2),
      oy = Math.max(0, (32 - (other.bottom - other.top)) / 2);
    if (other.top - oy < box.bottom + bottom && other.bottom + oy > box.top - top) {
      if (other.right <= box.left) left = Math.min(left, (box.left - other.right) / 2);
      if (other.left >= box.right) right = Math.min(right, (other.left - box.right) / 2);
    }
    if (other.left - ox < box.right + right && other.right + ox > box.left - left) {
      if (other.bottom <= box.top) top = Math.min(top, (box.top - other.bottom) / 2);
      if (other.top >= box.bottom) bottom = Math.min(bottom, (other.top - box.bottom) / 2);
    }
  }
  return { left, right, top, bottom };
}
/** Operator entry only: no output geometry, synthetic clicks, key handlers or extra focus stops. */
export function installHitAreas30(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win) return () => undefined;
  const owned = new Set<HTMLElement>();
  let queued = false,
    stopped = false;
  const scan = () => {
    queued = false;
    if (stopped) return;
    const controls = [
      ...doc.querySelectorAll<HTMLElement>('button,a[href],[role="button"],input[type="range"]'),
    ]
      .filter(
        (n) =>
          !n.closest('[data-layer],[data-testid="live-preview"],[data-show-control]') &&
          n.getClientRects().length,
      )
      .map((node) => ({ node, box: node.getBoundingClientRect() }));
    const boxes = controls.map((c) => c.box);
    const next = new Set<HTMLElement>();
    for (const { node, box } of controls) {
      if (
        node.tagName === 'INPUT' ||
        box.width < 16 ||
        box.height < 16 ||
        (box.width >= 32 && box.height >= 32)
      )
        continue;
      next.add(node);
      let area = node.querySelector<HTMLElement>(':scope > [data-hit-area30]');
      if (!area) {
        area = doc.createElement('span');
        area.setAttribute('data-hit-area30', '');
        area.setAttribute('aria-hidden', 'true');
        node.append(area);
        node.setAttribute('data-hit-control30', '');
        owned.add(node);
      }
      const pad = hitPadding30(box, boxes);
      const inset = `${-pad.top}px ${-pad.right}px ${-pad.bottom}px ${-pad.left}px`;
      if (area.style.inset !== inset) area.style.inset = inset;
    }
    for (const node of owned)
      if (!next.has(node)) {
        node.querySelector(':scope > [data-hit-area30]')?.remove();
        node.removeAttribute('data-hit-control30');
        owned.delete(node);
      }
  };
  const schedule = () => {
    if (!queued && !stopped) {
      queued = true;
      queueMicrotask(scan);
    }
  };
  const resize = new ResizeObserver(schedule);
  resize.observe(doc.body);
  const mutations = new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          r.type === 'attributes' ||
          [...r.addedNodes, ...r.removedNodes].some(
            (n) => !(n instanceof win.Element) || !n.hasAttribute('data-hit-area30'),
          ),
      )
    )
      schedule();
  });
  mutations.observe(doc.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'hidden', 'open'],
  });
  win.addEventListener('resize', schedule);
  doc.addEventListener('scroll', schedule, true);
  scan();
  return () => {
    stopped = true;
    resize.disconnect();
    mutations.disconnect();
    win.removeEventListener('resize', schedule);
    doc.removeEventListener('scroll', schedule, true);
    for (const node of owned) {
      node.querySelector(':scope > [data-hit-area30]')?.remove();
      node.removeAttribute('data-hit-control30');
    }
  };
}
