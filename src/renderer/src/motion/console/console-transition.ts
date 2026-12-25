/** Only animations created by the private Console UI enter this registry. */
const owned = new Set<Animation>();
const moving = new WeakMap<HTMLElement, Animation>();
export function trackConsoleAnimation30(animation: Animation): Animation {
  owned.add(animation);
  const remove = () => owned.delete(animation);
  animation.addEventListener('finish', remove, { once: true });
  animation.addEventListener('cancel', remove, { once: true });
  return animation;
}
export function stopConsoleAnimations30(): void {
  for (const animation of owned) animation.cancel();
  owned.clear();
}
type Paint30 = Partial<Pick<CSSStyleDeclaration, 'transform' | 'opacity' | 'filter' | 'clipPath'>>;
/** Sample the current paint before cancelling, then let the final style own the resting frame. */
export function retargetConsole30(
  node: HTMLElement,
  goal: Paint30,
  options: KeyframeAnimationOptions,
  eligible: boolean,
  initial?: Paint30,
): Animation | null {
  const privateUi = node.ownerDocument.body.matches('.operator,.editor,[data-console-private30]');
  if (!privateUi || node.ownerDocument.body.matches('.output,.web,.program')) return null;
  const style = node.ownerDocument.defaultView?.getComputedStyle(node);
  const previous = moving.get(node);
  const from: Record<string, string> = {};
  for (const key of Object.keys(goal) as (keyof Paint30)[])
    from[key] = previous ? (style?.[key] ?? '') : (initial?.[key] ?? style?.[key] ?? '');
  previous?.cancel();
  Object.assign(node.style, goal);
  if (!eligible) return null;
  const animation = trackConsoleAnimation30(node.animate([from, goal], { ...options, fill: 'none' }));
  moving.set(node, animation);
  const clean = () => {
    if (moving.get(node) === animation) moving.delete(node);
  };
  animation.addEventListener('finish', clean, { once: true });
  animation.addEventListener('cancel', clean, { once: true });
  return animation;
}
