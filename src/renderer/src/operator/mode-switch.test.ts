import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MouseEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotice } from './actions';
import { useDoubleClickSwitch, WORDS_MS, type DoubleClickSwitch } from './mode-switch';

/*
 * What a change of Pro and Simple does besides (alpha.31, for an older computer): one click's words come only once no
 * second click has, so no notice is drawn under a double-click; and the mark on <html> that hides the buttons' keys
 * stays through the change, so no icon, key and button is styled again for it.
 */
const click = (detail: number) => ({ detail }) as MouseEvent;
let made: DoubleClickSwitch;
const go = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  go.mockClear();
  useNotice.setState({ text: null });
  const Switch = () => {
    made = useDoubleClickSwitch('Simple Mode', go);
    return null;
  };
  renderToStaticMarkup(createElement(Switch));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a mode’s switch', () => {
  it('says to double-click it after one click that stays alone', () => {
    made.onClick(click(1));
    expect(useNotice.getState().text).toBeNull();
    vi.advanceTimersByTime(WORDS_MS);
    expect(useNotice.getState().text).toBe('Double-click Simple Mode to switch to Simple Mode.');
    expect(go).not.toHaveBeenCalled();
  });

  it('switches at a double-click, and says nothing', () => {
    const said: (string | null)[] = [];
    const stop = useNotice.subscribe((s) => said.push(s.text));
    made.onClick(click(1));
    vi.advanceTimersByTime(120);
    made.onClick(click(2));
    made.onDoubleClick();
    vi.advanceTimersByTime(5000);
    stop();
    expect(go).toHaveBeenCalledOnce();
    expect(said.filter((text) => text !== null)).toEqual([]);
  });

  it('answers the keyboard at once: Enter again within two seconds', () => {
    made.onClick(click(0));
    expect(useNotice.getState().text).toBe('Press Enter again to switch to Simple Mode.');
    made.onClick(click(0));
    expect(go).toHaveBeenCalledOnce();
  });
});

it('keeps the keys’ mark on the window through a change of mode: the window follows Alt, not the bar of each mode', () => {
  const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8');
  const whole = app.slice(app.indexOf('export function App()'), app.indexOf('function ProApp('));
  expect(whole).toContain('useLayoutEffect(() => connectKeyHints(window), []);');
  expect(readFileSync(join(__dirname, '../help/HelpSwitch.tsx'), 'utf8')).not.toContain('connectKeyHints');
});
