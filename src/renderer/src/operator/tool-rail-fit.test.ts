import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TOOL_IDS } from './tool-dock-state';
import { ToolRail } from './ToolRail';

/*
 * The Tools rail fits its 32 px buttons across, whatever it scrolls (CI run 46808692068, Windows: middle-help:145 and
 * playlist-head:117 found "tool-rail-scroll scrolls sideways" with the live column at its least, where LIVE stands and
 * the rail scrolls up and down). Its width is the rail's own 40 px, less its padding and its border; a scrollbar of its
 * own would take Windows' thin bar from that too (11 px, as live-stand.test.ts and steady-reserve.test.ts measure it).
 * Read from what the rail draws (no layout here): its classes, and the buttons' square size.
 */

const WINDOWS_THIN_SCROLLBAR = 11;

const PX: Record<string, number> = { 'w-10': 40, 'w-8': 32, 'px-[3px]': 3, 'border-r': 1 };

function rail(standing: boolean) {
  const html = renderToStaticMarkup(
    createElement(ToolRail, {
      eligible: TOOL_IDS,
      selected: null,
      roving: 'audio',
      standing,
      bodyId: (id) => `body-${id}`,
      onFocusTool: () => undefined,
      onSelect: () => undefined,
      registerTrigger: () => undefined,
    }),
  );
  const scroller = /<div[^>]*data-testid="tool-rail-scroll"[^>]*>/u.exec(html)?.[0] ?? '';
  const classes = (/class="([^"]*)"/u.exec(scroller)?.[1] ?? '').split(/\s+/u);
  const buttons = [...html.matchAll(/<button[^>]*data-testid="tool-rail-[a-z-]+"[^>]*>/gu)].map((m) =>
    (/class="([^"]*)"/u.exec(m[0])?.[1] ?? '').split(/\s+/u),
  );
  return { classes, buttons };
}

describe('the Tools rail never scrolls sideways', () => {
  for (const standing of [true, false])
    it(`${standing ? 'LIVE standing (the rail scrolls on its own)' : 'the whole column scrolling'}: every button fits across the rail`, () => {
      const { classes, buttons } = rail(standing);
      expect(classes, 'the rail is 40 px wide').toContain('w-10');
      expect(buttons).toHaveLength(TOOL_IDS.length);
      const scrolls = classes.includes('overflow-y-auto') || classes.includes('overflow-y-scroll');
      expect(scrolls, 'it scrolls up and down only while LIVE stands').toBe(standing);
      const ownBar = scrolls && !classes.includes('[scrollbar-width:none]') ? WINDOWS_THIN_SCROLLBAR : 0;
      const across =
        (PX['w-10'] ?? 0) -
        2 * (classes.includes('px-[3px]') ? (PX['px-[3px]'] ?? 0) : 0) -
        (classes.includes('border-r') ? (PX['border-r'] ?? 0) : 0) -
        ownBar;
      for (const button of buttons) {
        expect(button, 'a 32 px square button').toContain('w-8');
        expect(across, 'the room across the rail for a 32 px button').toBeGreaterThanOrEqual(PX['w-8'] ?? 0);
      }
    });
});
