import type { HTMLAttributes, KeyboardEvent, ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WallpaperPickerView } from './WallpaperPicker';

afterEach(() => vi.unstubAllGlobals());

function keyboard(
  key: string,
  options: {
    columns?: number;
    current?: number;
    repeat?: boolean;
    prevented?: boolean;
    portaled?: boolean;
    inGrid?: boolean;
  } = {},
) {
  const close = vi.fn();
  const choices = Array.from({ length: 6 }, () => ({ focus: vi.fn(), click: vi.fn() }));
  const grid = { querySelectorAll: () => choices };
  const target = {
    closest: (selector: string) =>
      selector === '[data-wallpaper-grid]'
        ? options.inGrid === false
          ? null
          : grid
        : choices[options.current ?? 1],
  };
  const event = {
    key,
    repeat: options.repeat ?? false,
    defaultPrevented: options.prevented ?? false,
    currentTarget: { contains: () => options.portaled !== true },
    target,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  };
  vi.stubGlobal('getComputedStyle', () => ({
    gridTemplateColumns: Array.from({ length: options.columns ?? 2 }, () => '80px').join(' '),
  }));
  const view: ReactElement<HTMLAttributes<HTMLDivElement>> = WallpaperPickerView({
    onClose: close,
    box: { left: 6, bottom: 78, width: 212, maxHeight: 505 },
  });
  view.props.onKeyDown?.(event as unknown as KeyboardEvent<HTMLDivElement>);
  return { close, choices, event };
}

describe('keyboard behavior in the approved nonmodal picker', () => {
  it.each([
    [2, 3],
    [3, 4],
  ])('ArrowDown uses the actual %s-column grid', (columns, destination) => {
    const { choices, close, event } = keyboard('ArrowDown', { columns });
    expect(choices[destination]?.focus).toHaveBeenCalledOnce();
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
  });

  it.each([
    ['ArrowUp', 4, 2],
    ['ArrowLeft', 1, 0],
    ['ArrowRight', 1, 2],
    ['Home', 3, 0],
    ['End', 1, 5],
  ] as const)('%s moves the keyboard without choosing', (key, current, destination) => {
    const { choices } = keyboard(key, { current });
    expect(choices[destination]?.focus).toHaveBeenCalledOnce();
    for (const choice of choices) expect(choice.click).not.toHaveBeenCalled();
  });

  it.each(['Enter', ' '])('%s activates the tile through its original button', (key) => {
    const { choices, event } = keyboard(key);
    expect(choices[1]?.click).toHaveBeenCalledOnce();
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
  });

  it('does not choose repeatedly while Enter is held', () => {
    const { choices, event } = keyboard('Enter', { repeat: true });
    for (const choice of choices) expect(choice.click).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  it('closes on its own Escape and allows the host to return focus', () => {
    const { close, event } = keyboard('Escape');
    expect(close).toHaveBeenCalledOnce();
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
  });

  it.each(['F12', 'F2', 'b'])('leaves the existing show key %s to the operator keymap', (key) => {
    const { close, event } = keyboard(key);
    expect(close).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.stopPropagation).not.toHaveBeenCalled();
  });

  it('leaves an editor or menu portal’s Escape to that original surface', () => {
    const { close, event } = keyboard('Escape', { portaled: true });
    expect(close).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('respects a child control’s already handled Escape', () => {
    const { close, event } = keyboard('Escape', { prevented: true });
    expect(close).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('leaves Import and Close outside the grid’s arrow handling', () => {
    const { event } = keyboard('ArrowRight', { inGrid: false });
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.stopPropagation).not.toHaveBeenCalled();
  });
});
