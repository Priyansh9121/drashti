import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { REPORT_PRIVATE_ATTR } from '../../../shared/report-private';
import { WifiJoinForm, WifiJoinSummary } from './WifiJoinCard';

const details = {
  ssid: 'Placeholder private Wi-Fi',
  password: 'placeholder-private-password',
  authentication: 'WPA' as const,
  hidden: true,
};

describe('operator Wi-Fi display privacy', () => {
  it('marks the shown name and QR private, with no password printed in the summary', () => {
    const markup = renderToStaticMarkup(createElement(WifiJoinSummary, { details }));
    expect(markup).toContain(details.ssid);
    expect(markup).not.toContain(details.password);
    expect(markup).toMatch(
      new RegExp(
        `<[^>]*${REPORT_PRIVATE_ATTR}=""[^>]*data-testid="wifi-network-name"|<[^>]*data-testid="wifi-network-name"[^>]*${REPORT_PRIVATE_ATTR}=""`,
        'u',
      ),
    );
    expect(markup).toMatch(new RegExp(`<svg[^>]*${REPORT_PRIVATE_ATTR}=""`, 'u'));
    expect(markup).not.toContain('<input');
    expect(markup).not.toContain('<button');
  });

  it('marks every form control private and masks the password before any interaction', () => {
    const markup = renderToStaticMarkup(
      createElement(WifiJoinForm, {
        details,
        busy: false,
        onSave: () => undefined,
        onCancel: () => undefined,
      }),
    );
    const controls = markup.match(/<(?:input|select)\b[^>]*>/gu) ?? [];
    expect(controls.length).toBeGreaterThanOrEqual(5);
    for (const control of controls) expect(control).toContain(`${REPORT_PRIVATE_ATTR}=""`);
    expect(markup).toContain('type="password"');
    expect(markup).not.toContain('type="text" value="placeholder-private-password"');
  });
});
