# alpha.25 real Route C test — local hand-in

Worktree: N/wt/cap-a25realc; branch s59-cap-a25realc. Only this worktree was used for Git, edits and checks. No downloads, CI asks, perf asks, e2e, microphone or real speech.

## Implementation

- Alpha.23 09d34203a is merged by 2debef859. Both index.ts imports were retained; CI Indic runtime/cache conditions retain caption-ai-real alongside the generated chain and id: indic.
- Rewritten realc-next 16a4f3c02 is already an ancestor of rewritten graph 076029b8e. No merge from the pre-rewrite local branches is needed or allowed.
- The real Gujarati/Hindi specs use the stream-clock seam. Each generated clip is placed by the stream graph level reports, with the conservative meter step added to latency, and every place still has the 3,000 ms limit. CER remains <= 0.25; real acquire, two threads, below-show priority, no early phrases, helper exit before pack release, and frame checks remain.
- QA23-REALC-2, owner verbatim: "Mac: log frames only (Rec.)". The fake-microphone chain logs Mac frames without judging them, Windows retains its verdict. The real stream-clock spec retains the stricter judged frame check on both systems as supplied by the rewritten seam.
- QA23-REALC-3, owner verbatim: "By when it played (Rec.)". Graph placement determines clip matching, latency and frame trial windows; the 3 s limit stays.
- Packaged apps cannot enable the test WAV seam through the environment. Unit coverage uses the actual switchesFor gate, including packaged ffmpeg/performance self-tests. The packaged ffmpeg check also requests the seam and requires it to remain absent; actual packaged proof waits for CI.

## Commits

- Existing rewritten red/green tests remain in history: placement d5397dff9 -> 03f895731; review bounds c9a858363 -> 076029b8e; stream-clock implementation 16a4f3c02 with its preceding red.
- 2debef859: merge alpha.23.
- bd5bf1dd9: document the owner's approved timing and correct the README fake-microphone reference to the chain.
- c178e4b34: merge phase1 including alpha.24 capjoin and its translation/caption changes.
- 485e9e1a2: align the README table after its formatting check flagged it.

## Validation

Pre-capjoin locked checks a25realc at 485e9e1a2: ALL CLEAN, typechecks 3/3, ESLint/Prettier/build exit 0, 36 files / 272 tests passed. Focused unit-220815: 6 files / 35 tests passed. Final integrated checks a25realc at c178e4b34: ALL CLEAN, typechecks 3/3, ESLint/Prettier/build exit 0, 52 files / 415 tests passed / zero failures; waited 412s, ran 130s. Unicode and git diff --check clean; clean worktree. Alpha.23, rewritten seam and capjoin ancestry verified. Unicode: no hidden characters. No test verdict, timeout, retry or skip was loosened.

The earlier interrupted checks log is not a finished test result: three typechecks and ESLint were clean, README format failed, and the log ended during units. The replacement checks run is required before LOCAL-READY.

## Integration and later CI

Capjoin landed while validation ran. Merged phase1 7c79af67c, containing capjoin c81c693e3, cleanly as c178e4b34. Final validation covers this integrated tree.

CI remains held until the lead says alpha.24 is published. Later proof: Windows and Mac caption-ai-real plus caption-ai-chain and caption/record-sound neighbours; focused seam/placement/frames/workflow/switch units; packaged proof in the lead's full installer run. No CI request was submitted here.

Pictures: none. Operator wording: none. CHANGELOG for lead, developer-only: Tests time each generated real Route C clip by when the stream played it, keeping the three-second caption limit.

a25-caprealc LOCAL-READY c178e4b34dc18d6faca73e94f2b9f376115ae1e1; CI (Windows + Mac caption-ai-chain) waits for alpha.24's publish


## 30 Nov alpha.25 refresh

Updated: 2026-11-30 20:01:15 AEDT. Worktree N/wt/cap-a25realc, branch s59-cap-a25realc, CI who cap-a25realc.

The prior READY-CANDIDATE 743a45bea was already included in published alpha.24 and current phase1. The branch fast-forwarded cleanly to 0be926329, then to e327ffe93b1126af974ce294d71a1201181173b2 after the reviewed liverows2 and flowscroll merges landed during validation. There are no new caprealc application changes or new commits; configured owner identity is retained. Claimed own validation files and reports on a25-board, and changed no other piece's source.

Owner decisions retained: QA23-REALC-2 "Mac: log frames only (Rec.)" for the fake-microphone chain; the existing real stream-clock spec still judges frames on both systems. QA23-REALC-3 "By when it played (Rec.)": clip matching and latency use the stream graph. The 3,000 ms limit and CER <= 0.25 are unchanged. No verdict, timeout, retry or skip was changed.

Validation on e327ffe93b1126af974ce294d71a1201181173b2: locked checks caprealc-refresh-integrated ALL CLEAN, 3 typechecks, 131 unit files / 908 tests passed / 0 failed / 0 skipped, build 0 (waited 350s, ran 115s). Explicit original-piece Prettier (23 files), ESLint (21 code files), Unicode and diff checks all exit 0 through caprealc-preci-integrated (waited 172s, ran 10s). Worktree clean.

Fresh requests (1/2 of the refresh allowance per OS):
- Windows cap-a25realc-1130-195504-87950, run 46385872640, repeat 1.
- Mac cap-a25realc-1130-195504-87960, run 46385908175, repeat 2.

Both dispatcher trees match 295e4857babbd9d799b91cbb18386c8402996f65 exactly, each an empty child directly of e327ffe93b1126af974ce294d71a1201181173b2. Secret scans and both whole-repository Ubuntu gates passed; final platform verdict is BLOCKED as detailed below. No new downloads/libraries, local e2e, perf/picture run, push or phase1 write. The quick checks do not claim a fresh installer or real-hardware proof.

Both requests use the full spec list:
- tests/e2e/caption-ai-chain.spec.ts
- tests/e2e/caption-ai-real.spec.ts
- tests/e2e/captions-ai.spec.ts
- tests/e2e/captions.spec.ts
- tests/e2e/captions-coordinator.spec.ts
- tests/e2e/indic-captions.spec.ts
- tests/e2e/record-sound.spec.ts
- tests/e2e/no-sound.spec.ts
- tests/e2e/sound-levels.spec.ts
- tests/e2e/stream-program.spec.ts
- tests/e2e/live-sections.spec.ts
- tests/e2e/operator-fit.spec.ts
- tests/e2e/a11y-keyboard.spec.ts

Selected unit files on both systems:
- src/main/stream-test-sound.test.ts
- src/main/testing/route-c-placement.test.ts
- src/main/testing/route-c-frames.test.ts
- src/main/release-checks/route-c-workflow.test.ts
- src/main/fake-sound.test.ts
- src/main/switches.test.ts

Evidence: logs/cap-a25realc/refresh-manifest.json, refresh-source-proof.json, checks-caprealc-refresh-integrated.log, refresh-static-integrated.log; actual job logs and final counts will be added before hand-in.


## Final refresh verdict — 2026-11-30 20:52:19 AEDT

| System | Request / run / app job | E2E passed / failed / flaky | Selected units |
| --- | --- | --- | --- |
| Windows, repeat 1 | cap-a25realc-1130-195504-87950 / 46385872640 / 141743538445 | 53 / 0 / 0 | 35 / 35 |
| Mac, repeat 2 | cap-a25realc-1130-195504-87960 / 46385908175 / 141742577131 | 105 / 0 / 1 | 35 / 35 in both repetitions |

Counts came from actual job logs via `gh api --allow-escape-sequences repos/Priyansh9121/drashti/actions/jobs/<id>/logs`. All 13 requested spec files have executed test-case lines on both systems; zero e2e skips. The Mac has one automatic retry (lowercase `(retry #1)` in the list reporter), rejected as proof by the zero-flaky rule. Both Ubuntu gates passed 10,422 tests with 32 inherited skips and zero failures.

The failed case is Gujarati `tests/e2e/caption-ai-real.spec.ts:83`, at `route-c-in-app.ts:420`, waiting for the final settled phrase. Its original 142,912.125 ms polling bound expired. All six clips appeared in the stream level reports, with the last ending 96.775 s after sound was requested. The app log entered the existing busy/rest protection at 35.665 s after the sound request and at quit reported only one phrase, 7.7 s behind. This failed before the per-clip/frame verdict; turning frames to log-only or waiting longer is not a supported fix. The automatic retry and second repetition passed, but the Mac run remains red.

Windows' 12 generated real-model clips reached all three places in 459–820 ms (gu CER max 0.194; hi 0.036); no early phrases and no worse judged frames. Those Windows numbers do not close the Mac capacity failure.

Root cause is not established: a cold/contended native decode and a product scheduling fault are still distinguishable hypotheses. No justified application fix was made. Recommendation: keep the refresh BLOCKED; investigate bounded per-decode time and capture-to-response lag in the real Mac Route C path, correct the proven cause red first, preserve the existing show-first busy/rest protection and every 3 s/CER/frame verdict, then use the remaining one Windows and one Mac full-scope request on the corrected source. No blind rerun.

Evidence: `logs/cap-a25realc/refresh-final-evidence.json`, `refresh-job-evidence.json`, both raw e2e and Ubuntu job logs, `refresh-macos-failure-app.log`, `refresh-macos-failure-context.md`, and the locally retained trace at `${NOTES_ROOT}/ci/results/cap-a25realc-1130-195504-87960-report/playwright-report-macOS/test-results/caption-ai-real-caption-AI-5a182-fter-the-helper-has-stopped/trace.zip`. The dispatcher saved the failure report before deleting the scratch branch/artifact.

No source changes, no new commits, no new libraries/downloads, no local e2e/perf/pictures, no push or phase1 write. The branch is clean at e327ffe93b1126af974ce294d71a1201181173b2. Both platform budgets stand at 1/2 used; no extra ask submitted.

BLOCKED: s59-cap-a25realc e327ffe93b1126af974ce294d71a1201181173b2; Windows cap-a25realc-1130-195504-87950 e2e 53/0/0; Mac cap-a25realc-1130-195504-87960 e2e 105/0/1 (repeat 2): Gujarati real Route C entered busy/rest and never settled the final clip; recommend investigate and fix the Mac real-model overrun before the remaining Windows/Mac ask (1/2 used each); no verdict or timeout change.


## Trace-first continuation — 2026-11-30 22:15:45 AEDT

Owner deadline: Windows AND Mac green by 08:00 AEDT Tue 1 Dec 2026, otherwise alpha.26. Alpha.25 publishes before 19:00 AEDT Tue 1 Dec. The lead's 22:09 decision permits only the remaining one Windows and one Mac request, repeat 2, after a proven causal fix. Neither was spent in this continuation.

The retained failed Gujarati trace was inspected directly as a ZIP, including its test events and numeric attachment, and correlated with the original app log and source. `tests/e2e/route-c-in-app.ts` and `tests/e2e/helpers.ts` embedded in the trace match this worktree byte for byte. The previously copied app log matches the report's original `drashti-1.log` byte for byte. SHA-256s, extraction assertions and the numeric comparison are in `logs/cap-a25realc/continue-trace-audit.json`; the reproducible offline standard-library reader is `logs/cap-a25realc/continue-trace-audit.py`. The reader launched no app, helper, microphone or test and used no network.

### Findings that narrow the cause

| Event | Milliseconds after sound request |
| --- | ---: |
| Sound request | 0 |
| Listening observed, after the helper's readiness | 5,928 |
| First loud run begins | 15,301 |
| Third loud run ends | 33,908 |
| Capacity hold logged | 35,665 |
| Sixth loud run ends | 96,775 |

Listening preceded the first loud run by 9,373 ms. All six clips played; the hold occurred 1,757 ms after the third loud run and 61,110 ms before the last loud run ended. The last-phrase poll subsequently expired at its original 142,912.125 ms bound (trace-observed elapsed 142,549.338 ms). The app log reported one final phrase, 7.7 seconds behind. This is a real capacity event before the per-clip/frame assertions, not a late start, missing file/clip, source mismatch or frame verdict.

Pure pack-acquire/session-load delay is excluded as an explanation for starting capture too early: `tools/indic-conformer/ic_ctc.c:298` calls `load_model` (including `CreateSession`) before emitting readiness at line 299; `src/main/speech/indic-pipe.ts:137` accepts that readiness before resolving; `src/main/speech/indic-engine.ts:528` awaits it before `openSound` at line 547, which emits Listening. This does **not** exclude expensive first inference, lazy native preparation or contention during inference.

The same warning is emitted by three conditions: `indic-engine.ts:330` three slow replies, line 331 capture age over 8,000 ms, and `indic-pipe.ts:165` the 8,000 ms request watchdog routed to hold at `indic-engine.ts:535`. The failure trace has only test-runner events (542 before/after pairs, one stdout summary, one error) and screenshots/source attachments. It has no native `infer_ms`, `frontend_ms`, `decode_ms`, slow-reply counter, exact hold reason, PCM-delivery age or CPU/RSS samples. The native reply defines timing fields, but the pipe/engine do not retain those in this evidence. The logged warning therefore cannot identify which guard fired or distinguish cold first inference, CPU contention and stale capture delivery.

The automatic Gujarati retry and second repetition each have six graph runs and 30 review events, with listening at 5,042/4,298 ms. Their final three clips also stretch substantially. That rules out graph stretching alone as a sufficient explanation for this unique hold. Their first clips have normal observed output latency; the original attempt is the first real Gujarati model use in this run. A cold first-inference effect is plausible, but it is **not proven**. The retry/repetition do not close the zero-flaky failure and are not new verification.

### Decision and smallest next step

No concrete harness defect or corrective scheduling change is established by the retained evidence. Prewarming/replaying the model, omitting a clip, adjusting pause/step, lengthening the lead/poll/request bounds, changing priority or bypassing busy/rest would change the experiment or show protection without proving its cause. None was done. A speculative red test would demonstrate a chosen hypothesis, not reproduce the observed cause, so no product/test edit or commit was made.

Recommendation to the lead: obtain a narrowly scoped, counts/times-only native diagnostic proof with request ordinal, submitted audio length, submit/response times, native timing fields, capture-to-submit age and the exact hold trigger; no words or PCM in logs, and preserve every guard and existing verdict. The existing final-pair authorization is conditional on a proven fix, so it was not converted into a diagnostic rerun. If native cold first inference remains outside a supported harness correction, keep BLOCKED as instructed. A proven defect then needs its failing test committed before the fix and the authorized full Windows/Mac repeat2 pair before 08:00; otherwise this piece moves to alpha.26.

Validation in this continuation: offline extraction assertions passed, source/log equality passed, source is unchanged and no new platform result is claimed. Prior Windows 53/0/0 and Mac 105/0/1 remain the only current platform verdicts. No new libraries/downloads, real-clock sleep, e2e, perf/picture run, GitHub write, push or phase1 change. Branch remains clean at e327ffe93b1126af974ce294d71a1201181173b2; no new CI ask.

BLOCKED: s59-cap-a25realc e327ffe93b1126af974ce294d71a1201181173b2; Windows cap-a25realc-1130-195504-87950 e2e 53/0/0; Mac cap-a25realc-1130-195504-87960 e2e 105/0/1 (repeat 2): trace confirms a live Route C capacity hold after readiness; cold first inference versus contention/capture lag cannot be distinguished because native decode timings and the exact hold trigger were not retained. No proven causal fix; remaining ONE Windows and ONE Mac repeat2 asks unused. Recommend a counts/times-only native diagnostic proof before any fix or final pair; must be green on both by 08:00 AEDT Tue 1 Dec or move to alpha.26.


## Bounded numeric diagnostic — started 2026-11-30 22:28:43 AEDT

Sole successor in cap-a25realc. The 22:17:43 lead decision permits exactly one separate Mac repeat1 diagnostic request, selector `tests/e2e/caption-ai-real.spec.ts:83`, with the real six unit files from refresh-manifest.json. Both language cases share that source line, so the literal requested selector may execute Gujarati and Hindi (two cases). No alternative selector, workflow rerun or duplicate ask is authorized. The final full-scope Windows/Mac repeat2 pair remains conditional on a proven causal fix.

The trace-only path was exhausted as recorded above. The smallest implemented collection path is an opt-in E2E memory channel, `DRASHTI_TEST_INDIC_TIMING=1`, rejected by the existing switchesFor packaged gate (including packaged performance self-test). It retains at most256 numeric events and bounds ordinals/drop counts at65535. Submissions record request ordinal, monotonic time, sample/audio length, capture span/age, maximum delivery age of submitted chunks, chunk count, pending-final count and fixed request mode. Responses copy only existing frontend/inference/decode milliseconds, audio length, frame counts and threads. Capacity holds record an explicit fixed trigger (slow-replies/capture-age/request-watchdog), request duration, slow count and age before stopping native work. No reply object, word, PCM, path, credential or transcript is retained by the channel, and regular production logs remain unchanged. The existing test reporter reads the channel at its normal result/failure points; no polling, scheduling, priority, model warm-up or guard changes. Opted-in diagnostic summaries also omit the existing generated-word mismatch field. Shared main/index.ts and other builders' source remain untouched.

RED bdcd6798d: locked unit-222320 ran6 failed/3 passed, exactly the missing-channel failures; disabled/packaged controls passed. Initial locked green:3 files/16 passed, all9 instrumentation cases plus engine4/pipe3. All three typechecks passed on the first full check; test-fixture lint issues are being corrected before final validation. No diagnostic CI request yet. The lead's capacity hold is binding: ui2 and motionpanels currently hold the two Mac slots, and submission waits for a lead reservation after the clean-head manifest is recorded.

Local diagnostic source is frozen clean at `2cf5aff68b58711557a254509bb43732af178ba1` (tree `07c05cf7d6da1195e36703da15e687e3081c1c08`), implementation033da7935 after redbdcd6798d, merged phase1 `dd92a0e6f61ec4852a77fae8feae80f08596c13f`. Final locked caprealc-diagnose-integrated ALL CLEAN:53 files/425 passed/0 failures/0 skips, all3 types/lint/format/build0, Unicode and diff0. Waited167s, ran108s. The first full425-test run was not green because of fixture lint; the final integrated run above supersedes its local gate result. Full exact ask manifest is `logs/cap-a25realc/diagnose-manifest.json`. Capacity hold remains pending; diagnostic0/1, conditional final Windows/Mac repeat2 pair0/1 each. No CI ask has been sent.
