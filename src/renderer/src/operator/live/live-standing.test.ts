import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LiveColumn } from './LiveColumn';
import { LiveStanding, useLiveStanding } from './live-standing';
import { ToolDock } from '../tools/ToolDock';
import { createToolDockStore } from '../tools/tool-dock-store';

/*
 * LiveColumn's verdict (does the LIVE block stand?) reaches what it holds in the same render (live-standing.ts; mount's
 * S1). ToolDock heard it a commit late, so in the frame after a flip the dock was laid out for the other verdict: the
 * room overflowed, a Windows scrollbar could wrap the status chips, and the verdict could flip back. A static render is
 * one render: what it shows is what that render gave each part. An outer verdict, the other way, shows which one a
 * part took. Placeholder markup only.
 */

function Probe() {
  return createElement('i', { 'data-probe': String(useLiveStanding()) });
}

const within = (standing: boolean, child: ReactNode) =>
  createElement(LiveStanding.Provider, { value: standing }, child);

const column = (rest: ReactNode) =>
  createElement(LiveColumn, { still: createElement('div', { 'data-placeholder-still': '' }), rest });

const dock = () =>
  createElement(ToolDock, {
    controller: createToolDockStore(),
    modalBoundary: { hasModal: () => false, afterModalFocusReturn: () => () => undefined },
  });

/** The opening tag of the element marked `data-testid="${id}"`. */
function tag(html: string, id: string): string {
  const at = html.indexOf(`data-testid="${id}"`);
  if (at < 0) return '';
  return html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1);
}

describe('LiveStanding', () => {
  it('LiveColumn gives what it holds its own verdict, in the render that makes it, never an outer one', () => {
    const html = renderToStaticMarkup(within(false, column(createElement(Probe))));
    expect(tag(html, 'live-column')).toContain('data-still="true"');
    expect(html).toContain('data-probe="true"');
  });

  it('ToolDock lays itself out by the verdict it is given, in the same render', () => {
    const standing = renderToStaticMarkup(within(true, dock()));
    expect(tag(standing, 'tool-dock')).toContain('h-full');
    expect(tag(standing, 'tool-drawer-scroll')).toContain('overflow-y-auto');
    const scrolling = renderToStaticMarkup(within(false, dock()));
    expect(tag(scrolling, 'tool-dock')).not.toContain('h-full');
    expect(tag(scrolling, 'tool-drawer-scroll')).not.toContain('overflow-y-auto');
  });

  it('so the dock in a live column is laid out for the column’s own verdict in the render that makes it', () => {
    const html = renderToStaticMarkup(within(false, column(dock())));
    expect(tag(html, 'live-column')).toContain('data-still="true"');
    expect(tag(html, 'tool-dock')).toContain('h-full');
    expect(tag(html, 'tool-drawer-scroll')).toContain('overflow-y-auto');
  });
});
