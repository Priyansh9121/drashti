/** S5 observations only. Slot keys can be reused by a different media-element attempt. */
export interface PictureJump {
  key: string;
  element: number;
  from: number;
  to: number | null;
  connectedAtStart: boolean;
  connectedAtEnd: boolean | null;
  closedBy: 'seeked' | 'emptied' | 'removed' | null;
}

interface PictureVideo {
  dataset: Record<string, string | undefined>;
  isConnected: boolean;
  seeking: boolean;
  addEventListener(type: string, listener: (event: { target: unknown; type: string }) => void): void;
}

/** Structural browser surface also used by the deterministic detached-element regression tests. */
export interface PictureJumpEnvironment {
  HTMLVideoElement: new (...args: never[]) => PictureVideo;
  document: {
    body: unknown;
    querySelectorAll(selector: string): Iterable<PictureVideo>;
    addEventListener(
      type: string,
      listener: (event: { target: unknown; type: string }) => void,
      capture: boolean,
    ): void;
  };
  MutationObserver: new (changed: () => void) => {
    observe(target: unknown, options: { childList: boolean; subtree: boolean }): void;
  };
  s5PictureJumps?: PictureJump[];
  s5PictureIdentity?: (element: unknown) => number;
}

/** Self-contained for installation in each real page with Playwright's evaluate. */
export function watchPictureJumps(environment?: PictureJumpEnvironment): void {
  const scope = environment ?? (globalThis as unknown as PictureJumpEnvironment);
  const { document, HTMLVideoElement, MutationObserver } = scope;
  const jumps: PictureJump[] = [];
  scope.s5PictureJumps = jumps;
  const open = new Map<PictureVideo, PictureJump>();
  const identities = new WeakMap<PictureVideo, number>();
  const bound = new WeakSet<PictureVideo>();
  let next = 0;
  scope.s5PictureIdentity = (element) => {
    if (!(element instanceof HTMLVideoElement)) return 0;
    bind(element);
    return identities.get(element) ?? 0;
  };
  const close = (el: PictureVideo, why: PictureJump['closedBy']): void => {
    const jump = open.get(el);
    if (!jump) return;
    // Use when removal is observed, never a guessed earlier time: any observed overlap still fails S5.
    jump.to = Date.now();
    jump.connectedAtEnd = el.isConnected;
    jump.closedBy = why;
    open.delete(el);
  };
  const seeking = (event: { target: unknown }): void => {
    const el = event.target;
    if (!(el instanceof HTMLVideoElement)) return;
    bind(el);
    if (!el.isConnected || open.has(el) || el.dataset['bgSlot'] === undefined || jumps.length >= 5000) return;
    const jump: PictureJump = {
      key: el.dataset['bgSlot'],
      element: identities.get(el) ?? 0,
      from: Date.now(),
      to: null,
      connectedAtStart: el.isConnected,
      connectedAtEnd: null,
      closedBy: null,
    };
    open.set(el, jump);
    jumps.push(jump);
  };
  const terminal = (event: { target: unknown; type: string }): void => {
    const el = event.target;
    if (!(el instanceof HTMLVideoElement) || (event.type === 'seeked' && el.seeking)) return;
    close(el, event.type === 'emptied' ? 'emptied' : 'seeked');
  };
  function bind(el: PictureVideo): void {
    if (bound.has(el)) return;
    bound.add(el);
    identities.set(el, ++next);
    // Detached media events have no path through document. Listen on the exact instance before its cleanup.
    el.addEventListener('seeking', seeking);
    el.addEventListener('seeked', terminal);
    el.addEventListener('emptied', terminal);
  }
  // Capture discovers an inserted element even before the child-list observer's microtask runs.
  document.addEventListener('seeking', seeking, true);
  const changed = (): void => {
    for (const el of open.keys()) if (!el.isConnected) close(el, 'removed');
    for (const el of document.querySelectorAll('video[data-bg-slot]')) bind(el);
  };
  new MutationObserver(changed).observe(document.body, { childList: true, subtree: true });
  changed();
}
