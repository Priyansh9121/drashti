# a25-capspeed handoff

**Current status (2026-11-30 20:09:07 AEDT): WINDOWS-GREEN on s59-cap-a25speed e327ffe93b1126af974ce294d71a1201181173b2.** Windows and Mac each 12/0/0 e2e and 30/30 selected units, no e2e skips/retries. The feature already shipped in alpha.24; this refresh adds no source change. Complete current evidence and certification follow the historical local handoff below.

Branch s59-cap-a25speed, worktree N/wt/cap-a25speed, base 09d34203a. Backlog: reports/a25-capai-backlog.md. No downloads, models, training, drive access, CI, perf asks, UI changes or changes to helper priority.

## Design

The 512-point native FFT computes the same trigonometric factors inside every butterfly, for every 10 ms frontend frame. Nine stages × 256 butterflies × two trig calls = 4,608 trig calls per frame, about 460,800 per second of input. Cache each stage's factors once per single-threaded helper process: 511 pairs, 1,022 trig calls total and 8,176 bytes of static table storage (plus the readiness flag). Use the same angle expression and preserve butterfly arithmetic and order. No model, acoustic feature definition, phrase boundary, pause, early-final rule, compute-thread count, QoS, queue, renderer or routing changes.

This reduces redundant work at the existing background QoS. It does not establish 0.5 s latency or unchanged stream frames. Existing a24-capfast measurements put handoff at 0–1 ms; the bulk is native inference. After alpha.24 publishes, the lead must request paired Mac captions/show evidence and accuracy/latency checks on the merged early-final implementation before any speed claim. No local benchmark is authorized by this task.

The second item extends the existing allocation source contract to array/member targets and strdup (cap-review-nits n2). It is a bounded source heuristic, not a C parser or proof of all allocation safety. Current native source already checks those allocations; regression tests must detect future unchecked uses.

## Dependency

At 22:10 AEDT the lead had merged capjoin into phase1. Merged phase1 7c79af67c here as 4b8c022d9, without conflicts. Joined early-final and Noisy hall rules are present; no other worktree or pre-rewrite commits were used. Final checks cover that joined code. QCF-2 utility QoS is OUT (board 18:38: stream worse in 14/16 cases).

## Validation

Required checks a25speed: ALL CLEAN; three typechecks exit 0, eslint 0, prettier 0, 208 test files / 1,882 tests passed (0 failed), build 0. Lock wait 385 s, checks ran 126 s, minimum free memory 50%. Log: N/logs/cap-a25speed/checks-a25speed.log. Native/runtime contracts passed 9/9 under the lock (0 failed, 0 skipped). Intended red: 6 passed / 2 failed, repeated twiddles 55,296 versus the 1,022 bound and the missing indexed allocation. Initial harness-only M_PI compile failure was corrected before the intended red. Unicode: no hidden characters. git diff --check: clean. Test baseline and cache both compile with the same flags and compare all FFT output bytes across silence, impulse, mixed signals and amplitudes; count actual trig invocations, not elapsed time.

## CHANGELOG suggestion for lead

Live captions: reduced repeated calculations in the Gujarati and Hindi recognizer while keeping its existing background priority and recognition inputs.

## Commits and review locations

- Red 296e9e1d5: native parity/work-count contract; corrected harness and automatic CI contract filename in Red 30562414e.
- Red 45e59d4dc: missing allocation targets.
- Merge 4b8c022d9: phase1 7c79af67c including capjoin c81c693e3.
- d4ea0e2e8: tools/indic-conformer/ic_ctc.c:51, exact stage factors cached once.
- 9725b41c5: scripts/indic-runtime-contract.test.mjs:79, target-aware first-use checks and post-increment regression.
- scripts/indic-fft-contract.test.mjs:13: compiles only the pure FFT, no model/runtime/audio/device; Windows uses existing MSVC discovery, Mac/Linux cc. Existing CI glob finds it without a workflow change. Mac was tested here; Windows/Ubuntu execution remains future CI.

No user-visible words or UI changed; no guide or screenshot updates are needed for these internal changes.

Final local verification (2026-11-26 22:48:32 AEDT): clean worktree; HEAD 9725b41c5562a049c0387e8104f4f1d74acff7d0 contains both 09d34203a and capjoin c81c693e3. Native/runtime contracts 9/9; no CI or perf asks sent. Await lead after alpha.24 publish.

a25-capspeed LOCAL-READY 9725b41c5562a049c0387e8104f4f1d74acff7d0: backlog, exact FFT twiddle reuse, allocation guards; CI waits for alpha.24's publish

## 30 Nov 2026 refresh

Updated 2026-11-30 19:43:21 AEDT. This section supersedes the old local-only status above; the November evidence remains a historical record.

The refresh continues in **N/wt/cap-a25speed**, **s59-cap-a25speed**, CI who **cap-a25speed**. Its recorded READY-CANDIDATE head was 9be6f2b502f5b8f79fe1b0d3a76270e47e81fbdb. The FFT cache and allocation guards were already reviewed MERGE and shipped with alpha.24; today's phase1 already contains that entire head. There is no new capspeed code to implement or merge into phase1.

Claimed the original three source/contract files and these own reports on a21/a25-board.md without a competing claim. The worktree was clean with the configured owner identity. `git merge --no-edit phase1` first fast-forwarded to 0be926329 and then, before any CI request, imported the newer reviewed liverows2 and flowscroll merges as **e327ffe93b1126af974ce294d71a1201181173b2**. No conflict or new source commit. All three original capspeed files are unchanged from 9be6f2b50. The branch contains 09d34203a and the published alpha.24 history.

Local checks at 0be926329: `checks a25speed-refresh` ALL CLEAN, three typechecks, 217 files / 1,969 passed / 0 failed / 0 skipped, build exit 0. Explicit locked preflight: eslint zero warnings, Prettier all 9 contract/selected-unit/spec files clean, Unicode exit 0, native caption contracts **46/46**, including exact FFT byte parity/work count and all allocation guards. The later base merge changes none of these selected files or the speech/shared folders. Latest-base required checks `a25speed-current` are ALL CLEAN on e327ffe93 as well: three typechecks, 217 files / 1,969 passed / 0 failed / 0 skipped, build exit 0 (75 s wait, 108 s run, minimum free 65%).

The full inherited CI scope is the same on both systems, repeat 1:

- tests/e2e/caption-ai-chain.spec.ts
- tests/e2e/indic-captions.spec.ts
- tests/e2e/captions-ai.spec.ts
- tests/e2e/captions.spec.ts
- unit=src/main/speech/indic-place.test.ts
- unit=src/main/speech/captions-bench.test.ts
- unit=src/main/release-checks/indic-build.test.ts

No capspeed operator-window change, so the conditional layout/keyboard guard additions are not applicable. The frozen manifest is logs/cap-a25speed/refresh-ci-manifest.json. Fresh request budget used: Windows 1/2, Mac 1/2; both requests use the exact frozen source tree 295e4857babbd9d799b91cbb18386c8402996f65. Windows cap-a25speed-1130-194454-54808, run 46384405161; Mac cap-a25speed-1130-194454-54824, run 46384448723. Both completed SUCCESS on attempt 1; both dispatcher result files say DONE: success.

Owner decisions stand: QCF-2 stays OUT, Mac helper background QoS; 700 ms pause, 1.5 s partial step, no early final in Noisy hall. This refresh authorizes the requested checks/CI only; no perf, benchmark, training, drive access, model download or new library. The feature still makes **no measured 0.5-second latency or unchanged-stream-frame claim**. Future latency/frame measurement belongs to the lead's separately authorized work.

### Final verification (2026-11-30 20:09:07 AEDT)

| Evidence | Windows | Mac |
|---|---|---|
| Request | cap-a25speed-1130-194454-54808 | cap-a25speed-1130-194454-54824 |
| Run | [46384405161](https://github.com/Priyansh9121/drashti/actions/runs/46384405161) | [46384448723](https://github.com/Priyansh9121/drashti/actions/runs/46384448723) |
| Platform job | 141738190777 | 141736102887 |
| End-to-end | 12 passed / 0 failed / 0 flaky / 0 skipped | 12 passed / 0 failed / 0 flaky / 0 skipped |
| Selected units | 3 files / 30 passed / 0 failed / 0 skipped | 3 files / 30 passed / 0 failed / 0 skipped |
| Ubuntu units | 10,422 passed / 0 failed / 32 inherited skips | 10,422 passed / 0 failed / 32 inherited skips |
| Native contracts (Ubuntu) | 46 passed / 0 failed / 0 skipped | 46 passed / 0 failed / 0 skipped |
| Attempt / retries | attempt 1 / no test retries | attempt 1 / no test retries |

All four requested specs actually executed on each system: chain 1, captions-ai 4, captions 5, indic-captions 2. The latter covers protected and below-show native-helper admission. Both secret scans and both complete CI runs succeeded. Counts above come from each actual job log, saved under logs/cap-a25speed/refresh-*.log; the final manifest and complete run/attempt metadata are alongside them.

Final head **e327ffe93b1126af974ce294d71a1201181173b2**, source tree **295e4857babbd9d799b91cbb18386c8402996f65**. Each CI scratch commit has exactly this source tree; both final run heads match the initial provenance proof. Current phase1 still equals this head. `git status --porcelain` empty and `git diff --check` clean. The three capspeed files are also byte-identical to published alpha.24 b27ef6de2. No new app/source commit, no merge into phase1, no push, no further CI asks, no new CHANGELOG item. The original three source claims are released; own reports remain the handoff record. No owner question remains for this refresh. The separate 0.5-second latency/frame measurement remains unclaimed, as described above.

WINDOWS-GREEN s59-cap-a25speed e327ffe93b1126af974ce294d71a1201181173b2: Windows cap-a25speed-1130-194454-54808 e2e 12/0/0; Mac cap-a25speed-1130-194454-54824 12/0/0; Mac specs: tests/e2e/caption-ai-chain.spec.ts tests/e2e/indic-captions.spec.ts tests/e2e/captions-ai.spec.ts tests/e2e/captions.spec.ts unit=src/main/speech/indic-place.test.ts unit=src/main/speech/captions-bench.test.ts unit=src/main/release-checks/indic-build.test.ts; repeat=1 both; selected units 30/30 each; Ubuntu units 10422 passed/0 failed/32 inherited skips each; native contracts 46/46 each; zero e2e skips/retries; exact source trees verified
