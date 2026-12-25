import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { REPORT_PRIVATE_ATTR } from '../../../shared/help/report-private';
import { PairingCard } from '../screens/NodesSection';
import { SecretValue } from './EventsOutDialog';

/*
 * Report a Problem's picture of the window blanks what is marked private (main/report/private-parts.ts), as it
 * blanks the phones' pairing code and the QR codes (security SEC-5): the Events Out secret, shown once, and the
 * code an output node pairs with. Made-up values only.
 */

/** The element carrying `text`, and whether it (or a box around it) is marked private. */
function privateAround(markup: string, text: string): boolean {
  const at = markup.indexOf(text);
  expect(at).toBeGreaterThan(-1);
  const before = markup.slice(0, at);
  // The nearest opening tags before the text: the private mark must be on one that is still open there.
  const open: string[] = [];
  for (const m of before.matchAll(/<(\/?)([a-z]+)([^>]*)>/gu)) {
    if (m[1] === '/') open.pop();
    else if (!m[3]?.endsWith('/')) open.push(m[3] ?? '');
  }
  return open.some((attrs) => attrs.includes(`${REPORT_PRIVATE_ATTR}=""`));
}

describe('secrets in the operator window', () => {
  it('the Events Out secret is marked private', () => {
    const markup = renderToStaticMarkup(createElement(SecretValue, { value: 'placeholder-secret-0000' }));
    expect(privateAround(markup, 'placeholder-secret-0000')).toBe(true);
  });

  it('an output node’s pairing code is marked private, its address is not', () => {
    const markup = renderToStaticMarkup(
      createElement(PairingCard, {
        pairing: { code: '123456', expiresAt: Date.now() + 60_000, addresses: ['192.0.2.1'], port: 8741 },
      }),
    );
    expect(privateAround(markup, '123')).toBe(true);
    expect(privateAround(markup, '192.0.2.1')).toBe(false);
  });
});
