# Inactive successor encrypted phone relay core

This is an isolated, inactive development slice. No production module imports it. It does not enable phones from
another network, configure a public endpoint, serve phone pages, deploy a service, persist credentials, or certify a
release. The existing LAN server and phone/operator authority remain unchanged.

## Implemented boundary

- `shared/relay/protocol.ts`: canonical endpoint/context/encoding, bounded padded payloads and 96-bit nonce layout.
- `shared/relay/crypto.ts`: existing native WebCrypto P-256 ECDH, HKDF-SHA256, HMAC-SHA256 and nonextractable keys.
- `shared/relay/session.ts`: mutually authenticated ephemeral handshake; independent directional AES-256-GCM keys;
  encrypted confirmation before data; exact ordered 64-bit counters; bounded serialized crypto; permanent closure
  after tamper, replay, a gap, invalid context, overload or explicit stop.
- `pairing.ts`: operator-issued kind/name, existing name cleaning and 120-second lifetime; synchronous one-use
  reservation, ten-attempt ceiling and cancellation/expiry checks after async crypto. Returned device authority has
  not yet been written to the existing device repository or admitted to an application request pipeline.
- `room.ts`: preprovisioned immutable host-ticket hash, host-only atomic admission list, expiry/revocation, bounded
  peers, per-phone token bucket, size and backpressure checks. Only routing IDs and opaque sealed bytes are forwarded.
- `reference-server.ts`: a real WebSocket adapter built from already installed `ws` and Node HTTP. An explicit
  `ReferenceRelayServer.start()` binds an ephemeral port on **127.0.0.1 only**. `stop()` closes owned sockets/listener.
  It serves no phone assets and is not a public relay deployment.

## Cryptographic contract

Pairing uses a fresh 256-bit secret and 128-bit room/pairing IDs. A future QR adapter must carry the secret and pinned
host public key in its fragment only, clear that fragment immediately and never offer a six-digit relay code. The
pairing proof authenticates the protocol version, exact origin, room, pairing ID and both static public keys.

The memory-only pair key combines static ECDH, the QR secret and that transcript. Each new connection creates fresh
P-256 ephemeral keys and 128-bit nonces. HMAC authenticates role, origin, room/device and static/ephemeral identities.
The session transcript contains both complete hellos in host/phone order. HKDF mixes ephemeral ECDH and a pair-key
HMAC over that transcript; separate role labels produce separate send keys. Each AES-GCM frame authenticates version,
room, device, session digest, direction and counter. Its IV is a four-byte direction-specific prefix plus an eight-byte
big-endian counter. Application kind/length are encrypted and padded to 512-byte blocks. Application payloads are
limited to 32 KiB; picture transfer/chunk assembly is not implemented here.

This is a new application protocol using native primitives, not an audited standard secure-channel implementation.
Its independent source review and deterministic contracts are necessary; integrated native/security proof is still
required. HKDF has an RFC5869 appendix A.1 known-answer contract; pairing HMAC also checks Node's separate HMAC API.
[HKDF specification](https://www.rfc-editor.org/rfc/rfc5869.html#appendix-A.1) and
[WebCrypto API](https://www.w3.org/TR/WebCryptoAPI/) describe the primitives.

No group key is shared between phones: a group AEAD key alone would allow a member phone to forge a host broadcast.
Efficient authenticated group broadcast requires a separate design/proof. Nothing in this core retries application
commands. A future transport must settle pending mutations as unknown/cancelled after a disconnect, resync state and
retain the existing engine revision/run checks and bounded request-ID deduplication.

## Reference server use

Construct `ReferenceRelayServer({ roomId, hostTicketHash, browserOrigin })` with synthetic or securely provisioned
values. The host credential is a canonical 32-byte base64url value; the constructor receives only
`hashRelayTicket(credential)`. The room cannot be claimed by the first public client. `browserOrigin` is exact HTTPS
(or explicit loopback HTTP for reference work). Start returns the loopback URL and listener origin.

Connect with WebSocket subprotocols `drashti-relay-v1`, `role.host`, `ticket.<credential>`. The selected protocol is
only `drashti-relay-v1`. A host-local adapter may register at most 100 hashed device tickets using
`room.setTickets(server.hostSocket(), tickets)` after authenticating the host. Phones offer `role.phone` and
`device.<canonical-16-byte-id>` in addition to the protocol and their ticket. Tickets are never URL parameters.

Binary reference envelopes contain a 16-byte routing device ID followed by nonempty opaque bytes. Use the encrypted
session/handshake encoding above those bytes; the server neither decrypts nor dispatches application operations.
Tests exercise actual loopback upgrades and forwarding, including origin/path/auth refusal. Real loopback forwarding
is local transport proof; it is not live external connectivity or mobile browser proof.

Production endpoint validation accepts canonical HTTPS/WSS `/relay/v1` only, with no userinfo, query, fragment,
normalizing paths or insecure public transport. Reference `ws://127.0.0.1:<port>` needs the explicit reference option.
A future dialing adapter must additionally pin its configured endpoint/origin, preserve default TLS certificate
verification, refuse redirects, apply address/DNS/connection limits, and never trust forwarded headers. This slice
performs no public dial and has no production TLS server. A self-hosted TLS endpoint and versioned assets remain
unconfigured; no account, download, new package, public listener or deployment was used.

## Protected integration work still required

The root lead owns narrow releases for these existing files after the Wi-Fi source is ready:

1. Retain `NetworkServer.gate` verbatim. Build a transport-neutral **authenticated device** pipeline preserving both
   `server.api` rate/body/device/feed/media checks and `NetworkService.checked` access, current device, kind,
   `phone-rule`, Simple Mode, command schemas and deck constraints. Do not fabricate a loopback request or call
   `runShowAction` (which has different controller authority). Preserve all existing LAN tests and limits.
2. Bind operator-only IPC/preload and network-worker lifecycle; access-stop/network-off/revoke must close sessions,
   remove admission and cancel pending work. Recheck current authority at request execution and async completion.
3. Add secure local identity/admission persistence and endpoint settings excluded from library/backup/export/logs and
   reports. The current identities, offers, pair keys and sessions are memory-only; restart requires fresh pairing.
   No credential persistence or automatic reconnect is claimed by this slice.
4. Adapt the four phone transport boundaries (`device`, `feed`, `previews`, `remote/flow-store`), exact versioned
   assets/CSP and fragment-clearing pairing page. Browser code served by a compromised origin can use the keys; a
   host asset-hash poll cannot detect a targeted malicious page sent only to one phone. Do not promise protection
   from a compromised phone-page origin.
5. Wire the opt-in Phones/pairing UI only, preserve Simple display/read-only/operator mutation rules and Wi-Fi
   screenshot/report masking. Never show relay secrets in a public screen/poster or alter Wi-Fi device tokens.
6. Preserve chat day/50-person/ten-minute invitation semantics; stream-first upload token bucket (recommended
   1 Mbit/s live/recording, 4 Mbit/s idle), 960px picture transfer, bounded queues/chunks and zero application upload
   with no phone. These are required retained scope, not completed features.
7. Finish Windows/Mac native, Chromium/WebKit phone and privacy/security proof against exact integrated source;
   mobile-data/real TLS deployment and owner final publication approval remain separate facts.

Recommended documentation after actual integration: explain the opt-in outbound connection, exact allowed phone
permissions, encrypted content versus visible routing/IP/timing metadata, local credential/Forget behavior,
independent LAN fallback and page-origin trust. Shared README/manual/admin/API/CHANGELOG edits remain root-owned.

## Successor reconciliation

Announcements, poster links, Show a window and Show a stream link are outside this slice. Pairing, operator guards,
authority and the unmounted selector explicitly allow Remote/Stage only, independent of the legacy LAN kind list.
The removed announcement-service quota fixture is replaced by the retained real-crypto reconnect identity contract:
address is stable for the paired device while connection identity changes and the old capability is revoked.

The controller and card are dependency-injected and unmounted. No application bootstrap imports them. Publisher
policy contracts execute locally, but shipping release pins remain null; no publisher bootstrap or assets are built.
Adapters, secure store, host identity, backup exclusion and activation remain unimplemented behind this boundary.
A policy unit pass does not establish independent publisher ownership, trusted endpoints, or a deployable service.
