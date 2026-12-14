/**
 * The full-column flow keeps its existing over-playlists behavior. Only actual header/pinned-content measurements
 * determine its minimum room; there is no flow splitter, remembered height, or new share setting.
 */
export function flowRoomMinimum(
  headerHeight: number,
  pinnedHeight: number,
  view: 'list' | 'page' = 'list',
): number {
  const pinned = Math.ceil(Math.max(0, headerHeight) + Math.max(0, pinnedHeight));
  return pinned === 0 ? 0 : pinned + (view === 'page' ? 192 : 96);
}

/** Follow the actual existing header and steady Now/Next block, including a newly read/replaced PDF. */
export function observeFlowMinimum(root: HTMLElement, report: (minimum: number) => void): () => void {
  let watched: Element[] = [];
  const measure = () => {
    const header = root.querySelector<HTMLElement>('[data-testid="sabha-flow"] > header');
    const pinned = root.querySelector<HTMLElement>('[data-testid="sabha-flow-body"]')?.firstElementChild;
    const next = [header, pinned].filter((element): element is HTMLElement => element instanceof HTMLElement);
    if (next.length !== watched.length || next.some((element, index) => element !== watched[index])) {
      resize.disconnect();
      watched = next;
      for (const element of watched) resize.observe(element);
    }
    const page = root.querySelector('[data-testid="flow-page-view"]') !== null;
    report(
      flowRoomMinimum(
        header?.getBoundingClientRect().height ?? 0,
        pinned?.getBoundingClientRect().height ?? 0,
        page ? 'page' : 'list',
      ),
    );
  };
  const resize = new ResizeObserver(measure);
  const children = new MutationObserver(measure);
  children.observe(root, { childList: true, subtree: true });
  measure();
  return () => {
    resize.disconnect();
    children.disconnect();
  };
}
