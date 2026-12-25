import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { LayerBar } from '../live/LayerBar';
import { ToolRail } from '../tools/ToolRail';
import { LIVE_TOOLS } from '../live/live-tools';

it('keeps native bar targets unmarked as moving paint and marks only their existing inner words and icons', () => {
  const html = renderToStaticMarkup(createElement(LayerBar, { platform: 'darwin', run: () => undefined }));
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/gu) ?? [];
  const covers = buttons.filter((button) =>
    /data-testid="(?:wallpaper-button|blackout-button)"/u.test(button),
  );
  expect(covers).toHaveLength(2);
  for (const button of covers) {
    const opening = button.slice(0, button.indexOf('>') + 1);
    expect(opening).toContain('data-console-button30=""');
    expect(opening).not.toContain('data-console-motion-paint30');
    expect(button).toMatch(/<span[^>]*data-console-label30=""[^>]*data-console-motion-paint30=""/u);
    expect(button).toMatch(/<svg[^>]*data-console-motion-paint30=""/u);
  }
  expect(html).toContain('data-show-control="true"');
});
it('gives every native rail icon and caption private paint without an added wrapper or changed glyph size', () => {
  const html = renderToStaticMarkup(
    createElement(ToolRail, {
      eligible: LIVE_TOOLS.map((tool) => tool.id),
      selected: null,
      statuses: [],
      roving: 'audio',
      bodyId: (id) => `proof-${id}`,
      onFocusTool: () => undefined,
      onSelect: () => undefined,
      registerTrigger: () => undefined,
    }),
  );
  expect(html.match(/data-tool-icon=/gu)).toHaveLength(LIVE_TOOLS.length);
  for (const tool of LIVE_TOOLS) {
    expect(html).toMatch(
      new RegExp(
        `<span[^>]*data-tool-icon="${tool.id}"[^>]*data-console-icon30=""[^>]*data-console-motion-paint30=""`,
        'u',
      ),
    );
    expect(html).toContain(
      `data-console-label30="" data-console-motion-paint30="" class="min-w-0 truncate">${tool.name}</span>`,
    );
  }
  for (const opening of html.match(/<button\b[^>]*>/gu) ?? [])
    expect(opening).not.toContain('data-console-motion-paint30');
});
