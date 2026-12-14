import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ArrangementTools } from './ArrangementTools';
import type { ArrangementToolPlacement } from './arrangement-tools';
import { PRO_TOOL_IDS } from './tool-dock-state';
import { ToolRail } from './ToolRail';

// The real canonical renderer is supplied once. This wrapper owns none of its buttons or state.
const canonicalNode = () =>
  createElement(ToolRail, {
    eligible: PRO_TOOL_IDS,
    selected: 'messages',
    statuses: [],
    roving: 'audio',
    bodyId: (id) => `placeholder-${id}`,
    onFocusTool: () => undefined,
    onSelect: () => undefined,
    registerTrigger: () => undefined,
  });
const render = (placement: ArrangementToolPlacement) =>
  renderToStaticMarkup(createElement(ArrangementTools, { placement, children: canonicalNode() }));

describe('the arrangement tool placement wrapper', () => {
  it.each(['topbar', 'rail', 'grid'] as const)('places the canonical node in the %s host', (placement) => {
    const html = render(placement);
    expect(html).toContain(`data-arrangement-tools="${placement}"`);
    expect(html.match(/role="toolbar"/gu)).toHaveLength(1);
    expect(html.match(/data-testid="tool-rail-audio"/gu)).toHaveLength(1);
  });

  it.each(['topbar', 'rail'] as const)('uses the top zone for the %s host', (placement) => {
    expect(render(placement)).toContain('data-zone="top"');
  });

  it('uses the right zone for the daylight grid host', () => {
    expect(render('grid')).toContain('data-zone="right"');
  });

  it('preserves exactly the supplied canonical toolbar, focus stop and trigger inventory', () => {
    const html = render('rail');
    expect(html.match(/<button/gu)).toHaveLength(PRO_TOOL_IDS.length);
    expect(html.match(/tabindex="0"/gu)).toHaveLength(1);
    expect(html.match(/role="toolbar"/gu)).toHaveLength(1);
    expect(html).not.toContain('data-tool-icon="picture-in-picture"');
    for (const id of PRO_TOOL_IDS) expect(html).toContain(`data-testid="tool-rail-${id}"`);
  });

  it('places an empty canonical node without inventing any tools', () => {
    const html = renderToStaticMarkup(
      createElement(ArrangementTools, { placement: 'topbar', children: null }),
    );
    expect(html).toContain('data-arrangement-tools="topbar"');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('role="toolbar"');
  });
});
