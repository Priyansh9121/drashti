import { describe, expect, it } from 'vitest';
import { focusQuietly, isQuietFocus, type QuietControl } from './quiet-focus';

/** A control in a page of its own: focus() gives it the keyboard, blur() takes it away. */
function control(page: { activeElement: unknown } = { activeElement: null }) {
  const blurs: (() => void)[] = [];
  const self: QuietControl & { blur(): void } = {
    ownerDocument: page,
    focus() {
      page.activeElement = self;
    },
    addEventListener(_type, listener) {
      blurs.push(listener);
    },
    blur() {
      page.activeElement = null;
      for (const listener of blurs.splice(0)) listener();
    },
  };
  return self;
}

describe('focusQuietly', () => {
  it('gives the control the keyboard, quiet until it loses it', () => {
    const close = control();
    focusQuietly(close);
    expect(close.ownerDocument.activeElement).toBe(close);
    expect(isQuietFocus(close)).toBe(true);
    close.blur();
    expect(isQuietFocus(close)).toBe(false);
  });

  it('is quiet already as the control takes the keyboard (its focus event comes inside focus())', () => {
    const close = control();
    let quietAsFocused: boolean | null = null;
    focusQuietly(close, () => {
      close.focus();
      quietAsFocused = isQuietFocus(close);
    });
    expect(quietAsFocused).toBe(true);
  });

  it('is not quiet when the keyboard went elsewhere', () => {
    const page = { activeElement: null as unknown };
    const opener = control(page);
    const part = control(page);
    focusQuietly(opener, () => {
      part.focus();
    });
    expect(page.activeElement).toBe(part);
    expect(isQuietFocus(opener)).toBe(false);
    expect(isQuietFocus(part)).toBe(false);
  });

  it('the user’s own focus later is not quiet', () => {
    const close = control();
    focusQuietly(close);
    close.blur();
    close.focus();
    expect(isQuietFocus(close)).toBe(false);
  });

  it('anything else is not quiet', () => {
    expect(isQuietFocus({})).toBe(false);
  });
});
