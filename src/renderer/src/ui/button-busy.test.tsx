import type { ComponentProps, ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Button, type ButtonProps } from './Button';

/** The key as it is drawn: its markup, and what a press of it does, by the mouse, Enter or Space: a click. */
function drawn(props: ButtonProps) {
  let key: ReactElement<ComponentProps<'button'>> | undefined;
  const Look = () => (key = Button(props));
  const html = renderToStaticMarkup(<Look />);
  const event = { detail: 0, currentTarget: null, preventDefault: vi.fn() };
  return { html, stopped: event.preventDefault, press: () => key?.props.onClick?.(event as never) };
}

it.each(['busy', 'waits'] as const)(
  '%s: only said to be off, so it keeps the keyboard, and a second press sends nothing',
  (word) => {
    const send = vi.fn();
    const rests = drawn({ [word]: false, onClick: send });
    rests.press();
    expect(rests.stopped).not.toHaveBeenCalled();
    expect(rests.html).not.toMatch(/aria-busy|aria-disabled|data-busy/u);

    const asks = drawn({ [word]: true, onClick: send });
    expect(asks.html).toMatch(/^<button[^>]* aria-busy="true" aria-disabled="true" data-busy=""/u);
    expect(asks.html).not.toContain(' disabled=""');
    asks.press();
    asks.press();
    // Nor is its form sent, which Enter in a field presses it for.
    expect(asks.stopped).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledOnce();

    // The answer came: it may be pressed again. One that is off for another reason is disabled, as ever.
    drawn({ [word]: false, onClick: send }).press();
    expect(send).toHaveBeenCalledTimes(2);
    expect(drawn({ [word]: true, disabled: true }).html).toContain(' disabled=""');
  },
);
