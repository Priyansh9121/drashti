/** Keyboard-safe visual viewport, in whole CSS pixels. Pinch zoom keeps the browser's own pan. */
export function phoneViewport30(
  view: { height: number; offsetTop: number; scale: number } | null,
  height: number,
) {
  if (view && Math.abs(view.scale - 1) > 0.01) return null;
  return {
    height: Math.max(1, Math.round(view?.height ?? height)),
    top: Math.max(0, Math.round(view?.offsetTop ?? 0)),
  };
}
/** Only remote/chat/pair entry points opt in; Stage and all show/output pages keep their geometry. */
export function installPhoneViewport30(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win) return () => undefined;
  const html = doc.documentElement,
    view = win.visualViewport;
  let previous = win.innerHeight,
    width = win.innerWidth,
    saved: { height: number; scroll: number } | null = null,
    stopped = false;
  const editing = () => {
    const node = doc.activeElement;
    return node &&
      node instanceof win.HTMLElement &&
      node.matches(
        'textarea,input:not([type="checkbox"],[type="radio"],[type="range"],[type="file"],[type="color"],[type="button"],[type="submit"])',
      )
      ? node
      : null;
  };
  const reveal = (top: number, height: number) => {
    const active = editing();
    if (!active) return;
    const submit = active.closest('form')?.querySelector<HTMLElement>('[type="submit"]');
    for (let pane = active.parentElement; pane; pane = pane.parentElement) {
      if (
        !/auto|scroll/.test(win.getComputedStyle(pane).overflowY) ||
        pane.scrollHeight <= pane.clientHeight + 1
      )
        continue;
      const field = active.getBoundingClientRect(),
        send = submit?.getBoundingClientRect(),
        box = pane.getBoundingClientRect();
      const lo = Math.max(box.top, top) + 8,
        hi = Math.min(box.bottom, top + height) - 8;
      const a = Math.min(field.top, send?.top ?? field.top),
        b = Math.max(field.bottom, send?.bottom ?? field.bottom);
      const fits = b - a <= hi - lo;
      const delta =
        (fits ? b : field.bottom) > hi
          ? (fits ? b : field.bottom) - hi
          : (fits ? a : field.top) < lo
            ? (fits ? a : field.top) - lo
            : 0;
      if (delta) pane.scrollTop = Math.round(pane.scrollTop + delta);
    }
  };
  const sync = () => {
    if (stopped) return;
    const box = phoneViewport30(view, win.innerHeight);
    if (!box) return;
    const root = doc.getElementById('root');
    if (width !== win.innerWidth) {
      saved = null;
      width = win.innerWidth;
    }
    if (!saved && editing() && previous - box.height > 80)
      saved = { height: previous, scroll: root?.scrollTop ?? 0 };
    html.setAttribute('data-phone-viewport30', '');
    html.toggleAttribute('data-phone-keyboard30', !!saved && box.height < saved.height - 80);
    for (const [key, value] of [
      ['--phone-height30', `${box.height}px`],
      ['--phone-top30', `${box.top}px`],
    ])
      if (key && value && html.style.getPropertyValue(key) !== value) html.style.setProperty(key, value);
    if (saved && box.height >= saved.height - 40 && previous < saved.height - 80) {
      if (root) root.scrollTop = saved.scroll;
      saved = null;
    } else reveal(box.top, box.height);
    previous = box.height;
  };
  const focus = () => {
    if (!saved && editing()) saved = { height: previous, scroll: doc.getElementById('root')?.scrollTop ?? 0 };
    sync();
  };
  const pointerInput = () => {
    if (!stopped) html.setAttribute('data-phone-input30', 'pointer');
  };
  const keyboardInput = () => {
    if (!stopped) html.setAttribute('data-phone-input30', 'keyboard');
  };
  doc.addEventListener('pointerdown', pointerInput, { capture: true });
  doc.addEventListener('keydown', keyboardInput, { capture: true });
  view?.addEventListener('resize', sync);
  view?.addEventListener('scroll', sync);
  win.addEventListener('resize', sync);
  win.addEventListener('pageshow', sync);
  doc.addEventListener('focusin', focus);
  sync();
  return () => {
    stopped = true;
    doc.removeEventListener('pointerdown', pointerInput, { capture: true });
    doc.removeEventListener('keydown', keyboardInput, { capture: true });
    html.removeAttribute('data-phone-input30');
    view?.removeEventListener('resize', sync);
    view?.removeEventListener('scroll', sync);
    win.removeEventListener('resize', sync);
    win.removeEventListener('pageshow', sync);
    doc.removeEventListener('focusin', focus);
    html.removeAttribute('data-phone-viewport30');
    html.removeAttribute('data-phone-keyboard30');
    html.style.removeProperty('--phone-height30');
    html.style.removeProperty('--phone-top30');
  };
}
