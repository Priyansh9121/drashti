import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TOOL_BY_ID } from './live-tools';
import { PRO_TOOL_IDS, type ToolId } from './tool-dock-state';
import type { ToolRailPlacement } from './tool-dock-navigation';
import { ToolRail } from './ToolRail';

const draw = (placement: ToolRailPlacement, compact = false) => {
  const props = {
    placement,
    compact,
    eligible: PRO_TOOL_IDS,
    selected: 'messages' as ToolId,
    statuses: [],
    roving: 'messages' as ToolId,
    bodyId: (id: ToolId) => `placeholder-${id}`,
    onFocusTool: () => undefined,
    onSelect: () => undefined,
    registerTrigger: () => undefined,
  };
  return renderToStaticMarkup(createElement(ToolRail, props));
};

describe('one canonical tool renderer in each arrangement placement', () => {
  it.each(['topbar', 'rail', 'grid'] as const)(
    '%s retains exactly one named trigger per eligible tool and the same roving selection',
    (placement) => {
      const html = draw(placement);
      expect(html).toContain(`data-tool-placement="${placement}"`);
      expect(html.match(/role="toolbar"/gu)).toHaveLength(1);
      expect(html.match(/tabindex="0"/gu)).toHaveLength(1);
      for (const id of PRO_TOOL_IDS) {
        expect(html.match(new RegExp(`data-testid="tool-rail-${id}"`, 'gu')), id).toHaveLength(1);
        expect(html).toContain(`aria-label="${TOOL_BY_ID[id].name}"`);
        expect(html).toContain(`data-tool-icon="${id}"`);
      }
      expect(html).toContain('aria-expanded="true"');
      expect(html).toContain('aria-controls="placeholder-messages"');
      expect(html).not.toContain('data-tool-slot=');
      expect(html).not.toContain('data-testid="tool-drawer"');
      expect(html).not.toContain('tool-rail-picture-in-picture');
      expect(html).not.toContain('tool-rail-sabha-flow');
    },
  );

  it('keeps a named More access point at narrow top-bar widths while retaining one renderer', () => {
    const html = draw('topbar', true);
    expect(html).toContain('data-testid="tool-more"');
    expect(html).toContain('aria-label="More tools"');
    expect(html.match(/role="toolbar"/gu)).toHaveLength(1);
    for (const id of ['qr-code', 'midi', 'osc'])
      expect(html.match(new RegExp(`data-testid="tool-rail-${id}"`, 'gu')), id).toHaveLength(1);
  });
});
