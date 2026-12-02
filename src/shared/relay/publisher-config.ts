import type { RelayPublisherRelease } from './publisher-policy';

/** Compile-time default; application bootstrap supplies no relay runtime. */
export const RELAY_ENABLED = false;

/** Release-owned trust facts; QR codes, settings and remote manifests cannot populate these pins. */
export const RELAY_PUBLISHER_RELEASE: Readonly<RelayPublisherRelease> | null = null;
