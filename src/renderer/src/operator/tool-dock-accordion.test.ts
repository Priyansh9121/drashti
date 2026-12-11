import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TOOL_BY_ID } from './live-tools';
import { ToolDock } from './ToolDock';
import { PRO_TOOL_IDS, type ToolId } from './tool-dock-state';
import { createToolDockStore } from './tool-dock-store';

/*
 * A tool's panel opens right under its own button (alpha.28; the owner, 11 Dec 2026 ~18:27: "opening audio, and all
 * features are as it is, but then i realised audio tab opened underneath. why this logic? doesnt make sense."; his
 * card answer: "Right under its button (Recommended): Audio's panel opens directly below the Audio button and the
 * buttons under it move down. One open at a time; click again to close."). Until then it opened at the foot of the
 * whole list. The drawer is the Tools grid's own row now: after the open tool's row (two a row below 1360 px, one a row
 * from 1360 and in a narrow column), across the whole row, and the buttons after it are pushed one row down by a room
 * held for it inside the toolbar. The toolbar still holds only its buttons (ARIA), one Tab stop; the panel follows it.
 * Placeholder markup only.
 */

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'wbr',
]);

/** The whole element (its opening tag to its closing tag) whose opening tag holds `marker`. */
function element(html: string, marker: string): string {
  const at = html.indexOf(marker);
  if (at < 0) return '';
  const start = html.lastIndexOf('<', at);
  const tags = /<(\/?)([a-zA-Z][\w-]*)[^>]*?(\/?)>/gu;
  tags.lastIndex = start;
  let depth = 0;
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    const name = (m[2] ?? '').toLowerCase();
    if (m[1] === '/') depth--;
    else if (m[3] !== '/' && !VOID.has(name)) depth++;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  return '';
}

const draw = (open: ToolId | null) => {
  const controller = createToolDockStore();
  const detach = controller.attach({
    hasModal: () => false,
    afterModalFocusReturn: () => () => undefined,
    beforeChange: () => undefined,
  });
  if (open) controller.request(open, 'rail', true);
  const html = renderToStaticMarkup(
    createElement(ToolDock, {
      controller,
      modalBoundary: { hasModal: () => false, afterModalFocusReturn: () => () => undefined },
      renderTool: (id) => createElement('section', {}, createElement('h2', {}, TOOL_BY_ID[id].name)),
    }),
  );
  detach();
  return html;
};

describe('a tool opens right under its own button (the owner, 11 Dec 2026)', () => {
  it('lays the drawer in the Tools grid after the toolbar, never inside it', () => {
    const html = draw('timers');
    const grid = element(html, 'data-testid="tool-grid"');
    expect(grid, 'the Tools grid').not.toBe('');
    const bar = element(grid, 'role="toolbar"');
    const drawer = element(grid, 'data-testid="tool-drawer"');
    expect(bar).toContain('aria-label="Tools"');
    expect(drawer).toContain('data-tool-slot="timers"');
    // The toolbar holds its ten buttons (its own test id, tool-rail-scroll, aside) and the room kept for the panel,
    // nothing of any panel.
    const buttons = [...bar.matchAll(/data-testid="tool-rail-([a-z-]+)"/gu)]
      .map((m) => m[1])
      .filter((id) => id !== 'scroll');
    expect(buttons).toEqual([...PRO_TOOL_IDS]);
    expect(bar).not.toContain('data-tool-slot');
    expect(bar).not.toContain('data-testid="tool-drawer"');
    expect(grid.indexOf('data-testid="tool-drawer"')).toBeGreaterThan(grid.indexOf(bar) + bar.length - 1);
  });

  it('puts the panel in the row after its button’s, for two a row and one a row, and holds that row in the toolbar', () => {
    // Ten Pro tools; Timers is the fifth: row 3 of 5 two a row (the panel in row 4, the toolbar over 6 rows), row 5 of
    // 10 one a row (the panel in row 6, the toolbar over 11).
    const grid = element(draw('timers'), 'data-testid="tool-grid"');
    const style = /data-testid="tool-grid"[^>]*style="([^"]*)"/u.exec(grid)?.[1] ?? '';
    expect(style).toContain('--tools-row-2:4');
    expect(style).toContain('--tools-span-2:6');
    expect(style).toContain('--tools-row-1:6');
    expect(style).toContain('--tools-span-1:11');
    const room = element(element(grid, 'role="toolbar"'), 'data-tool-room');
    expect(room).toContain('aria-hidden="true"');
    // Audio, the first: right under the first row either way.
    const audio = element(draw('audio'), 'data-testid="tool-grid"');
    expect(audio).toContain('--tools-row-2:2');
    expect(audio).toContain('--tools-row-1:2');
  });

  it('with no tool open, the line under the last row and no room held', () => {
    const grid = element(draw(null), 'data-testid="tool-grid"');
    expect(grid).toContain('--tools-row-2:6');
    expect(grid).toContain('--tools-span-2:5');
    expect(grid).toContain('--tools-row-1:11');
    expect(grid).toContain('--tools-span-1:10');
    expect(grid).not.toContain('data-tool-room');
    expect(element(grid, 'data-testid="tool-drawer"')).toContain('Choose a tool above.');
  });
});
