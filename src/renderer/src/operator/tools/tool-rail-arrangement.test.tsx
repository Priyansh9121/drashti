import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TOOL_BY_ID } from '../live/live-tools';
import { TOOL_IDS, type ToolId } from './tool-dock-state';
import type { ToolRailPlacement } from './tool-dock-navigation';
import { ToolRail } from './ToolRail';
import { GOLD_BAR } from '../../ui/drawing/signature';

const draw = (placement: ToolRailPlacement, compact = false, selected: ToolId | null = 'messages') => {
  const props = {
    placement,
    compact,
    eligible: TOOL_IDS,
    selected,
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

describe('chosen tools keep their gold bar inside their own trigger', () => {
  const cases = (['topbar', 'rail', 'grid'] as const).flatMap((placement) =>
    [false, true].flatMap((compact) => TOOL_IDS.map((selected) => ({ placement, compact, selected }))),
  );
  it.each(cases)(
    '$placement compact=$compact chosen=$selected has one gold bar on its visible trigger',
    ({ placement, compact, selected }) => {
      const html = draw(placement, compact, selected);
      const folded = placement === 'topbar' && compact && ['qr-code', 'midi', 'osc'].includes(selected);
      const triggerId = folded ? 'tool-more' : `tool-rail-${selected}`;
      const trigger = new RegExp(`<button[^>]*data-testid="${triggerId}"[^>]*>[\\s\\S]*?</button>`, 'u').exec(
        html,
      )?.[0];
      expect(trigger, 'the selected tool has its own visible navigation trigger').toBeDefined();
      expect(html.match(/data-tool-open-bar=""/gu)).toHaveLength(1);
      expect(trigger).toContain('data-tool-open-bar=""');
      expect(trigger).toContain(GOLD_BAR);
      expect(trigger).not.toContain('data-tool-slot=');
      expect(html).not.toContain('data-testid="tool-drawer"');
    },
  );

  it.each(['topbar', 'rail', 'grid'] as const)(
    '%s has no open bar when every tool is closed',
    (placement) => {
      expect(draw(placement, true, null)).not.toContain('data-tool-open-bar');
    },
  );
});
