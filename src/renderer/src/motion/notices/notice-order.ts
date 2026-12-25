/*
 * Where notices lie as a stack (notice-stack.ts), one that has just come takes its place in it before anything is
 * measured on it (ui/dialogs/notice-arrival.ts). Apart, and it imports nothing: every window of the app has notices, and only
 * the operator's has the stack.
 */
const stacks = new WeakMap<Element, () => void>();

export function keepsOrder31(area: Element, settle: () => void): () => void {
  stacks.set(area, settle);
  return () => {
    stacks.delete(area);
  };
}
export function takePlace31(node: Element | null): void {
  for (let at = node?.parentElement ?? null; at; at = at.parentElement) stacks.get(at)?.();
}
