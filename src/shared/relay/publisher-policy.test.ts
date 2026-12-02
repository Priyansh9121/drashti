import { describe, expect, it } from 'vitest';
import { RELAY_ENABLED, RELAY_PUBLISHER_RELEASE } from './publisher-config';
import { base64url } from './protocol';
import { PUBLISHER_REFUSAL, RELAY_PUBLIC_PAGES, RelayPublisherPolicy } from './publisher-policy';
import type { RelayPairQr, RelayPublisherRelease } from './publisher-policy';

const NOW = 1_000_000;
const release = (): RelayPublisherRelease => ({
  protocol: 1,
  release: 'alpha.25-1',
  publisherOrigin: 'https://publisher.example',
  publisherAuthority: 'release-publisher',
  relays: [{ origin: 'https://relay.example', authority: 'separate-relay-operator' }],
  bootstrap: 'bootstrap.js',
  entry: 'assets/client-1234abcd.js',
  assets: [
    ...RELAY_PUBLIC_PAGES,
    'bootstrap.js',
    'assets/client-1234abcd.js',
    'assets/client-1234abcd.css',
  ].map((path, index) => ({ path, sha256: index.toString(16).padStart(64, 'a') })),
});
const offer = (): RelayPairQr => ({
  endpoint: 'wss://relay.example/relay/v1',
  room: base64url(new Uint8Array(16).fill(1)),
  pairingId: base64url(new Uint8Array(16).fill(2)),
  secret: base64url(new Uint8Array(32).fill(3)),
  hostKey: base64url(Uint8Array.from([4, ...new Uint8Array(64).fill(4)])),
  expiresAt: NOW + 120_000,
});
const location = { origin: 'https://publisher.example', pathname: '/v/alpha.25-1/relay-pair.html' };
const refused = (work: () => unknown) => expect(work).toThrow(PUBLISHER_REFUSAL);

describe('release-owned independent publisher policy', () => {
  it('ships unconfigured and cannot enable without actual release pins', () => {
    expect(RELAY_ENABLED).toBe(false);
    expect(RELAY_PUBLISHER_RELEASE).toBeNull();
    refused(() => new RelayPublisherPolicy(RELAY_PUBLISHER_RELEASE));
  });
  it('builds only the pinned versioned publisher URL with pairing material solely in the fragment', () => {
    const policy = new RelayPublisherPolicy(release());
    const qr = offer();
    const url = new URL(policy.pairUrl(qr));
    expect(url.origin).toBe(location.origin);
    expect(url.pathname).toBe(location.pathname);
    expect(url.search).toBe('');
    expect(url.hash).toContain(qr.secret);
    expect(url.hash).toContain(qr.room);
    expect(policy.consumePairing(url.hash, location, NOW)).toEqual({
      ...qr,
      protocol: 1,
      release: 'alpha.25-1',
      origin: location.origin,
    });
    expect(policy.entryUrl()).toBe('https://publisher.example/v/alpha.25-1/assets/client-1234abcd.js');
  });
  it('captures release pins, digest records and relay authority facts before caller mutation', () => {
    const pins = release();
    const policy = new RelayPublisherPolicy(pins);
    const expected = pins.assets.map((asset) => ({ ...asset }));
    pins.publisherOrigin = 'https://attacker.example';
    pins.release = 'older';
    const relay = pins.relays[0];
    if (relay) relay.authority = 'release-publisher';
    const asset = pins.assets[0];
    if (asset) asset.sha256 = '0'.repeat(64);
    expect(new URL(policy.pairUrl(offer())).origin).toBe(location.origin);
    expect(policy.verifyAssets(expected)).toBe(true);
  });
  it('validates the complete exact public asset set independently of record order', () => {
    const pins = release();
    const policy = new RelayPublisherPolicy(pins);
    expect(policy.verifyAssets([...pins.assets].reverse())).toBe(true);
    expect(policy.verifyAssets(pins.assets.slice(1))).toBe(false);
    expect(policy.verifyAssets([...pins.assets, { path: 'main/index.js', sha256: 'a'.repeat(64) }])).toBe(
      false,
    );
    expect(
      policy.verifyAssets(
        pins.assets.map((asset, index) => (index ? asset : { ...asset, sha256: '0'.repeat(64) })),
      ),
    ).toBe(false);
    const first = pins.assets[0];
    if (!first) throw new Error('Missing fixture asset');
    expect(policy.verifyAssets([...pins.assets, first])).toBe(false);
  });
  it('accepts only exact pinned TLS relay origins, independently bound to publisher ownership', () => {
    const policy = new RelayPublisherPolicy(release());
    for (const endpoint of [
      'wss://other-relay.example/relay/v1',
      'ws://relay.example/relay/v1',
      'wss://publisher.example/relay/v1',
      'wss://relay.example/relay/v1?ticket=secret',
      'wss://relay.example/relay/v1#secret',
    ])
      refused(() => policy.pairUrl({ ...offer(), endpoint }));
  });
  it('has no eval, wildcard, HTTP, embedding, media or third-party execution grant', () => {
    const csp = new RelayPublisherPolicy(release()).contentSecurityPolicy();
    for (const directive of [
      "default-src 'none'",
      "script-src 'self'",
      'connect-src wss://relay.example',
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
      "media-src 'none'",
    ])
      expect(csp).toContain(directive);
    for (const forbidden of ['unsafe-inline', 'unsafe-eval', 'https:', '*'])
      expect(csp).not.toContain(forbidden);
    expect(csp).not.toMatch(/(?:^|\s)wss:(?:\s|;|$)/u);
  });
  it.each([
    'publisher-origin',
    'authority',
    'version',
    'bootstrap',
    'entry',
    'assets',
    'duplicates',
    'unknown',
  ] as const)('rejects incomplete release fact %s', (change) => {
    const pins = release();
    if (change === 'publisher-origin') pins.publisherOrigin = 'http://publisher.example';
    if (change === 'authority')
      pins.relays = [{ origin: 'https://different-host.example', authority: pins.publisherAuthority }];
    if (change === 'version') (pins as { protocol: number }).protocol = 2;
    if (change === 'bootstrap') pins.bootstrap = '../bootstrap.js';
    if (change === 'entry') pins.entry = 'https://relay.example/client.js';
    if (change === 'assets') pins.assets = pins.assets.filter((asset) => asset.path !== 'bootstrap.js');
    if (change === 'duplicates') {
      const first = pins.assets[0];
      if (first) pins.assets = [...pins.assets, first];
    }
    if (change === 'unknown') Object.assign(pins, { suppliedByQr: true });
    refused(() => new RelayPublisherPolicy(pins));
  });
  it.each([
    'origin',
    'release',
    'protocol',
    'duplicate',
    'unknown',
    'expiry',
    'future',
    'key',
    'secret',
    'oversize',
  ] as const)('rejects mismatched pairing %s without reflecting private material', (change) => {
    const policy = new RelayPublisherPolicy(release());
    const qr = offer();
    const url = new URL(policy.pairUrl(qr));
    const params = new URLSearchParams(url.hash.slice(1));
    const at = { ...location };
    if (change === 'origin') at.origin = 'https://relay.example';
    if (change === 'release') params.set('release', 'older');
    if (change === 'protocol') params.set('protocol', '2');
    if (change === 'duplicate') params.append('secret', qr.secret);
    if (change === 'unknown') params.set('publisherOrigin', 'https://attacker.example');
    if (change === 'expiry') params.set('expiresAt', String(NOW));
    if (change === 'future') params.set('expiresAt', String(NOW + 120_001));
    if (change === 'key') params.set('hostKey', base64url(new Uint8Array(65)));
    if (change === 'secret') params.set('secret', 'private-placeholder');
    const fragment = change === 'oversize' ? '#' + 'private'.repeat(1000) : '#' + params.toString();
    refused(() => policy.consumePairing(fragment, at, NOW));
  });
});
