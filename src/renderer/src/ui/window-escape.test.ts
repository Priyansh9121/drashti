import { describe, expect, it, vi } from 'vitest';
import { installWindowEscape } from './window-escape';

function setup() {
  const target = Object.assign(new EventTarget(), { close: vi.fn() });
  const remove = installWindowEscape(target as unknown as Window);
  return { target, remove };
}

const key = (extra: Record<string, unknown> = {}, type = 'keydown') =>
  Object.assign(new Event(type, { cancelable: true }), { key: 'Escape', ...extra });

describe('independent tool pages close on Escape', () => {
  it('handles one plain Escape and closes its own page once', () => {
    const { target } = setup();
    const event = key();
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(target.close).toHaveBeenCalledOnce();
  });

  it('leaves an Escape already handled by a menu or dialog alone', () => {
    const { target } = setup();
    const event = key();
    event.preventDefault();
    target.dispatchEvent(event);
    expect(target.close).not.toHaveBeenCalled();
  });

  for (const flag of ['isComposing', 'repeat', 'altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    it(`leaves ${flag} to its owner`, () => {
      const { target } = setup();
      const event = key({ [flag]: true });
      target.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(target.close).not.toHaveBeenCalled();
    });
  }

  it('does not consume another key or a key-up', () => {
    const { target } = setup();
    for (const event of [key({ key: 'Enter' }), key({}, 'keyup')]) {
      target.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(target.close).not.toHaveBeenCalled();
  });

  it('removes the handler when its owner ends', () => {
    const { target, remove } = setup();
    remove();
    const event = key();
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(target.close).not.toHaveBeenCalled();
  });
});
