# alpha.25 Wi-Fi join QR handoff

Updated 2026-11-30 22:41:48 AEDT. Worktree `N/wt/a25-wifiqr`; branch `s59-a25-wifiqr`. N is `${NOTES_ROOT}`.

BLOCKED: s59-a25-wifiqr f5826f244db1c534aa3c2fa996ef37c126dc9e0a: main/index registration remains claimed by livelooks and README/admin integration remains lead-owned; independent committed tree is clean with 246/246 selected units and all static/build/Unicode gates green. Recommend lead integrate the exact hook and guide sentences, then run own new spec and the saved Windows/Mac acceptance manifest. Windows0/2, Mac0/2 used; no readiness certification.

The owner authorized Wi-Fi QR first and chose Phones/pairing only with details remembered on this computer (QA25-RELAY-1 / QA25-WIFIQR-1). QA25-DATE-1 requires Windows and Mac green by 08:00 AEDT Tue 1 Dec, otherwise alpha.26. No subagents, downloads, new dependencies, push, phase1 merge or tags were used. All app edits are in the named worktree, using its configured owner identity.

## Implemented independent work

- `src/shared/wifi-qr.ts`: strict personal/WEP/open validation; 32-byte SSID bound; no trimming/normalization; escaped backslash, separators and quotes; hidden/open payloads; ASCII hex-looking names/passwords quoted, with explicit raw WEP keys retained as hex; enterprise refusal without values in messages.
- `src/main/network/wifi-credential-store.ts`: a separate `wifi-join-private/details.json` beside the library, with serialized async read/save/forget, exclusive temporary creation, flush + atomic rename, stale-temp removal on Forget, and fixed error messages. POSIX directory0700/file0600; Windows current-user SID ACL before any credential write. No Wi-Fi discovery or keychain lookup; no credential values passed to OS commands.
- `src/main/network/wifi-join.ts`: authenticated operator-only requests, guarded by Pro Mode for writes and the central Simple Mode lock. Shared typed IPC/bridge, preload groups and method policy grant the group only to the actual operator page `index`. No NetworkStatus/event/worker/feed/library setting changes.
- `WifiJoinCard.tsx` plus minimal Phones wiring: distinct Wi-Fi and pairing steps, masked password by default, clear Forget, read-only Simple display through the existing network badge. The entire card, every credential control/value and the QR carry REPORT_PRIVATE_ATTR. Existing QR component, phone capabilities/permissions, pairing expiry/kind, transport, header layout, appearance CSS and show-control positions were not edited.
- `docs/manual/phones.md` includes the feature. Exact README/admin sentences and the proposed CHANGELOG line are in the progress file for the lead; those claimed guides and CHANGELOG.md were not edited.

## Committed red evidence and checks

- `49027069c` and `2a51e0865`: feature/privacy coverage committed before implementation. Permitted own quiet E2E run failed1/0 at `wifi-qr.spec.ts:29` because the existing panel had no Wi-Fi card. `logs/a25-wifiqr/red-e2e.log` and red-build.log; no existing local E2E suite or loud/picture suite run.
- `0697b3018`: additional committed WEP raw-key/text regression before correction. Locked check:108passed/1failed, raw hex incorrectly quoted. `checks-wifiqr-independent.log`.
- `38f34566f`: independent implementation. Existing authority consistency test exposed the missing preload group (241passed/1failed); corrected only the operator group, with the original consistency test unchanged. `independent-verify.log` -> `independent-verify2.log`22files/246passed, all gates0.
- `5f28254b8`: merged current local phase1`dd92a0e6f` without conflicts in this worktree. `checks-wifiqr-joined.log` ALL CLEAN:22files/246passed, three types, lint/Prettier and build0; joined Unicode0.
- `f5826f244db1c534aa3c2fa996ef37c126dc9e0a`: strengthened the privacy test to export an actual placeholder bundle and open/decode its contents, in addition to actual backup/report collectors. `export-proof.log`:22files/246passed, three types/eslint/Prettier/build/Unicode/diff0. Tested source tree`3b0e695eb9108bfc1f22c7c21dce95673eeedf01`; final committed head clean and contains current phase1 and rewritten-history base09d34203a.

The unit proof covers payload round trips and actual QR pixels, validation, private-file relaunch/forget/concurrency/permissions, foreign-window refusal, Pro/Simple authority, all page grants, report-private form/QR markup, actual bundle export contents, backup files, diagnostics and report collection. Native Windows ACL execution still needs Windows CI. The three new own E2E cases are compiled and committed but have no final green run yet because main registration is missing: QR decoding/fit at1024x645/1280x720/1410x900, forced colours/reduced motion, Simple display/focus/IPC refusal, summary+form report pixel masks, poster-print exclusion, remember/relaunch/forget/pair-after-forget, log/library/snapshot/API/page/feed privacy. No real Wi-Fi/hardware connection attempt or real credential was used.

## Exact integration required

`src/main/index.ts` is unchanged. The latest dispatch explicitly retains its claim for livelooks. Apply the exact minimal proposal in `logs/a25-wifiqr/main-registration-proposed.patch` through its owner or release/coordinate the file; it adds only two imports and:

```ts
registerWifiJoinIpc({
  store: new WifiCredentialStore(userDataDir),
  fromOperator,
  proMode: () => mode === 'pro',
});
```

Integrate the two exact guide paragraphs from `reports/a25-wifiqr-progress.md` through the lead. Then merge that integration into this builder, commit, run the new own quiet spec plus final locked checks/Unicode, and freeze the clean assembled head before CI. An unregistered tree must not be certified ready.

No CI request or Mac queue line was submitted. The verified proposed manifest is `logs/a25-wifiqr/ci-manifest-proposed.json`, with executable argument text in `ci-arguments-proposed.txt`: nine full specs (wifi-qr, network-pairing, network, phone-pages, report-problem, live-sections, operator-fit, a11y-keyboard, simple-mode-switch),22 real unit-file arguments, repeat1. Windows allowance0/2; Mac0/2. Mac proof follows the lead's `ci/macq-a24.txt` route and two-lane limit. Counts/IDs remain absent because no native CI has run.

Primary format source checked: https://github.com/zxing/zxing/wiki/Barcode-Contents#wi-fi-network-config-android-ios-11 . Windows built-in permission command references checked: https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/icacls and https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/whoami .

BLOCKED: s59-a25-wifiqr f5826f244db1c534aa3c2fa996ef37c126dc9e0a: main/index registration remains claimed by livelooks and README/admin integration remains lead-owned; independent committed tree is clean with 246/246 selected units and all static/build/Unicode gates green. Recommend lead integrate the exact hook and guide sentences, then run own new spec and the saved Windows/Mac acceptance manifest. Windows0/2, Mac0/2 used; no readiness certification.
