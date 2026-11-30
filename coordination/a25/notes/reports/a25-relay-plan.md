# alpha.25 plan: phones from any network (an end-to-end encrypted relay) and a "Join the Wi-Fi" QR

PLAN ONLY. The owner said "Yes, plan it" (26 Nov 2026 19:5x) to the lead's recommendation; he has NOT decided to build
it. Nothing here is built, and nothing is built before alpha.24 is published. Written Thu 26 Nov 2026 ~23:00 AEDT by a
Claude planner for lead 2, from the code at phase1 `fbcbebb69` (read only) and Cloudflare's public docs (read the same
day, no account). Paths below are under `app/` unless they start with `N/`.

**In five lines**

- Today a phone joins only on the hall's own Wi-Fi: the phone server refuses every address that is not private or
  link-local, by design.
- The plan: Drashti's Mac **dials out** to a small relay on Cloudflare's free plan (one Worker, one Durable Object
  "room" per hall). Phones on any network reach the room. The relay forwards sealed frames: everything is encrypted on
  the Mac and on the phone with keys from the pairing QR, so the relay sees only sizes, times and addresses.
- One hall's sabha uses about 3% of the free daily requests and 10% of the free daily duration. The real limit is the
  **hall's upload**, which the YouTube stream also needs. So a PowerPoint or PDF page is sent **once** to all phones,
  never once per phone, and the relay's upload is capped while on air.
- The hall's Wi-Fi path does not change and keeps working when the relay is down. The Mac opens no port.
- Quick win with no relay: a **"Join the Wi-Fi" QR** (`WIFI:` text) beside the pairing QR. Size S.

---

## 1. How phones join today

### 1.1 The path

| Part | Today (code) |
|---|---|
| Server | HTTP and WebSocket on one port (8740 by default), in a utility process of its own (`src/main/network/server.ts`, `network-worker.ts`). The Mac serves the phone pages itself over plain `http://<address>:8740` (`web-files.ts`: `/pair`, `/remote`, `/stage`, `/announce`, `/chat`). |
| Who may connect | `gate()` in `server.ts`: the address must be this computer or private/link-local (`addresses.ts` `isLocalAddress`: 10/8, 172.16/12, 192.168/16, 169.254/16, fc00::/7, fe80::/10); the Host header must name one of this computer's addresses or its `.local` name (stops DNS rebinding); a browser's Origin must be Drashti's own. A phone on mobile data or another Wi-Fi gets nowhere. |
| Pairing | The operator shows a QR and a six-digit code: `http://<first address>:8740/pair#c=<code>` (`network-service.ts:599`; the code sits in the `#fragment`, which browsers never send). A code works once, for 2 minutes (`PAIRING_CODE_TTL_MS`). Each address gets 5 wrong codes a minute, everyone together 30 (`limits.ts` `WrongCodeLimiter`). |
| Device token | 256 random bits (`tokens.ts`), kept in the phone's `localStorage` for that address (`web/device.ts`). Drashti keeps only its SHA-256 in the library. Every API call sends `Authorization: Bearer <token>`. The feed (`/api/v1/feed`) takes `hello` with the token as its first message, within 5 s. |
| Chat QR | Many phones for 10 minutes (`CHAT_INVITE_TTL_MS`), each paired by itself, in the chat for the day only (`shared/chat.ts`). At most 2 joins per address, 1 a second overall. |
| Poster link | One public link for announcements (anyone holding it can send one for the operator to approve). |
| Limits | Per device 20 requests/s (burst 40); per address 50/s (burst 200); feed messages 10/s (burst 30); request bodies 16 KB; feed messages 4 KB; 100 feeds, 10 per address; a phone more than 1 MB behind is cut off as too slow (`server.ts`). |
| What a phone may do | The phone rule (`shared/phone-rule.ts`, alpha.23): Simple Mode = Show (live picture, lines, notes, what comes next, the Sabha flow) and Chat, nothing to press. Pro Mode adds Playlist (the open playlist's PowerPoints and PDFs), putting one up, Back, Next and Clear slide. Never videos, pictures, sounds, music, files, timers, messages, screens or the library's setup. |

Good news for the work size: the phone pages talk to Drashti in only four places: `web/device.ts` `api()` (fetch),
`web/feed.ts` (the WebSocket, `ws://${location.host}`), `web/previews.ts` and `web/remote/flow-store.ts` (picture
fetches). No `<img src="/api/...">` anywhere. A relay transport can slot in behind those four.

### 1.2 What a relay must carry, and how much

Sizes are estimates from the code, to be measured in step R9 (section 6) before the owner trials it.

| Traffic | Direction | Size each | How often in a sabha |
|---|---|---|---|
| Engine snapshot (whole state) | Mac to one phone | ~5-50 KB | at each connect and resync |
| Engine patch | Mac to every phone on the show | ~0.2-5 KB | about one per slide change, plus timers; ~0.1-1 a second |
| Clock sync | phone to Mac and back | ~100 B | 5 at connect, then every 30 s per phone (`CLOCK_EVERY_MS`) |
| "changed" hints | Mac to remotes | ~60 B | rare (a playlist or the flow changed) |
| Chat | both ways | up to ~2 KB (500 characters) | at most 300 messages a day; one person 0.5 a second |
| Commands (Next, Back, put up, Clear slide) | phone to Mac | < 1 KB | human speed |
| Live picture of a PowerPoint/PDF page | Mac to phones | ~60-150 KB (JPEG at 960 px) | each deck page change |
| Playlist thumbnails | Mac to one phone | ~10-40 KB each | when the Playlist tab opens |
| Sabha flow page (PNG) | Mac to one phone | ~50-200 KB | when opened, or when Now moves |
| JSON reads (me, status, hall, playlists, items, flow) | both | ~1-20 KB | at open and after a "changed" |

Nothing heavier exists since the phone rule (alpha.23): no video or sound originals, no uploads, no shared playlists.

### 1.3 What must never leave the hall

Over the relay or any other way:

- videos and sounds, and the original of any file (already "never" for a phone);
- files from phones, and the library beyond the open playlist's PowerPoints and PDFs;
- the stream key, YouTube's sign-in, the Access List, any Gmail, logs, diagnostics and Report a Problem;
- the Wi-Fi devices' tokens (a relay phone has keys of its own; Companion and Stream Deck scripts stay on the Wi-Fi);
- the hall's Wi-Fi password (shown only as a QR inside the hall, section 4);
- the Mac's relay keys, and the node link (port 8741 stays local);
- the poster link: it is anyone's link, so it never works from outside.

The chat would leave the hall, **encrypted**. That changes a promise written in `shared/chat.ts` ("on the local Wi-Fi
only"), so it is the owner's call (question Q4).

---

## 2. The relay design

### 2.1 The shape

```
 phone (any network)                  Cloudflare (free plan)                    the hall
 https page from the relay  --wss-->  Worker --> Room (one Durable Object  <--wss--  Drashti's network
 (keys in IndexedDB)                             per hall: forwards sealed          utility process
                                                 frames, reads none)                (dials out)
                                                                                    |
 phone on the hall's Wi-Fi  ---------------- http, as today --------------------->  same server
```

- **The Mac dials out.** No port opens on the Mac and nothing maps a port. The HTTP port's "local network only" rule
  stays as it is, word for word.
- **One pipeline.** A relay request goes through the same checks as a Wi-Fi request (device, kind, the phone rule,
  Simple Mode, rate limits, body sizes) in a transport-neutral handler. It never arrives as "this computer", so it is
  never trusted as loopback.
- **The relay is a dumb pipe.** It checks admission tickets and limits, fans frames out by tag, and stores nothing
  that a message holds. It never stores and forwards: with the Mac offline, phones are told so.
- **The pages come from the relay.** They are the same phone pages, built for relay mode, kept as the Worker's static
  assets with one folder per Drashti version (`/v/<version>/`), so a phone loads exactly its Mac's version. Static
  asset requests are free and unlimited (source S5).
- **No new crypto library.** WebCrypto (`crypto.subtle`) needs a secure context. The relay's `https` pages have one,
  so do `http://127.0.0.1` pages in tests (the hall's `http://192.168...` pages do not, which is one more reason the
  relay pages are served from the relay). WebCrypto gives ECDH P-256, HKDF-SHA-256 and AES-256-GCM. Node has the same
  API (`globalThis.crypto.subtle`), so ONE module in `src/shared/relay/` runs on the phone, on the Mac and in vitest.

### 2.2 Keys: end to end

| Key | Made by | Kept | Never |
|---|---|---|---|
| Mac's relay identity (ECDH P-256 key pair) | the Mac, once | data folder `relay.json`, readable by this user only (like `access.json`), tied to this computer's hardware-id hash: a copied data folder makes a new room | the library, a backup, a log, Report a Problem, the relay |
| Room id (128 random bits) | the Mac | data folder | secret-grade: it is an address, not a key |
| Host secret (256 bits) | the Mac | data folder; the room keeps only its SHA-256 | anywhere else |
| Pairing secret `s` (128 bits) and pairing id | the Mac, per QR | memory, 2 minutes, one use | the relay (it is in the QR's `#fragment`) |
| Phone's key pair (ECDH P-256) | the phone | IndexedDB of the relay origin, private key **non-extractable** (script can use it, never read it) | the Mac, the relay |
| Pair key `K` | both, from ECDH(Mac, phone) via HKDF | never stored: the Mac derives it again from its private key and the phone's public key (the library holds the public key only, as it holds a token's hash today) | the relay |
| Session keys (one per direction) | both, per connection | memory | stored anywhere |
| Group keys (show group, chat group) | the Mac, per epoch | memory; sent to each phone inside its own session | the relay |
| Admission ticket (256 bits) | the Mac, per relay device | phone: IndexedDB; room: its SHA-256 | gives no content: it only lets a socket into the room |

**Pairing from any network** (the operator's "Pair from any network", 2 minutes, one use, as today):

1. The QR says `https://<relay>/v/<version>/j#r=<room>&p=<pairing id>&s=<secret>&m=<Mac's public key>` (about 200
   characters: an easy QR). The page removes the fragment from the address bar and history at once, as `/pair` does.
2. The phone makes its key pair and connects with a pairing ticket (`HMAC(s, "admit")`; the Mac registered its hash
   with the room for these 2 minutes only).
3. It sends its public key and `HMAC(s, version | room | pairing id | Mac key | phone key)`. The relay cannot forge
   this (it never sees `s`), and cannot swap in its own key: the phone took the Mac's key from the QR, not the relay.
4. The Mac checks the HMAC, that the pairing id is live and unused, and the wrong-try limits (as `WrongCodeLimiter`;
   10 wrong tries drop the QR). It makes the device (the kind the operator chose; its name, marked "Any network") and
   answers, inside the new session, with the device's name, kind and admission ticket.

A typed six-digit code is NOT offered from other networks: over a relay a short code can be worked out offline from
one recorded try in milliseconds. (Drashti's node pairing has the answer, CPace in `src/main/nodes/pake.ts`; porting it
to the phone page is possible later if the owner wants typing. Not in this plan.)

**Each connection** (a Noise-KK-like handshake from WebCrypto's three primitives):

- both sides send a fresh ephemeral public key and a 128-bit nonce;
- session keys = HKDF(ECDH(ephemerals), salt `K`, info = protocol version | room | device | both nonces), one key per
  direction; each side proves it has them (a confirm frame) before anything else is sent;
- so only the Mac and that phone can make the keys (both static keys are needed), a recorded session cannot be
  opened later even with `K` (forward secrecy, ephemerals thrown away), and nothing from an old session works in a new
  one.

**Frames.** AES-256-GCM; the 96-bit IV is a direction byte and a 64-bit counter. The associated data is the protocol
version, room, device, direction, counter and frame kind. A counter that is not exactly last + 1 closes the session:
a replayed, reordered or dropped frame ends it (the phone reconnects in well under a second).

**Group keys.** The feed's engine messages go to every phone on the show, and chat events to every phone in the chat.
The Mac seals each one ONCE with a group key: the show group (Remote, Stage) and the chat group (Remote, Announcements,
Chat), and the room fans it out by tag (outgoing messages are free, source S1). A group key changes (a new epoch) when
any device is removed, at each Mac start, and every 24 hours. A removed phone is cut off by the Mac's "kick" and cannot
read the next epoch.

**The live picture** of a PowerPoint or PDF page goes the same way: one 960 px JPEG per change to the show group
(question Q7), not one per phone.

**Padding.** Frames under 4 KB are padded to 512-byte steps, so a Next, a chat line and a patch look alike.

### 2.3 What the relay can see

| The relay (Cloudflare, or anyone with the owner's Cloudflare login) sees | It never sees |
|---|---|
| The room id, and that a Mac and N phones are connected | slides, pages, pictures, notes, the flow |
| Each phone's and the hall's IP address and browser (TLS to Cloudflare ends at Cloudflare's edge; our layer is inside it) | chat words, people's names, device names |
| When frames pass and their padded sizes, and which socket they go to (device ids are random relay ids) | which command a frame is (Next, Back, put up) |
| When a pairing window opens and closes | the playlist, the library, anything of the stream |
| The pages' code it serves (see threat T7) | any key: they are in the QR's fragment, IndexedDB or memory |

### 2.4 Rooms, admission and expiry

- **One room = one Durable Object**, named by the room id, created with the location hint `oc` (Oceania). The hint is
  best effort and only the first creation uses it (source S7).
- **The host.** The first host connection registers the SHA-256 of the host secret. Every later host connection shows
  the secret. A stranger who learns the room id cannot pose as the hall (and could read nothing if they did).
- **Phones need a ticket to open a socket at all.** The ticket rides in the `Sec-WebSocket-Protocol` header (not the
  URL, which logs may keep). The room checks its hash against the list the Mac registered, so a stranger with an old
  room id is refused at the upgrade.
- **Stored per room**: the host hash, the ticket hashes (rewritten once per host connection) and two times. Nothing a
  message holds.
- **Expiry**: a room its Mac has not used for 30 days is deleted. The Mac removes relay devices unused for 30 days
  (shown in the device list as removed, with why). Chat-only devices are for the day, as today. **New room address**
  (Phones panel) ends every relay pairing at once.

### 2.5 Abuse limits

| Where | Limit |
|---|---|
| Room: sockets | at most 110 (100 devices + the host + pairing) |
| Room: a phone's frame | at most 64 KiB; 20 a second on average, 60 at once; over that the socket is closed (1008) |
| Room: the host's frame | at most 1 MiB (pictures are cut into 256 KiB pieces) |
| Room: pairing sockets | only while a pairing ticket is registered; at most 3 at once and 10 per QR |
| Room: upgrades without a valid ticket | refused at once; per IP at most 30 a minute (best effort: counts kept in memory are lost on hibernation) |
| Mac: everything a Wi-Fi phone has | the same per-device rates, body sizes, the phone rule, Simple Mode, the 1 MB too-slow cut-off |
| Mac: relay upload | a token bucket: 1 Mbit/s while on air or recording, 4 Mbit/s otherwise (Q7); old pictures are dropped first, the feed never |
| Mac: what it sends with no relay phone connected | nothing but its socket's ping, so the room sleeps |

### 2.6 When the relay is down

The show never waits on the relay: it lives in the network utility process with bounded queues, and the engine hands
that process each message once, as today.

| What fails | What people see | What still works |
|---|---|---|
| Cloudflare unreachable, or the hall's internet down | Phones panel: "From any network: can't reach the relay. Phones on this Wi-Fi still work." The Mac retries (1 s doubling to 60 s). Relay phones: "Drashti's computer can't be reached from here. In the hall? Join its Wi-Fi." | the Wi-Fi path, the show, the stream (Access by Gmail's own 15 days are separate) |
| The free daily limit is used up | Phones panel: "From any network: Cloudflare's free daily limit is used up; it starts again at 11:00." (00:00 UTC is 11:00 AEDT in summer, 10:00 AEST in winter.) | the Wi-Fi path |
| A phone loses signal or locks | it reconnects on waking: a new session, then a snapshot | everything else |
| The Mac restarts | same room (kept in the data folder); phones reconnect by themselves | |
| The relay's pages differ from this build (section 5, T7) | "From any network" turns itself off and says why | the Wi-Fi path |
| Drashti stops (Access by Gmail) | each relay phone gets `bye: stopped` (the same "Drashti has stopped" page), then the host socket closes | nothing, as today |
| The Phones network is turned off | relay phones get `bye: network-off`; the relay is part of the network | |

A phone paired from any network always uses the relay, in the hall too: an `https` page cannot fetch the hall's
`http://192.168...` address (mixed content). Phones paired on the Wi-Fi keep the direct path.

### 2.7 Where it would live

| Part | Place (new unless marked) |
|---|---|
| Protocol, frames, crypto (shared by phone, Mac, tests) | `src/shared/relay/protocol.ts`, `frames.ts`, `crypto.ts` |
| The relay | `relay/room.ts` (plain logic, injected socket and storage, so vitest runs it), `relay/worker.ts` (thin Cloudflare glue), `relay/README.md` |
| Mac side | `src/main/network/relay/client.ts` (dial out, reconnect, ping), `sessions.ts`, `groups.ts`, `pairing.ts`, `upload-cap.ts`, `pages-check.ts` |
| Server (changed) | `server.ts`: one transport-neutral handler for HTTP and relay requests; a feed client gets a `send` function instead of a raw socket |
| Phone pages (changed) | `web/transport.ts` (Wi-Fi: fetch and WebSocket as today; relay: the session) used by `device.ts`, `feed.ts`, `previews.ts`, `flow-store.ts`; the relay pairing page; the relay build of the pages (CSP `connect-src` names the relay) |
| Operator window (changed) | the Phones panel: a "From any network" section, the second pairing QR, devices marked "Any network" |
| Stand-in relay for tests | `tests/e2e/relay-standin.ts` on 127.0.0.1, running `relay/room.ts` (as `tests/e2e/access.ts` stands in for the access list) |

---

## 3. Free-plan limits against a sabha

### 3.1 The numbers (read 26 Nov 2026)

| Limit (Workers Free plan) | Value | Source |
|---|---|---|
| Worker requests | 100,000 a day, reset 00:00 UTC; over it: error 1027 | S3 |
| A WebSocket through a Worker | the upgrade counts as one request; "WebSocket messages routed through a Worker do not count as requests" | S4 |
| Worker CPU | 10 ms per invocation (the Worker only hands the upgrade to the room) | S3, S4 |
| Static assets | "free and unlimited"; 20,000 files per version, 25 MiB per file; a path set to run the Worker first counts as a request | S3, S5 |
| Durable Objects on Free | yes, SQLite-backed only | S1, S4 |
| Durable Object requests | 100,000 a day; incoming WebSocket messages count 20 to 1; outgoing messages are not charged | S1 |
| Durable Object duration | 13,000 GB-s a day, billed at 128 MB per object, so about 28.9 hours of one awake object a day | S1 |
| Durable Object storage | 5 GB in all; rows written 100,000 a day; rows read 5 million a day | S1 |
| Over a free limit | "further operations of that type will fail with an error" until the reset | S1 |
| Hibernation | accepted sockets stay connected; no duration charged while hibernating; ping frames get a pong without waking; `setTimeout`/`setInterval`, alarms and requests keep it awake; memory is lost (attachments up to 16,384 bytes survive) | S6 |
| Auto-response (`setWebSocketAutoResponse`) | answers a fixed text "without waking ... and incurring billable duration charges" | S8 |
| Sockets per object | 32,768 with the Hibernation API | S8 |
| Message size | 32 MiB received by an object | S2 |
| Requests per object | soft limit 1,000 a second | S2 |
| CPU per object request | 30 s by default; each message resets it | S2 |

### 3.2 A big sabha, everything off the Wi-Fi (the worst case)

Three hours; **50 phones on the relay** (the chat's own cap is 50 people); 1,000 slide changes and 3,000 engine
messages; 300 chat messages; each phone reconnects 10 times (screens lock); 80 requests per phone; clock every 30 s.

| Counted | Messages | Free-plan use |
|---|---|---|
| Mac's group frames: engine 3,000, chat 300, live pictures 1,000 | 4,300 | |
| Phones' requests and the Mac's answers (50 x 80, plus picture pieces) | ~9,000 | |
| Clock sync, both ways (50 phones x 360 x 2) | 36,000 | |
| Handshakes and snapshots (50 x 11 connects) | ~2,750 | |
| Chat sent | 300 | |
| **Incoming messages to the room** | **~52,000 = ~2,600 billed requests** | |
| Room requests incl. 560 upgrades | **~3,200 of 100,000** | **3%** |
| Worker requests (upgrades only; pages are static) | ~560 of 100,000 | 0.6% |
| Duration: awake the whole 3 hours (10,800 s x 0.125 GB) | 1,350 GB-s of 13,000 | 10% (awake 24 h: 83%) |
| Rows written (pairings, ticket lists) | < 200 of 100,000 | ~0% |
| Sockets | 51 of 32,768 | |

**The hall's upload** (not a Cloudflare limit, but the one that bites):

| Design | Mac upload per sabha | Per page change | Verdict |
|---|---|---|---|
| Pictures once per change, to the group (this plan) | ~250 MB in 3 h, ~0.2 Mbit/s average | ~100 KB: 0.8 s at a 1 Mbit/s cap | fine beside a ~6 Mbit/s 1080p stream |
| Pictures once per phone | ~5 GB, ~3.7 Mbit/s average | ~5 MB: 40 s at 1 Mbit/s | would starve the stream: refused |

Each phone downloads about 110 MB in that sabha at 960 px (about 60 MB at 720 px): people's mobile data (Q7).

### 3.3 Could a limit be hit?

- **For one hall's sabha, no.** It uses about 3% of the requests and 10% of the duration.
- **YES, by a stranger.** About 1.2 requests a second all day uses up the 100,000 Worker requests. The address is in
  every QR. A `workers.dev` address on the free plan has no firewall rate-limit rule of the owner's to stop it (from
  memory, verify V3). What happens: the relay is down until 00:00 UTC; phones on the Wi-Fi are not touched. Accepted
  as a risk; the Phones panel says so in words.
- **YES, with many halls on one account**: every room shares the account's daily numbers. About 9 rooms awake for 3
  hours each fill the duration. One account per hall keeps each hall's numbers its own.
- **YES, if a bug keeps the room awake** (a timer in the room) and phones stay for a whole day: 24 h awake is 83% of
  the duration. The room's code uses no timers (a test checks), and a pending 30-day clean-up alarm must be checked not
  to keep it awake (V5).

### 3.4 Alternatives considered

| Route | Cost | Needs | For | Against |
|---|---|---|---|---|
| **Cloudflare relay (this plan)** | free plan | the owner's account; a deploy script | any network; end to end; nothing to install on the Mac or phones | Cloudflare serves the pages' code (T7); the daily quota can be burnt (T8); Cloudflare's terms are his to read |
| Wi-Fi QR only (section 4) | free | nothing | tiny; no internet | only phones in the hall; shares the Wi-Fi password; a Wi-Fi that keeps phones apart still blocks them |
| A phone's own hotspot (the Mac and the phones join a volunteer's hotspot) | the volunteer's mobile data | a phone with a hotspot | no relay at all | the Mac loses the hall's internet (or streams over mobile data); few devices; battery and range; still only phones in the hall |
| WebRTC with TURN | Cloudflare TURN: "$0.05/real-time GB" unless used with its SFU (S9): **paid, so out**; free STUN alone fails behind mobile carriers' shared addresses | a signalling relay anyway, and WebRTC in a hidden window on the Mac | a direct path when the network allows; DTLS | most complex; still needs a relay; paid TURN |
| A relay on the hall's Mac + Cloudflare Quick Tunnel | free, no account (S10) | `cloudflared`: a new program to download and bundle | the Mac terminates everything | "for testing and development", no uptime guarantee, 200 in-flight requests, a new address at every start (every phone pairs again each sabha); a fixed address needs a paid domain |
| Other free tunnels (ngrok, Tailscale Funnel) | free tiers with limits (from memory, verify) | accounts, downloads | | interstitial pages or data caps; more third parties |

---

## 4. The "Join the Wi-Fi" QR (no relay needed)

**What.** A second card in the pairing dialog and the Phones panel: **1. Join the hall's Wi-Fi** (this QR), then
**2. Pair** (the pairing QR as today). The phone's camera offers "Join network". Then the pairing QR works.

**The text** (ZXing's format, S11; Android and iOS 11+): `WIFI:T:WPA;S:<name>;P:<password>;;`

- `T`: `WPA` (WPA2/WPA3 personal), `WEP`, or `nopass` (then no `P`); `H:true` only for a hidden network.
- Escape `\` `;` `,` `"` `:` with a backslash. A name that could be read as hex goes in double quotes.
- Work or school Wi-Fi (802.1X/EAP) is not offered: the panel says "This kind of Wi-Fi can't be joined from a QR".

**Where it is kept.** The operator types the name and password once, in Pro Mode. Drashti cannot read them itself (the
keychain would ask for an admin password, and Drashti never asks the keychain at start). They are kept in a data-folder
file readable by this user only, never in the library, a backup, a log or Report a Problem. The QR is marked private
(`REPORT_PRIVATE_ATTR`, as the pairing QRs are: `qr-private.test.ts`), so Report a Problem's picture blanks it. It never
goes to a phone or the relay. Simple Mode can show it, not change it. Where it may show is Q6.

**A Wi-Fi that keeps phones apart.** Some guest Wi-Fi stops phones reaching the Mac even when they have joined. The card
says: "Joined, but the pairing page does not open? This Wi-Fi keeps phones apart: use Pair from any network."

**Tests.** Unit: every field, escaping (a name with `;`, `:` and `\`), hidden, `nopass`. E2E: the card at 1280 x 720
(fit, axe), the QR read back with `qr/decode.js` (already a dependency; `tests/e2e/qr-slide.spec.ts` does this), Report
a Problem's privacy. Plus `live-sections.spec.ts`, `operator-fit.spec.ts` and `a11y-keyboard.spec.ts` (it changes a
panel). **Size S** (1-1.5 agent-days). It can ship in alpha.25 even if the relay waits.

---

## 5. Security review

| # | Threat | Answer | Left over |
|---|---|---|---|
| T1 | A stranger on the internet joins (knows the relay's address, or an old room id) | no socket without a ticket the Mac registered; pairing needs the QR's 128-bit secret, one use, 2 minutes; wrong tries limited | none beyond T8 |
| T2 | A replayed or reordered control (by the relay or anyone on the path) | strict counters per session (any gap closes it); new keys each session; Next carries its revision and run as today (a stale Next does nothing); each request id is answered once | a delayed Next is refused, never doubled |
| T3 | A leaked pairing QR (a photo, a shared screenshot) | one use, 2 minutes; the new device shows by name, marked "Any network", removable at once (cut off, new group keys) | the 2-minute window |
| T4 | A leaked Chat QR (many phones, 10 minutes) | from any network only if the owner says so (Q5); at most 50 people; each join named on the operator's screen; "Stop joining" closes it; remove one with one click | strangers could chat for up to 10 minutes until removed |
| T5 | A lost or stolen paired phone | the operator removes it (cut off at once, new group keys); unused 30 days: removed by itself | until noticed |
| T6 | The relay reads or changes traffic | it cannot: AES-GCM sealed with keys it never sees; the phone takes the Mac's key from the QR, not from the relay | sizes, times, IPs (T11) |
| T7 | **The relay serves changed page code** (Cloudflare itself, or someone with the owner's Cloudflare login). In a browser this is the one hole end-to-end cannot close: the page that holds the keys comes from the relay. | the owner's login with two-factor sign-in; pages deployed only by the script from a release tag; the Worker's code is small and in the repo; the Mac fetches the relay's pages (free static requests) at turn-on and every 6 hours and compares every file's SHA-256 with its own copy: any difference turns "From any network" off and says why; the phone's private key is non-extractable; the phone rule limits a phone to PowerPoint/PDF moves and chat even with a key | a targeted change served to one phone only would not be seen by the Mac's check. Said plainly in the docs. |
| T8 | Denial of service: the free quota burnt; Cloudflare down | the Wi-Fi path is independent; the room refuses bad upgrades early; the panel says what happened and when it comes back | the relay is down for the rest of the UTC day |
| T9 | A paired phone floods | the room's per-socket limits close it; the Mac's per-device limits as today; chat limits as today | |
| T10 | Someone poses as the hall's Mac | the host secret (only its hash in the room); the phones would not accept them anyway (they need the Mac's private key) | none |
| T11 | Traffic analysis | padding to 512-byte steps; frames' sizes only; the plan's docs say Cloudflare sees IPs and times | when the hall's show is busy |
| T12 | The Wi-Fi QR leaks the hall's Wi-Fi password | shown only when asked, only where the owner allows (Q6), private in Report a Problem, never to a phone or the relay | anyone who photographs it can join the Wi-Fi (still needs pairing to reach Drashti) |
| T13 | A copied data folder or a backup | the relay keys are in the data folder, not the library; tied to this computer's hardware id; a backup holds only phones' public keys | none |
| T14 | An old page with a known bug (downgrade) | the handshake names the protocol version; the Mac refuses one it does not know; pages by version folder | |
| T15 | Drashti not let in (Access by Gmail) | the relay stops with the rest: `bye: stopped`, then the host socket closes; nothing dials out until let in | none |

A fresh security review of the built pieces (step R9) uses the x46 method (`N/reports/x46-hunt-plan.md`) with
reviewers who did not build it.

---

## 6. Work breakdown

S = up to 1 agent-day, M = 2-3, L = 4-6. All local-only until alpha.24 is published, then CI as usual (Windows and Mac,
0 failed, 0 flaky). Red first everywhere.

| # | Piece | Size | After | Tests (new unless marked) |
|---|---|---|---|---|
| R0 | "Join the Wi-Fi" QR (section 4) | S | none | `wifi-qr.test.ts`; `wifi-qr.spec.ts`; the three operator-window specs |
| R1 | Protocol, frames and crypto in `src/shared/relay/` | M | none | `crypto.test.ts` (known vectors; Node and WebCrypto agree; a tampered, replayed, reordered or wrong-room frame refused); `frames.test.ts` (padding, pieces, sizes); `pairing.test.ts` (wrong secret, used twice, after 2 minutes, 10 wrong tries) |
| R2 | The relay: `relay/room.ts`, `worker.ts`, and the stand-in relay | M | R1 | `room.test.ts` (tickets, host claim, limits, fan-out by tag, no timers, nothing stored from a message) |
| R3 | One transport-neutral pipeline in `server.ts` (the riskiest) | L | none | the existing phone suites unchanged and green (`server.test.ts`, `phone-routes`, `phone-rule-*`, `network-chat`, `remote.spec`, `phone-pages.spec`, `network-pairing.spec`, the chat and flow specs) plus `relay-pipeline.test.ts` (a relay request is never loopback, takes every check) |
| R4 | Mac relay client, sessions, group keys, upload cap | L | R1-R3 | `relay-client.test.ts` (reconnect, backoff, kick, epoch on removal, upload cap, nothing sent with no phone), `groups.test.ts` |
| R5 | Phone pages: `web/transport.ts`, the relay pairing page, the relay build by version folder | M-L | R1, R4 | `relay-pairing.spec.ts`, `relay-remote.spec.ts`, `relay-chat.spec.ts`, `relay-down.spec.ts` (WebKit and Chromium, 375 x 812 and 768 x 1024, axe, 44 px targets) against the stand-in relay on 127.0.0.1 |
| R6 | Operator window: "From any network" in the Phones panel, the second QR, "Any network" on devices, its words | M | R4 | in `relay-*.spec.ts`; `live-sections.spec.ts`, `operator-fit.spec.ts`, `a11y-keyboard.spec.ts` |
| R7 | Deploy script, the Mac's pages check, the release gate's placeholder check for the relay address (as `accessCheck` does) | M | R2, R5 | `pages-check.test.ts`; `release-gate` test; a dry run of the script with no token (refuses) |
| R8 | Docs: `docs/design.md` §16, `docs/api.md`, README "The local network" and "Security model" (a new request out to the internet), `docs/relay-setup.md` (the owner's steps), CHANGELOG | S | R6 | the docs tests (`api-docs.test.ts`, release notes) |
| R9 | Measure and review: the performance check with 20 relay devices on the stand-in relay (sizes of section 1.2 measured, Mac upload, slide-change speed unchanged); the fresh security review | M | R1-R8 | perf only if the owner allows a run (his rule) |
| R10 | The owner's trial at the hall: his phone on mobile data | his hands | R7 | |

About 20-28 agent-days in all. R0, R1 and R3 can start together; R3 is the one to review hardest.

**What needs the owner's hands** (none of it can be done by an agent):

1. Create the free Cloudflare account (his email, his password, two-factor sign-in on), read and accept Cloudflare's
   terms, and choose the `workers.dev` name.
2. Make an API token limited to editing Workers on that account, kept in his keychain. The deploy script reads it from
   there itself: never pasted into a chat, never printed, never in CI.
3. Run the deploy once per release (or let the lead run the script, which reads the token itself).
4. Type the hall's Wi-Fi name and password into the Wi-Fi card.
5. The trial (R10), and his yes before "From any network" is on at a real sabha.

**Things to verify** (numbers not from a page read today):

- V1: the free plan needs no payment card (his sign-up shows it).
- V2: deploy by Cloudflare's own API with curl (direct upload of static assets and the Durable Object binding), or
  else `wrangler`, whose licence is MIT OR Apache-2.0 (from memory).
- V3: no rate-limit rule of the owner's on a `workers.dev` address on the free plan.
- V4: Safari keeps the relay page's IndexedDB keys; Safari may clear a site's storage after 7 days without a visit
  unless it is on the Home Screen (from memory). If so, the page says "Add to Home Screen", and a phone that lost its
  keys simply pairs again.
- V5: a pending 30-day alarm does not keep the room awake. If it does, the Mac tells the room to forget itself instead,
  and the room keeps no alarm.
- V6: whether auto-responses count as billed requests (S8 says only that they are not charged for duration).
- V7: the iOS and Android camera versions that read `WIFI:` QRs, on the owner's own phones.

---

## 7. Open questions for the owner

The lead brings these to him after alpha.24 is published. The recommendation is first each time.

- **Q1. Build it?** A (recommended): yes, in alpha.25 after alpha.24's publish: the Wi-Fi QR first (small), the relay
  behind a "From any network" switch that stays off until he turns it on. B: only the Wi-Fi QR in alpha.25, the relay
  later. C: neither.
- **Q2. The Cloudflare account.** A (recommended): he makes a free account himself (two-factor on), reads and accepts
  the terms, and picks the `workers.dev` name. B: no Cloudflare; then there is no free relay (every alternative costs
  money or needs a download).
- **Q3. How the relay is deployed.** A (recommended): a small script in the repo using Cloudflare's own API with curl;
  the token stays in his keychain. B: Cloudflare's `wrangler` tool (a new download and dev library). C: by hand in
  Cloudflare's dashboard each release.
- **Q4. What a phone may do from another network.** A (recommended): the same as on the hall's Wi-Fi (the phone rule:
  Show and Chat, and in Pro Mode PowerPoint/PDF Back, Next and Clear slide); the chat then leaves the hall encrypted;
  never the poster link. B: watch and chat only, no Next or Back from outside. C: watch only, no chat.
- **Q5. The Chat QR from another network.** A (recommended): yes, for its 10 minutes, at most 50 people, each join
  named on the operator's screen, with "Stop joining". B: no; from other networks only one-at-a-time pairings.
- **Q6. Where the Wi-Fi QR shows.** A (recommended): the Phones panel and the pairing dialog only; the name and
  password typed once and kept on this computer. B: also on the audience screens or a printed poster. C: never kept,
  typed each time.
- **Q7. Pictures over the relay.** A (recommended): one 960 px picture per page change, sent once to every phone off
  the Wi-Fi, the relay's upload held to 1 Mbit/s while on air or recording (the stream first; about 110 MB per phone
  in a 3-hour sabha). B: 720 px (about 60 MB per phone). C: as sharp as on the Wi-Fi, per phone (may slow the stream).

---

## Sources (all read Thu 26 Nov 2026, AEDT, with no account)

| # | Page |
|---|---|
| S1 | https://developers.cloudflare.com/durable-objects/platform/pricing/ |
| S2 | https://developers.cloudflare.com/durable-objects/platform/limits/ |
| S3 | https://developers.cloudflare.com/workers/platform/limits/ |
| S4 | https://developers.cloudflare.com/workers/platform/pricing/ |
| S5 | https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ |
| S6 | https://developers.cloudflare.com/durable-objects/best-practices/websockets/ |
| S7 | https://developers.cloudflare.com/durable-objects/reference/data-location/ |
| S8 | https://developers.cloudflare.com/durable-objects/api/state/ |
| S9 | https://developers.cloudflare.com/realtime/turn/ |
| S10 | https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/ |
| S11 | https://github.com/zxing/zxing/wiki/Barcode-Contents (Wi-Fi network config) |

Code read (phase1 `fbcbebb69`): `src/main/network/server.ts`, `tokens.ts`, `limits.ts`, `addresses.ts`,
`network-service.ts`, `web-files.ts`; `src/shared/network.ts`, `chat.ts`, `phone-rule.ts`, `engine/protocol.ts`;
`src/renderer/src/web/device.ts`, `feed.ts`, `previews.ts`, `remote/flow-store.ts`; `src/renderer/src/network/`;
`src/main/nodes/pake.ts`; `docs/design.md` §16 and §51; README "The local network" and "Security model".

## Owner decisions after the plan (2026-11-30 10:17:42 AEDT)

- Q1 answered: "Wi-Fi join QR first, then the encrypted relay (plan recommendation)". This supersedes the historical PLAN ONLY / no-build-decision wording at the top for scope; implementation must still meet the remaining owner choices and standing rules.
- Q6 (where Wi-Fi QR appears and whether details persist) asked next, pending. Q2 account/terms, Q3 deployment, Q4 permissions, Q5 Chat QR and Q7 picture limits remain pending.
- Q6 answered 2026-11-30 10:24:01 AEDT: "Phones panel and pairing dialog only; remember details on this computer (Recommended)". R0 brief: N/vscode/codex-a25-wifiqr.md.
