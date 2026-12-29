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
    observed = new Set<Element>(),
    /** Put in since the last look: only in these is looked, never through a whole long list at each few rows of it. */
    put = new Set<Element>([doc.body]),
    /** Of another class since then. */
    worn = new Set<Element>();
  let queued = false,
    stopped = false;
  // All are read before the first is written: each size read after a change laid the window out anew, at a change of the
  // colours once for every list in it (alpha.33).
  const paint = (these: Iterable<HTMLElement>) => {
    const read = [...these].map((pane) => ({
      pane,
      value: scrollEdges30(pane.scrollTop, pane.scrollHeight, pane.clientHeight),
    }));
    for (const { pane, value } of read)
      if (pane.getAttribute('data-scroll-edges') !== value) pane.setAttribute('data-scroll-edges', value);
  };
  const isPane = (n: Element) =>
    n.isConnected && n.matches(selector) && !n.closest(excluded) && !n.matches(privateWhole);
  const scan = () => {
    queued = false;
    if (stopped) return;
    for (const old of panes)
      if (!isPane(old)) {
        old.removeAttribute('data-scroll-edges');
        panes.delete(old);
      }
    for (const node of put) for (const n of node.querySelectorAll(selector)) worn.add(n);
    for (const n of [...put, ...worn]) if (isPane(n)) panes.add(n as HTMLElement);
    put.clear();
    worn.clear();
    const sizes = new Set<Element>();
    for (const pane of panes) {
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
    paint(panes);
  });
  const mutations = new MutationObserver((records) => {
    for (const record of records) {
      const node = record.target instanceof Element ? record.target : record.target.parentElement;
      // A clock's words changing in a row change no pane unless they change its height, which `resize` tells: only a
      // pane's own words are read again. Nor does the paint of its digits' roll, laid over it (motion/operator/operator-paint.ts).
      // Every tick of a video's time bars measured every list three or four times (alpha.31).
      if (record.type === 'characterData' && node && !panes.has(node as HTMLElement)) continue;
      const moved = [...record.addedNodes, ...record.removedNodes];
      if (moved.length > 0 && moved.every(isPaint)) continue;
      // Nothing of the live picture is kept for a look that may not come for hours.
      if (node?.closest(excluded)) continue;
      if (record.type === 'attributes' && node) worn.add(node);
      for (const n of record.addedNodes) if (n instanceof Element) put.add(n);
      schedule();
    }
  });
  mutations.observe(doc.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  const scroll = (event: Event) => {
    if (event.target instanceof HTMLElement && panes.has(event.target)) paint([event.target]);
  };
  doc.addEventListener('scroll', scroll, true);
  scan();
  return () => {
    stopped = true;
    resize.disconnect();
    mutations.disconnect();
    doc.removeEventListener('scroll', scroll, true);
    for (const pane of panes) pane.removeAttribute('data-scroll-edges');
  };
}
