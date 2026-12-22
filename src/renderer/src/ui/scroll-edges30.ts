/** The small tolerance absorbs a fractional layout pixel, not a hidden row. */
export function scrollEdges30(top: number, height: number, view: number): string {
  if (view <= 0 || height <= view + 1) return '';
  return [top > 1 ? 'top' : '', top + view < height - 1 ? 'bottom' : ''].filter(Boolean).join(' ');
}
/** Operator entry only. No imports or effects in LIVE, rendering, phone, hall or stream pages. */
export function installScrollEdges30(doc: Document): () => void {
  const selector =
    '[class~="overflow-y-auto"],[class~="overflow-auto"],[class~="arrangement-tool-body"],[data-arrangement-alerts]';
  const excluded =
    '[data-layer],[data-testid="live-preview"],[data-testid="live-still"],[data-testid="opening-player"]';
  const privateWhole =
    '[data-testid="live-scroll"],[data-testid="live-rest"],[data-testid="notice-place"],[data-testid="tool-drawer-scroll"]:not([class~="arrangement-tool-body"])';
  const panes = new Set<HTMLElement>(),
    observed = new Set<Element>();
  let queued = false,
    stopped = false;
  const paint = (pane: HTMLElement) => {
    const value = scrollEdges30(pane.scrollTop, pane.scrollHeight, pane.clientHeight);
    if (pane.getAttribute('data-scroll-edges30') !== value) pane.setAttribute('data-scroll-edges30', value);
  };
  const scan = () => {
    queued = false;
    if (stopped) return;
    const next = new Set(
      [...doc.querySelectorAll<HTMLElement>(selector)].filter(
        (n) => !n.closest(excluded) && !n.matches(privateWhole),
      ),
    );
    for (const old of panes)
      if (!next.has(old)) {
        old.removeAttribute('data-scroll-edges30');
        panes.delete(old);
      }
    const sizes = new Set<Element>();
    for (const pane of next) {
      panes.add(pane);
      sizes.add(pane);
      for (const child of pane.children) sizes.add(child);
    }
    for (const old of observed)
      if (!sizes.has(old)) {
        resize.unobserve(old);
        observed.delete(old);
      }
    for (const node of sizes)
      if (!observed.has(node)) {
        resize.observe(node);
        observed.add(node);
      }
    // Read again once this frame is laid out, as an observer started afresh is told then. Read here, after each change
    // to the page, it laid the whole window out again each time (alpha.31: most of the wait in a long list scrolled).
    for (const pane of panes) {
      resize.unobserve(pane);
      resize.observe(pane);
    }
  };
  const isPaint = (node: Node) => node instanceof Element && node.hasAttribute('data-operator-motion-paint');
  const schedule = () => {
    if (!queued && !stopped) {
      queued = true;
      requestAnimationFrame(scan);
    }
  };
  const resize = new ResizeObserver(() => {
    for (const pane of panes) paint(pane);
  });
  const mutations = new MutationObserver((records) => {
    if (
      records.some((record) => {
        const node = record.target instanceof Element ? record.target : record.target.parentElement;
        // A clock's words changing in a row change no pane unless they change its height, which `resize` tells: only a
        // pane's own words are read again. Nor does the paint of its digits' roll, laid over it (motion/operator-paint.ts).
        // Every tick of a video's time bars measured every list three or four times (alpha.31).
        if (record.type === 'characterData' && node && !panes.has(node as HTMLElement)) return false;
        const moved = [...record.addedNodes, ...record.removedNodes];
        if (moved.length > 0 && moved.every(isPaint)) return false;
        return !node?.closest(excluded);
      })
    )
      schedule();
  });
  mutations.observe(doc.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  const scroll = (event: Event) => {
    if (event.target instanceof HTMLElement && panes.has(event.target)) paint(event.target);
  };
  doc.addEventListener('scroll', scroll, true);
  scan();
  return () => {
    stopped = true;
    resize.disconnect();
    mutations.disconnect();
    doc.removeEventListener('scroll', scroll, true);
    for (const pane of panes) pane.removeAttribute('data-scroll-edges30');
  };
}
