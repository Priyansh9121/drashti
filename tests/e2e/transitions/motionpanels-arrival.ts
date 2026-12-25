/** Pause at React's commit, before a delayed first rendering frame can outlast the whole entrance. */
export function pauseStructuralArrival({
  click,
  arrival,
}: {
  click: string;
  arrival: string;
}): Promise<number> {
  return new Promise((resolve, reject) => {
    const capture = () => {
      const node = document.querySelector(arrival);
      if (!node) return;
      const animations = node.getAnimations();
      for (const animation of animations) animation.pause();
      changes.disconnect();
      resolve(animations.length);
    };
    const changes = new MutationObserver(capture);
    changes.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
    const button = document.querySelector<HTMLButtonElement>(click);
    if (!button) {
      changes.disconnect();
      reject(new Error(`No structural trigger: ${click}`));
      return;
    }
    button.click();
    capture();
  });
}

/** Observe actual CSS animation objects at commit. A replay is a new object, even on the same element. */
export function watchStructuralCss(record: (target: Element, name: string) => void): () => void {
  const seen = new WeakSet<Animation>();
  const capture = () => {
    for (const animation of document.getAnimations()) {
      if (!(animation instanceof CSSAnimation) || seen.has(animation)) continue;
      seen.add(animation);
      const target = (animation.effect as KeyframeEffect | null)?.target;
      if (target) record(target, animation.animationName);
    }
  };
  const changes = new MutationObserver(capture);
  changes.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  capture();
  return () => changes.disconnect();
}
