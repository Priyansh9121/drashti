import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TOOL_BY_ID } from '../live/live-tools';
import { TOOL_IDS, type ToolId } from './tool-dock-state';
import { PlacedToolRail } from './ToolRail';
import { GOLD_BAR } from '../../ui/drawing/signature';

const draw = (selected: ToolId | null = 'messages') =>
  renderToStaticMarkup(
    createElement(PlacedToolRail, {
      eligible: TOOL_IDS,
      selected,
      statuses: [],
      roving: 'messages',
      bodyId: (id) => `placeholder-${id}`,
      onFocusTool: () => undefined,
      onSelect: () => undefined,
      registerTrigger: () => undefined,
    }),
  );

describe('the tools in their rail', () => {
  it('retains exactly one named trigger per eligible tool and one roving Tab stop', () => {
    const html = draw();
    expect(html).toContain('data-tool-placement="rail"');
    expect(html.match(/role="toolbar"/gu)).toHaveLength(1);
    expect(html.match(/tabindex="0"/gu)).toHaveLength(1);
    for (const id of TOOL_IDS) {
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
  });
});

describe('chosen tools keep their gold bar inside their own trigger', () => {
  it.each(TOOL_IDS)('%s has the one gold bar on its own button', (selected) => {
    const html = draw(selected);
    const trigger = new RegExp(
      `<button[^>]*data-testid="tool-rail-${selected}"[^>]*>[\\s\\S]*?</button>`,
      'u',
    ).exec(html)?.[0];
    expect(trigger, 'the selected tool has its own visible navigation trigger').toBeDefined();
    expect(html.match(/data-tool-open-bar=""/gu)).toHaveLength(1);
    expect(trigger).toContain('data-tool-open-bar=""');
    expect(trigger).toContain(GOLD_BAR);
  });

  it('has no open bar when every tool is closed', () => {
    expect(draw(null)).not.toContain('data-tool-open-bar');
  });
});
