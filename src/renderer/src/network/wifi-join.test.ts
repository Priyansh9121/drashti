import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { REPORT_PRIVATE_ATTR } from '../../../shared/help/report-private';
import { WifiJoinCard, WifiJoinForm, WifiJoinSummary } from './WifiJoinCard';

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
    const controls = markup.match(/<(?:input|select)\b[^>]*>|<button\b[^>]*role="switch"[^>]*>/gu) ?? [];
    expect(controls.length).toBeGreaterThanOrEqual(5);
    for (const control of controls) expect(control).toContain(`${REPORT_PRIVATE_ATTR}=""`);
    expect(markup).toContain('type="password"');
    expect(markup).not.toContain('type="text" value="placeholder-private-password"');
  });

  it('keeps the whole Wi-Fi card off paper now that no poster print rule hides it', () => {
    for (const editable of [true, false]) {
      const markup = renderToStaticMarkup(createElement(WifiJoinCard, { editable }));
      const card = /<section\b[^>]*data-testid="wifi-join-card"[^>]*>/u.exec(markup)?.[0] ?? '';
      expect(card).toContain(`${REPORT_PRIVATE_ATTR}=""`);
      expect(card).toMatch(/\sclass="(?:[^"]*\s)?print:hidden(?:\s[^"]*)?"/u);
    }
  });
});
