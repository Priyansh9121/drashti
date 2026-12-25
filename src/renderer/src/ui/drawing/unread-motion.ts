export function unreadArrivalFrames30(before: number, count: number, enabled: boolean): Keyframe[] | null {
  return enabled && before === 0 && count > 0
    ? [
        { transform: 'scale(.6)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ]
    : null;
}
/** Opt-in private phone pages only, never Stage, hall, stream or camera pages. */
export function privatePhoneBadge30(doc: Document): boolean {
  const win = doc.defaultView;
  return (
    !!win &&
    doc.body.matches('.web') &&
    doc.documentElement.hasAttribute('data-phone-viewport30') &&
    doc.documentElement.getAttribute('data-phone-input30') === 'pointer' &&
    !doc.hidden &&
    !win.matchMedia('(prefers-reduced-motion:reduce)').matches &&
    !win.matchMedia('(forced-colors:active)').matches &&
    !doc.activeElement?.matches('textarea,input,[contenteditable="true"]')
  );
}
/** Multiple badges in one commit share one source arrival; remounting an old count is not a new message. */
export function createUnreadSource30() {
  let count = 0,
    arriving = false,
    serial = 0;
  return (next: number) => {
    if (count === 0 && next > 0) {
      arriving = true;
      const current = ++serial;
      queueMicrotask(() => {
        if (serial === current) arriving = false;
      });
    }
    if (next === 0) {
      arriving = false;
      serial++;
    }
    count = next;
    return arriving && next > 0;
  };
}
const sources30 = new WeakMap<Document, ReturnType<typeof createUnreadSource30>>();
export function noteUnreadSource30(doc: Document, count: number) {
  let source = sources30.get(doc);
  if (!source) {
    source = createUnreadSource30();
    sources30.set(doc, source);
  }
  return source(count);
}
