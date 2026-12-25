/*
 * The keyboard given by a dialog itself, as it opens (its first control) and as it closes (back to its opener):
 * ui/dialogs/Dialog.tsx. The control has the focus and its ring as with any focus, and a screen reader is told the same, but
 * its tooltip stays out of sight (alpha.27, ui-dialogs11: after any key, a dialog opened from the menu showed its
 * Close's tip over its first line, and Esc put the opener's tip up, for someone using the mouse too). Hover and the
 * user's own Tab, Shift+Tab and arrows show tooltips as before (ui/panels/Tooltip.tsx).
 */

/** What it needs of a control (an HTMLElement): a seam for its unit test. */
export interface QuietControl {
  focus(): void;
  addEventListener(type: 'blur', listener: () => void, options: { once: true }): void;
  readonly ownerDocument: { readonly activeElement: unknown };
}

const quiet = new WeakSet<object>();

/**
 * Give `control` the keyboard quietly: by its own focus(), or by `give` (which may hand it elsewhere). It stays quiet
 * until it loses the focus; when the keyboard went elsewhere, it is not quiet at all.
 */
export function focusQuietly(
  control: QuietControl,
  give: () => void = () => {
    control.focus();
  },
): void {
  quiet.add(control);
  control.addEventListener(
    'blur',
    () => {
      quiet.delete(control);
    },
    { once: true },
  );
  give();
  if (control.ownerDocument.activeElement !== control) quiet.delete(control);
}

/** Whether `target` has the keyboard quietly: its tooltip is not drawn. */
export function isQuietFocus(target: object): boolean {
  return quiet.has(target);
}
