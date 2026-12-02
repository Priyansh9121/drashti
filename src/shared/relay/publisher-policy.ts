import { z } from 'zod';
import { PAIRING_CODE_TTL_MS } from '../network';
import { canonicalEndpoint, unbase64url } from './protocol';

export interface RelayPublisherAsset {
  path: string;
  sha256: string;
}
export interface RelayPublisherRelease {
  protocol: 1;
  release: string;
  publisherOrigin: string;
  /** Independently reviewed release facts; different hostnames alone confer no trust. */
  publisherAuthority: string;
  relays: readonly { origin: string; authority: string }[];
  bootstrap: string;
  entry: string;
  assets: readonly RelayPublisherAsset[];
}
export interface RelayPairQr {
  endpoint: string;
  room: string;
  pairingId: string;
  secret: string;
  hostKey: string;
  expiresAt: number;
}
export interface RelayBootstrapPair extends RelayPairQr {
  protocol: 1;
  release: string;
  origin: string;
}
export const RELAY_PUBLIC_PAGES = [
  'relay-pair.html',
  'relay-remote.html',
  'relay-stage.html',
  'relay-chat.html',
] as const;
export const PUBLISHER_REFUSAL = 'The trusted phone client is unavailable.';

const assetSchema = z
  .object({ path: z.string().min(1).max(200), sha256: z.string().regex(/^[a-f0-9]{64}$/u) })
  .strict();
const releaseSchema = z
  .object({
    protocol: z.literal(1),
    release: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u),
    publisherOrigin: z.string().max(300),
    publisherAuthority: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u),
    relays: z
      .array(
        z
          .object({ origin: z.string().max(300), authority: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u) })
          .strict(),
      )
      .min(1)
      .max(16),
    bootstrap: z.literal('bootstrap.js'),
    entry: z.string().max(200),
    assets: z.array(assetSchema).min(6).max(128),
  })
  .strict();
const offerSchema = z
  .object({
    endpoint: z.string().max(350),
    room: z.string().max(22),
    pairingId: z.string().max(22),
    secret: z.string().max(43),
    hostKey: z.string().max(87),
    expiresAt: z.number().int().positive(),
  })
  .strict();
const exactOrigin = (raw: string): boolean =>
  raw.startsWith('https://') && canonicalEndpoint(raw + '/relay/v1').origin === raw;
const assetPath = (path: string): boolean =>
  /^(?:assets\/)?[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.(?:html|js|css|woff2?|svg|png|ico)$/u.test(path) &&
  !path.includes('..') &&
  (!path.endsWith('.html') || RELAY_PUBLIC_PAGES.some((page) => page === path));
const fail = (): never => {
  throw new Error(PUBLISHER_REFUSAL);
};

/** Captures only release-owned trust pins. No configuration from QR, relay or a downloaded manifest enters it. */
export class RelayPublisherPolicy {
  readonly #release: RelayPublisherRelease;
  readonly #base: string;
  constructor(release: Readonly<RelayPublisherRelease> | null) {
    try {
      const owned = releaseSchema.parse(release);
      if (
        !exactOrigin(owned.publisherOrigin) ||
        owned.release.includes('..') ||
        !owned.entry.startsWith('assets/') ||
        !owned.entry.endsWith('.js')
      )
        fail();
      const origins = new Set<string>();
      for (const relay of owned.relays) {
        if (
          !exactOrigin(relay.origin) ||
          relay.origin === owned.publisherOrigin ||
          relay.authority === owned.publisherAuthority ||
          origins.has(relay.origin)
        )
          fail();
        origins.add(relay.origin);
      }
      const assets = new Set<string>();
      for (const asset of owned.assets) {
        if (!assetPath(asset.path) || assets.has(asset.path)) fail();
        assets.add(asset.path);
      }
      if (![...RELAY_PUBLIC_PAGES, owned.bootstrap, owned.entry].every((path) => assets.has(path))) fail();
      this.#release = owned;
      this.#base = owned.publisherOrigin + '/v/' + owned.release + '/';
    } catch {
      throw new Error(PUBLISHER_REFUSAL);
    }
  }
  #offer(raw: RelayPairQr): RelayPairQr {
    const value = offerSchema.parse(raw);
    const endpoint = canonicalEndpoint(value.endpoint);
    if (
      endpoint.url !== value.endpoint ||
      !value.endpoint.startsWith('wss://') ||
      !this.#release.relays.some((relay) => relay.origin === endpoint.origin)
    )
      fail();
    unbase64url(value.room, 16);
    unbase64url(value.pairingId, 16);
    unbase64url(value.secret, 32);
    if (unbase64url(value.hostKey, 65)[0] !== 4) fail();
    return value;
  }
  pairUrl(offer: RelayPairQr): string {
    try {
      const value = this.#offer(offer);
      const params = new URLSearchParams({
        protocol: '1',
        release: this.#release.release,
        endpoint: value.endpoint,
        room: value.room,
        pairingId: value.pairingId,
        secret: value.secret,
        hostKey: value.hostKey,
        expiresAt: String(value.expiresAt),
      });
      return this.#base + 'relay-pair.html#' + params.toString();
    } catch {
      return fail();
    }
  }
  consumePairing(
    fragment: string,
    location: { origin: string; pathname: string },
    now: number,
  ): RelayBootstrapPair {
    try {
      if (
        location.origin !== this.#release.publisherOrigin ||
        location.pathname !== '/v/' + this.#release.release + '/relay-pair.html' ||
        !Number.isSafeInteger(now) ||
        !fragment.startsWith('#') ||
        fragment.length > 4096
      )
        fail();
      const params = new URLSearchParams(fragment.slice(1));
      const keys = ['protocol', 'release', 'endpoint', 'room', 'pairingId', 'secret', 'hostKey', 'expiresAt'];
      if (
        params.size !== keys.length ||
        keys.some((key) => params.getAll(key).length !== 1) ||
        params.get('protocol') !== '1' ||
        params.get('release') !== this.#release.release
      )
        fail();
      const expires = params.get('expiresAt');
      if (!expires || !/^[1-9][0-9]{0,15}$/u.test(expires)) fail();
      const value = this.#offer({
        endpoint: params.get('endpoint') ?? '',
        room: params.get('room') ?? '',
        pairingId: params.get('pairingId') ?? '',
        secret: params.get('secret') ?? '',
        hostKey: params.get('hostKey') ?? '',
        expiresAt: Number(expires),
      });
      if (value.expiresAt <= now || value.expiresAt > now + PAIRING_CODE_TTL_MS) fail();
      return { ...value, protocol: 1, release: this.#release.release, origin: this.#release.publisherOrigin };
    } catch {
      return fail();
    }
  }
  verifyAssets(assets: readonly RelayPublisherAsset[]): boolean {
    try {
      const owned = z.array(assetSchema).max(128).parse(assets);
      if (
        owned.length !== this.#release.assets.length ||
        new Set(owned.map((asset) => asset.path)).size !== owned.length
      )
        return false;
      return this.#release.assets.every((expected) =>
        owned.some((asset) => asset.path === expected.path && asset.sha256 === expected.sha256),
      );
    } catch {
      return false;
    }
  }
  entryUrl(): string {
    return this.#base + this.#release.entry;
  }
  contentSecurityPolicy(): string {
    return (
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src " +
      this.#release.relays.map((relay) => relay.origin.replace(/^https:/u, 'wss:')).join(' ') +
      "; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'; manifest-src 'none'"
    );
  }
}
