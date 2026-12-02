import type { RelayPublisherRelease } from './publisher-policy';

/** Release-owned trust facts; QR codes, settings and remote manifests cannot populate these pins. */
export const RELAY_PUBLISHER_RELEASE: Readonly<RelayPublisherRelease> | null = null;
