import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LiveMonitor } from '../layout/columns/ArrangementLive';
import source from '../layout/columns/ArrangementLiveTools.tsx?raw';

/*
 * The video input's button (input-on-audience) under Back and Next, still as LIVE's own rows come and go: alpha.28 kept
 * it still (video-cue-still.spec.ts:1547); alpha.29 drew it after LIVE's rows, and it moved 92 px down as a video's
 * time bar came (SC-SPECS2B-REPORT.md). It is drawn first, above them. The real geometry is that spec.
 */

const mark = (id: string) => createElement('div', { 'data-part': id }, id);
const at = (html: string, id: string) => html.indexOf(`data-part="${id}"`);

describe('LIVE’s accessory above LIVE’s own rows', () => {
  it('draws the accessory first under Back · Next · Oops, then LIVE’s rows, then the tools’ details', () => {
    const html = renderToStaticMarkup(
      createElement(LiveMonitor, {
        platform: 'darwin',
        run: () => undefined,
        accessory: mark('input'),
        details: mark('details'),
      }),
    );
    const rows = html.indexOf('data-testid="arrangement-live-details"');
    expect(rows, 'LIVE’s rows').toBeGreaterThan(html.indexOf('data-testid="show-oops"'));
    expect(at(html, 'input'), 'the accessory, in LIVE’s rows').toBeGreaterThan(rows);
    expect(at(html, 'input'), 'the accessory before the details').toBeLessThan(at(html, 'details'));
  });

  it('is how Pro Mode’s arranged LIVE takes the video input: as its accessory, not in its details', () => {
    expect(source).toContain('accessory={liveAccessory}');
    expect(source.match(/\{liveAccessory\}/gu) ?? []).toHaveLength(1);
  });
});
