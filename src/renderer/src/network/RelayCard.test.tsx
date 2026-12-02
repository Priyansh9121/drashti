import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PHONE_RELAY_OFF } from '../../../shared/phone-relay';
import type { PhoneRelayOffer, PhoneRelayStatus } from '../../../shared/phone-relay';
import { REPORT_PRIVATE_ATTR } from '../../../shared/report-private';
import { RelayCard } from './RelayCard';
import type { RelayCardProps } from './RelayCard';

const ENDPOINT = 'wss://relay-placeholder.example/relay/v1';
const OFFER: PhoneRelayOffer = {
  url: 'https://publisher-placeholder.example/v/alpha.25/pair#r=placeholder-room&s=synthetic-only-pair-secret',
  expiresAt: Date.UTC(2099, 0, 1),
  kind: 'remote',
  name: 'Placeholder private relay phone',
};
const CONNECTED: PhoneRelayStatus = {
  on: true,
  configured: true,
  canEnable: true,
  state: 'connected',
  peers: 0,
  reason: null,
};
const props = (more: Partial<RelayCardProps> = {}): RelayCardProps => ({
  editable: true,
  status: { ...CONNECTED },
  config: { endpoint: ENDPOINT },
  offer: null,
  onConfigure: vi.fn(),
  onSetOn: vi.fn(),
  onStartPairing: vi.fn(),
  onCancelPairing: vi.fn(),
  onForget: vi.fn(),
  ...more,
});
const render = (more: Partial<RelayCardProps> = {}): string =>
  renderToStaticMarkup(createElement(RelayCard, props(more)));

/** Read the rendered opening element, independent of attribute ordering or generated React field IDs. */
const opening = (markup: string, testId: string): string => {
  const tag = new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`).exec(markup)?.[0];
  if (!tag) throw new Error(`Rendered control missing: ${testId}`);
  return tag;
};

describe('Phones relay card rendered privacy and mode boundary', () => {
  it('shows an honest unconfigured/default-off status', () => {
    const markup = render({ status: { ...PHONE_RELAY_OFF }, config: null });
    expect(markup).toContain('From any network');
    expect(markup).toContain('not configured');
    expect(markup).not.toContain('Relay connected');
  });

  it('offers the endpoint form and ordinary individually paired device kinds only in Pro', () => {
    const markup = render();
    expect(opening(markup, 'relay-endpoint')).toContain(`value="${ENDPOINT}"`);
    expect(opening(markup, 'relay-configure')).toContain('button');
    expect(opening(markup, 'relay-pair-name')).toContain('input');
    expect(opening(markup, 'relay-kind')).toContain('select');
    expect([...markup.matchAll(/<option\s+value="([^"]+)"/gu)].map((match) => match[1])).toEqual([
      'remote',
      'stage',
    ]);
    expect(markup).not.toContain('six-digit');
    expect(markup).not.toContain('pairing-code');
  });

  it('disables enable until the trusted configuration gates permit it', () => {
    const markup = render({ status: { ...PHONE_RELAY_OFF } });
    const toggle = opening(markup, 'relay-onoff');
    expect(toggle).toContain('disabled=""');
    expect(toggle).toContain('aria-pressed="false"');
    expect(markup).toContain('Turn on from any network');
  });

  it('shows safe status alone in Simple even if stale Pro configuration, offer and errors arrive', () => {
    const markup = render({ editable: false, offer: OFFER, error: `Private error for ${ENDPOINT}` });
    expect(markup).toContain('From any network');
    expect(markup).not.toMatch(/<(?:input|select|button)\b/u);
    for (const privateValue of [
      ENDPOINT,
      OFFER.name,
      OFFER.url,
      'synthetic-only-pair-secret',
      'Private error',
    ])
      expect(markup).not.toContain(privateValue);
    expect(markup).not.toContain('relay-offer');
    expect(markup).not.toContain('Forget relay');
  });

  it('distinguishes a connected relay with no phone from actual connected phone counts', () => {
    const waiting = render();
    expect(waiting).toContain('Relay connected; waiting for a phone.');
    expect(waiting).not.toContain('phones can connect from anywhere');
    expect(render({ status: { ...CONNECTED, peers: 2 } })).toContain('Relay connected; 2 phones connected.');
  });

  it('does not claim a connection while connecting or after a failure', () => {
    expect(render({ status: { ...CONNECTED, state: 'connecting' } })).toContain('Connecting to the relay.');
    const failed = render({ status: { ...CONNECTED, state: 'failed', reason: 'connection-failed' } });
    expect(failed).toContain('could not connect');
    expect(failed).not.toContain('Relay connected;');
  });

  it('marks the entire private pairing container and uses the existing private QR', () => {
    const markup = render({ offer: OFFER });
    expect(opening(markup, 'relay-offer')).toContain(`${REPORT_PRIVATE_ATTR}=""`);
    expect(opening(markup, 'qr-code')).toContain(`${REPORT_PRIVATE_ATTR}=""`);
    expect(opening(markup, 'qr-code')).toContain('role="img"');
    expect(markup).toContain(OFFER.name);
    expect(markup).toContain('Works once, for two minutes.');
    expect(markup).not.toContain(OFFER.url);
    expect(markup).not.toContain('synthetic-only-pair-secret');
    expect(opening(markup, 'relay-cancel-pairing')).toContain('button');
  });

  it('does not render stale or expired private offers after the relay is off', () => {
    const off = render({ status: { ...CONNECTED, on: false, state: 'off' }, offer: OFFER });
    expect(off).not.toContain('relay-offer');
    expect(off).not.toContain(OFFER.name);
    const expired = render({ offer: { ...OFFER, expiresAt: 0 } });
    expect(expired).not.toContain('relay-offer');
    expect(expired).not.toContain(OFFER.name);
    expect(expired).not.toContain('qr-code');
  });

  it('marks the private endpoint form and enables named Pro actions when configured', () => {
    const markup = render();
    expect(opening(markup, 'relay-config')).toContain(`${REPORT_PRIVATE_ATTR}=""`);
    expect(opening(markup, 'relay-pair')).not.toContain('disabled=""');
    expect(opening(markup, 'relay-forget')).not.toContain('disabled=""');
    expect(opening(markup, 'relay-onoff')).toContain('aria-pressed="true"');
    expect(markup).toContain('Turn off from any network');
  });

  it('disables every visible mutation while its request is pending', () => {
    // A2 emergency policy correction: normal pending work must not trap Off, Cancel or Forget.
    // The original case identity stays stable; each urgent action instead has its own bounded gate.
    const markup = render({ busy: true });
    for (const testId of ['relay-configure', 'relay-pair'])
      expect(opening(markup, testId)).toContain('disabled=""');
    for (const testId of ['relay-onoff', 'relay-forget'])
      expect(opening(markup, testId)).not.toContain('disabled=""');
    expect(opening(render({ busy: true, offer: OFFER }), 'relay-cancel-pairing')).not.toContain(
      'disabled=""',
    );
  });

  it('bounds each urgent control by its own pending request', () => {
    const markup = render({ offer: OFFER, urgentBusy: { off: true, cancel: true, forget: true } });
    for (const testId of ['relay-onoff', 'relay-cancel-pairing', 'relay-forget'])
      expect(opening(markup, testId)).toContain('disabled=""');
  });

  it('keeps Cancel available while a new pairing is awaiting its private offer', () => {
    const markup = render({ busy: true, offer: null, pairingPending: true });
    expect(opening(markup, 'relay-cancel-pairing')).not.toContain('disabled=""');
    expect(markup).not.toContain('relay-offer');
  });

  it('keeps enable disabled during normal work while retaining its trusted gate', () => {
    const markup = render({ busy: true, status: { ...CONNECTED, on: false, state: 'off' } });
    expect(opening(markup, 'relay-onoff')).toContain('disabled=""');
    expect(
      opening(render({ status: { ...CONNECTED, on: false, state: 'off', canEnable: false } }), 'relay-onoff'),
    ).toContain('disabled=""');
  });

  it('renders errors as escaped private text rather than executable markup', () => {
    const markup = render({ error: '<img src=x onerror="placeholder">' });
    expect(opening(markup, 'relay-error')).toContain(`${REPORT_PRIVATE_ATTR}=""`);
    expect(markup).toContain('&lt;img');
    expect(markup).not.toContain('<img src=x');
    expect(markup).not.toContain('dangerouslySetInnerHTML');
  });

  it('shows plain explanations for unavailable trusted client, secure storage and phone network', () => {
    for (const [reason, text] of [
      ['trusted-client-unavailable', 'trusted phone client'],
      ['secure-storage-unavailable', 'Secure storage'],
      ['network-off', 'Turn on the phone network'],
    ] as const) {
      const markup = render({ status: { ...CONNECTED, canEnable: false, on: false, state: 'off', reason } });
      expect(markup).toContain(text);
      expect(markup).not.toContain(reason);
    }
  });

  it('never starts or changes relay state merely by rendering a card', () => {
    const input = props({ offer: OFFER });
    renderToStaticMarkup(createElement(RelayCard, input));
    for (const callback of [
      input.onConfigure,
      input.onSetOn,
      input.onStartPairing,
      input.onCancelPairing,
      input.onForget,
    ])
      expect(callback).not.toHaveBeenCalled();
  });
});
