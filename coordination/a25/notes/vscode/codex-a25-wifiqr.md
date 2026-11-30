# Codex prompt: a25-wifiqr (relay plan R0; owner chose Wi-Fi QR first). Paste the line below the ---.

---

Builder for Drashti alpha.25. N = ${NOTES_ROOT}.
Read N/vscode/codex-a25-common.md, N/reports/a25-relay-plan.md section 4 and its owner-decision addendum,
and questions.md QA25-RELAY-1 / QA25-WIFIQR-1. Piece: wifiqr. Hall-audio remains first priority.
alpha.24 is published. The owner says "no deadlines"; no freeze scheduled.

STATUS: owner scope and display/storage choices answered. Queue for a free builder chat AFTER the lead clears
the shared IPC/preload/guide claims below. Do not start editing another piece's claimed files.

THE ASK: add a "Join the Wi-Fi" QR before the existing device-pairing QR, using the current QrCode component
and installed uqr/qr packages. No new library, download, account, cloud service or relay implementation in this piece.
Joining Wi-Fi and pairing with Drashti remain two steps; the Wi-Fi QR grants no Drashti permissions by itself.

OWNER DISPLAY/STORAGE CHOICE (QA25-WIFIQR-1): Phones panel and pairing dialog only; remember details on this
computer. Never put the QR on hall/stage/stream or a poster. Pro edits; Simple displays only. Do not ask for
actual Wi-Fi credentials in chat. Provide Clear/forget; persist only in this OS user's private local data.

WORKTREE: N/bin/mkwt a25-wifiqr s59-a25-wifiqr from N, only if it does not already exist; otherwise read its
progress and git status first. Owner identity only. No subagents, no push, no merge into phase1, no tags.
Progress: N/reports/a25-wifiqr-progress.md, timestamps from date.

FILES AND CLAIMS: inspect a21/a25-board.md before any edit. Likely owned area:
src/shared/wifi-qr.ts + tests; src/main/network/wifi-join.ts + tests; a dedicated local credential store and tests;
src/renderer/src/network/WifiJoinCard.tsx + tests; minimal NetworkPanel.tsx wiring; tests/e2e/wifi-qr.spec.ts;
docs/manual/phones.md. Read the existing NetworkPanel.tsx, QrCode.tsx, network-store.ts, qr-private.test.ts,
report/private-parts.ts and the backup/diagnostic collectors before designing the paths.
src/main/index.ts, src/shared/bridge.ts, src/shared/ipc.ts, preload and shared guides may still be owned by other
pieces: DO NOT edit a claimed file. The lead dispatches this only after the necessary claims are clear. If a new
claim appears, finish independent helper work and report the exact blocked hook. Do not modify appearance CSS,
header/show-control layout, existing phone permissions, network transport or the existing QR component unnecessarily.

BEHAVIOR:
- A clearly separated Wi-Fi join card and pairing step in the owner-approved places. Pro Mode edits the details;
  Simple Mode can display an already configured card, with no setting mutation. Existing Simple phone rules hold.
- Form: network name, password, supported personal/open authentication, hidden-network choice. Validate inputs;
  show a plain refusal for unsupported enterprise Wi-Fi. Use placeholders in every test. No OS/keychain scraping
  of the real Wi-Fi details; the owner types details into the product, never into chat, code, fixtures or CI.
- Encode the WIFI payload according to the primary reference, including escaping separators/backslashes/quotes,
  hidden and open networks, and hex-looking names/passwords. QR fit and decodability matter at small windows.
  Primary reference: https://github.com/zxing/zxing/wiki/Barcode-Contents#wi-fi-network-config-android-ios-11
  The existing qr/decode.js is used by tests/e2e/qr-slide.spec.ts; reuse it without a new dependency.
- No existing pairing code, expiry, device kind, QR privacy, phone capability or network-on behavior changes.
- Follow the owner's storage choice. Any persisted credentials stay outside library/backup/report collections;
  prove absence from snapshots, logs, diagnostics, backups, exports, phone API/feed and announcements/posters.
  A local file uses the existing safe persistence approach with access limited to this OS user on Mac and Windows.
  Do not broadcast credential values in NetworkStatus or the phone feed; operator-only authenticated IPC as needed.
- Mark every credential input, displayed value and QR with REPORT_PRIVATE_ATTR (not only the SVG), and verify the
  report picture masks them. Password masked by default. Clear/forget removes the saved secret and shown card.
- Never render the Wi-Fi QR on hall/stage/stream/phones except if the owner explicitly chose that display scope.
  No visible "Pair from any network" instruction before the relay exists. A normal local pairing remains usable
  without any Wi-Fi details configured and after the card is cleared.
- Preserve show-control position, reduced-motion/forced-colour accessibility and keyboard behavior; Pro and Simple,
  1024x645, 1280x720 and 1410x900. No loud screenshots run or real Wi-Fi/hardware connection attempt.

RED FIRST: commit meaningful failing unit/e2e coverage before the fix, and record the real red result through the
permitted lock/CI route. Test payload round trips (including special characters), personal/open/hidden networks,
invalid inputs, storage/forget/relaunch, Pro/Simple editing authority, actual QR decoding and private report masks.
Keep the local-network/pairing permission suites green; joining Wi-Fi must never pair or enable network access alone.
Do not weaken a test, add a skip/retry or increase a timeout. No real-clock sleeps where a state/event can be awaited.

CHECKS: heavy tools only through N/bin/heavy or checks/unit, as common rules require. Run all three typechecks,
eslint/prettier, focused meaningful units and Unicode before any committed-head CI ask. No local existing e2e.
CI: at most TWO Windows and TWO Mac asks. Include your new spec, network-pairing, network, phone-pages,
report-problem, live-sections, operator-fit and a11y-keyboard plus any changed neighboring spec; real unit=<file>
arguments, never unit=-. The lead coordinates Mac proofs through ci/macq-a24.txt, at most two Mac lanes.
Freeze the clean committed head while queued. Read actual job counts; any flaky result needs a named fix.

WORDS: README's matching local-network section, docs/manual/phones.md, and admin/operator guide where relevant,
only when their claims are clear. Put a proposed CHANGELOG line in your report, not CHANGELOG.md.

Hand in the common WINDOWS-GREEN line with exact tested sha, Windows/Mac IDs, zero failed/flaky counts and the Mac
spec/unit manifest, or BLOCKED with evidence and a recommendation. Never print or put a real credential in the hand-in.


## Release lead dispatch update 2026-11-30 22:17:43 AEDT

QA25-DATE-1 supersedes the old schedule above: both Windows and Mac green by08:00 AEDT Tue1Dec or alpha.26; alpha.25 publishes before19:00, freeze12:00. Shared folderlist IPC/preload claims have been released. Lead clears dispatch now for independent work; lead retains README.md/docs/admin-guide.md, so put their exact sentences in your progress for lead integration. docs/manual/phones.md and reserved wifiqr/network helpers are available. livelooks still owns src/main/index.ts: DO NOT edit that file while its claim is active. Build/test the independent module, shared IPC/preload hooks and own UI, and provide an exact minimal main registration proposal for lead coordination; an assembled committed head with all hooks is required before final CI/readiness. Do not quietly omit the hook or certify an incomplete tree. All other privacy/behavior/manifest and2W/2Mac limits above hold. No real Wi-Fi credentials in chat.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
