# Hall audio drop during a long video (QA25-AUDIODROP-1..3)

## Current fixreview status (2026-11-30 21:04:31 AEDT)

**Both reviewed MUSTs and all three owned SHOULDs are corrected and checked.** Frozen clean candidate `8d736ff0d1821b93fd0443324e59c4bc134b21d3` contains phase1 `e327ffe93`. Lead re-review/integration is next; this builder made no push or merge into phase1.

- Windows [46387420607](https://github.com/Priyansh9121/drashti/actions/runs/46387420607), native job141748134961: **48/0/0 e2e**, 58/58 selected units, zero skipped cases/retries.
- Mac [46387741243](https://github.com/Priyansh9121/drashti/actions/runs/46387741243), native job141748061714: **144/0/0 e2e, repeat3**, 58/58 selected units in each repetition, zero skipped cases/retries.
- All nine requested specs are verified in passed-case lines; Mac counts are exactly three times Windows. Both workflow attempts are1 and whole dispatcher trees equal local `c7695bb63fb509836d15174da1407cb9d567263c`.
- Both Ubuntu jobs passed10,443 units, with32 inherited skipped tests (1199 passed files, two inherited skipped files); all type/lint/format/Unicode and secret-scan gates passed. Final local checks passed58 units and the own quiet e2e spec6/0/0.
- All16 continuity observations retained actual non-default context sinks equal to requested sinks, with no probes/moves and0ms measured steady diagnostic runs. Mac startup diagnostics reach202ms; this is not a claim of zero raw interruptions or physical HDMI proof.
- Native rejection recovery passed once on Windows and three times on Mac; each records one injected native rejection after a successful probe, default fallback and a successful second chosen application. The held non-default selector/default-override case passed in all four runs.

**The owner's original Mac/HDMI setup check remains outstanding.** Earlier readiness lines below are historical for `1fdf91d72` and superseded by its review. No more CI asks are authorized. Evidence: `logs/a25-audiodrop/fixreview-final-verification.json`, raw `fixreview-*-e2e.log` / `fixreview-*-ubuntu.log`, source audit and native-evidence JSONs.

Updated 2026-11-30 12:25:26 AEDT. Worktree `wt/a25-audiodrop`, branch `s59-a25-audiodrop`; owner identity only. No local e2e, downloads, new libraries, push, or merge into phase1.

## Cause reproduced in the existing renderer

`findOutputs` probes even the chosen route that is already playing. One rejected probe, or one device list omitting that route, immediately changes the requested sink to the system default. A later successful devicechange changes it back. That needlessly switches the AudioContext output during HDMI renegotiation. An older pending probe can also override a newer operator choice.

Separately, `statechange -> resume()` cannot recover a device whose AudioContext clock stopped while its state remains `running`. The focused renderer-entry-point test reproduces that state without changing the graph or the media.

Physical HDMI dropout on the owner's Mac is not yet directly measured. The platform baseline specs distinguish meter/clock gaps from output churn and from CPU slowdown; no claim that every output switch produces a measurable gap on a CI virtual device.

## Red commits and local evidence

- Existing red spec: `7909b177f`, clock sampling `e57729e22` (earlier CI requests refused by dispatcher).
- `ef804ba7b`: captures the actual context via its analyser even when no output switch occurs; records gain, level, sink, clock, state, media position/paused/seeking every 50 ms; logs per-trigger summaries and attaches all samples. No weakened assertions or increased timeouts.
- `19fa3b8ae`: focused tests against the real audio entry point, browser devices and IPC replaced only. Locked `unit-101615.log`: 5 failed/1 passed, reproducing redundant probes, transient absence, one failed probe, loss confirmation/recheck and stale probe overwrite. The never-connected-output fallback already passes.
- `175941838`: stopped-device regression. Locked `unit-102001.log`: 1 failed/7 passed with the routing fix present; the stopped running clock is never suspended/resumed by the old code. Healthy clock and cleared playback remain untouched.
- Locked `checks-audiodrop-red3.log`: all 3 typechecks, eslint, prettier and build passed; 7 unit files/37 tests passed. Unicode check passed.
- Locked `unit-101712.log`: the routing fix passes all 6 routing tests.

## Fix `1fdf91d723bd0a58a44264ae2a3c726f5b22e6e9` (joined local checks green)

Keep the active choice through a brief absence, recheck after a two-second hold, and retain the existing fallback for a confirmed unplug or a newly chosen never-connected output. Do not probe an unchanged active sink. Reject stale asynchronous device lists/probes and finish actual output moves in order. Monitor the real context clock only while an audible, ready player is expected to play; a clock stopped for 150 ms gets one suspend/resume of the same graph, without changing its sink or rebuilding the media. Healthy clocks, pauses, mutes and cleared playback do not trigger recovery.

## CI requests (two per platform maximum)

All requests use these specs:
`tests/e2e/sound-audiodrop.spec.ts tests/e2e/sound.spec.ts tests/e2e/sound-levels.spec.ts tests/e2e/sound-everything.spec.ts tests/e2e/no-sound.spec.ts tests/e2e/sound-player-keeps-failing.spec.ts`.

- Red Windows 1/2: `a25-audiodrop-1130-101348-7621`, run `46322234588`, sha `ef804ba7b`, repeat 1. E2e 17 passed/2 failed/0 flaky, units 37/37. Omission and failed probe both reproducibly change the sink; same-list and CPU throttle pass. No >=250 ms mix-meter gap (levels -3 dB, gain 1, state running); do not misreport sink churn as a measured silent mix.
- Red Mac 1/2: `a25-audiodrop-1130-101348-7589`, run `46322195926`, sha `ef804ba7b`, repeat 3. E2e 51 passed/6 failed/0 flaky (repeat3), selected units 37/37 x3. Both wrong-sink failures reproduce in all3 first attempts and retries; same-list/CPU slowdown pass all3. Longest sampled run 239 ms, no >=250 ms silent mix. Raw platform logs and baseline-evidence.json in logs/a25-audiodrop.
- Final Windows 2/2: `a25-audiodrop-1130-114949-46982`, sha `1fdf91d72`, run `46331268080`, repeat1, SUCCESS: e2e19 passed/0 failed/0 flaky, selected units50/50, no retries. All4 scenarios longest bad run0 ms, chosen sink retained, no probes or output moves. Raw final-windows-e2e.log and final-windows-evidence.json saved.
- Final Mac 2/2: `a25-audiodrop-1130-114949-46974`, same sha, run `46331237395`, repeat3, SUCCESS: e2e57 passed/0 failed/0 flaky, selected units50/50 x3, no retries. All12 scenarios retain the chosen sink without probes/output moves. Maximum sampled diagnostic bad run166 ms, below unchanged250 ms threshold; suspended/running states observed in one scenario; recovery-cycle count was not instrumented. Raw final-macos-e2e.log and final-macos-evidence.json saved.

Each baseline request names all seven existing audio unit files explicitly. Both final requests also name `src/renderer/src/audio/output-routing.test.ts`; never `unit=-`.

CHANGELOG: Hall sound keeps its chosen output through a brief device interruption, retries a failed switch, and keeps the active choice available in the selector; a stopped sound-device clock is restarted without moving the sound.

Locked `checks-audiodrop-final.log`: all three typechecks, eslint, prettier and build passed; 8 unit files/49 tests passed. Unicode passed. Subsequently merged phase1 74c3b3534 at 1fdf91d72: `checks-audiodrop-joined-final.log` all clean, 8 unit files/50 tests passed, Unicode clean, worktree clean. Held/prepared guard has valid behavioral red 333ffd98f (2 failed/11 passed, unit-103454.log); ea0c22763 prepared-cue failure was a stand-in error, corrected before recording that behavioral red.

Status: WINDOWS-GREEN on both systems; review/integration is the lead’s. Two requests per OS used exactly. Source is clean and frozen at 1fdf91d72; no push or merge into phase1 was performed.

## Review locations at 1fdf91d72

- `src/renderer/src/audio/main.ts:67`
- `src/renderer/src/audio/main.ts:245`
- `src/renderer/src/audio/main.ts:433`
- `src/renderer/src/audio/output-routing.test.ts:177`
- `tests/e2e/sound-audiodrop.spec.ts:236`

## Mac clock evidence from saved samples

The omission trigger loses 531, 968 and 739 ms of AudioContext clock progress against about 9.5 s wall time in the three first attempts, across six output moves each. Retries lose 635-959 ms. The one failed-probe move loses 3-129 ms. Per-interval deficits and nearby sink-call times are saved in `logs/a25-audiodrop/baseline-clock-analysis.json`. These are clock/output interruptions while the meter remains at -3 dB and state remains running; no single sampled bad run reaches the unchanged 250 ms verdict threshold, and no physical HDMI recording is claimed.

Final Ubuntu gates (both requests): 1194 files/10410 tests passed, 32 existing skips, 0 failed; all static gates and Unicode passed. Logs final-windows-ubuntu.log and final-macos-ubuntu.log.

## Final verification (2026-11-30 12:24:30 AEDT)

- Windows [46331268080](https://github.com/Priyansh9121/drashti/actions/runs/46331268080): 19/0/0 e2e, 50/50 selected units, no retries.
- Mac [46331237395](https://github.com/Priyansh9121/drashti/actions/runs/46331237395): 57/0/0 e2e (repeat3), 50/50 selected units in each repetition, no retries.
- Local joined checks: three typechecks, eslint, Prettier, build and Unicode all passed; 8 files/50 unit tests passed.
- Both final Ubuntu gates: 1194 files/10410 tests passed, 32 existing skips, 0 failed.
- Final continuity: Windows all4 scenarios longest diagnostic run0 ms; Mac all12 at most166 ms, below the unchanged250 ms verdict. No output moves or probes on either platform. Mac observed suspended/running states in one scenario without a sink change, and some accumulated clock deficit (up to332.3 ms); do not report this as zero raw clock interruption or direct physical HDMI proof.
- The omission baseline first attempts lost531-968 ms across six moves; final omission clock deficits2.6-332.3 ms with zero moves. All original missing-output fallback tests pass.
- Machine-readable evidence: logs/a25-audiodrop/final-verification.json; source remains clean at `1fdf91d723bd0a58a44264ae2a3c726f5b22e6e9`.

Recommendation: lead review and integration of this exact checked source, followed by the owner’s original Mac/HDMI setup check. No original private recording was copied or tested.

WINDOWS-GREEN s59-a25-audiodrop 1fdf91d72: Windows a25-audiodrop-1130-114949-46982 e2e 19/0/0; Mac a25-audiodrop-1130-114949-46974 57/0/0 (repeat 3); Mac specs: tests/e2e/sound-audiodrop.spec.ts tests/e2e/sound.spec.ts tests/e2e/sound-levels.spec.ts tests/e2e/sound-everything.spec.ts tests/e2e/no-sound.spec.ts tests/e2e/sound-player-keeps-failing.spec.ts
unit=src/renderer/src/audio/output-routing.test.ts unit=src/renderer/src/audio/sounds.test.ts unit=src/renderer/src/audio/sounds-link.test.ts unit=src/renderer/src/audio/tone-chain.test.ts unit=src/renderer/src/audio/video-envelope.test.ts unit=src/renderer/src/audio/cue-start-sounds.test.ts unit=src/renderer/src/audio/link-sound.test.ts unit=src/main/audio/audio-output.test.ts

## Review corrections in progress (2026-11-30 19:40:23 AEDT)

The original frozen-head review (reports/a25-review-audiodrop.md) has two MUSTs; its no-merge verdict supersedes the earlier hand-in above until these corrections are fully checked. Local phase1 0be926329 was merged without conflict at 1de009a38. Committed red 849358f14 produces six behavioral failures and 13 passes (unit-193440.log): rejected real-context application, same-choice repair, continued recovery after a rejected probe, first-context failure, and absent held non-default choices with stable/remapped identifiers.

The correction distinguishes the applied route from an ordered target, reports the successful default fallback as missing, and retries failed application. Healthy playback retains its no-probe/no-switch behavior. Held reports retain the actual route identifier and remembered label, allowing the existing operator selector to represent the current choice and accept System default. No selector/layout/style source was changed. Focused unit-193517.log is green, 19/19; final static/build/platform evidence is pending.

Owned SHOULDs are included: actual AudioContext.sinkId is sampled/asserted, a native non-default route is preferred, native switch rejection and actual selector override have dedicated e2e cases, readiness requires audible/progressing media and native route confirmation, startup is sampled from before selection, and absent bundled FFmpeg now fails clearly instead of skipping. Default-only CI runners use an explicitly annotated generated non-default device boundary mapped to the real native virtual sink; this is not physical HDMI evidence.

The owner’s original Mac/HDMI check remains outstanding. Neither routing tests nor native virtual-device diagnostics establish that his physical dropout has been eliminated. No threshold, timeout, retry or skip was added or loosened. Exactly one extra Windows ask and one extra Mac repeat3 ask are authorized by the fixreview prompt; not yet submitted. Both will name all six original sound specs and the three operator guards, plus all eight selected audio unit files.

## Review correction local verification and platform requests

2026-11-30 20:00:44 AEDT LOCAL-GREEN clean frozen 8d736ff0d1821b93fd0443324e59c4bc134b21d3: locked checks-audiodrop-fixreview-typed ALL CLEAN (3 types/lint/format/build; 8 files/58 units), Unicode clean; own quiet locked e2e-fixreview-local-195738.log 6/0/0. Actual non-default native sinks observed; rejection has exactly1 failure, default fallback and successful second chosen application; hold selector default override passes. All4 continuity triggers actual=requested sink, no moves/probes, longest sampled bad run0 ms. Submitted ONCE each, fixreview-authorized extra1/1: Windows a25-audiodrop-1130-200016-95021 repeat1; Mac a25-audiodrop-1130-200016-95037 repeat3; identical9 full specs/8 units including operator guards. No more asks without lead. Manifest/source evidence saved in logs/a25-audiodrop/fixreview-ci-manifest.json; no source change after this freeze.


## Completed review corrections

MUST1: `playOn` returns the route actually acknowledged; ordered moves distinguish their target from their result, retry failed native application, retain the last acknowledged route if both switches reject, and avoid duplicate moves after a pending switch succeeds. Healthy playback keeps its no-probe/no-switch behavior.

MUST2: a held report retains the applied non-default device identifier and remembered label, including an identifier resolved by label. The existing real operator selector retains its matching option and accepts System default; no selector/layout/style source was changed.

SHOULDs: actual AudioContext.sinkId diagnostics and native rejection coverage; observable audible/progressing/native-route readiness with startup capture instead of500ms settling; clear missing-FFmpeg prerequisite failure with no new skip. All original assertions, thresholds, timeouts and retry settings remain intact.

Red849358f14:6 failed/13 passed before source fix; fixadf8c92db, phase1 joine05d7f87c, explicit native getter types8d736ff0d. Only claimed audio/main.ts, audio/output-routing.test.ts and sound-audiodrop.spec.ts differ from the frozen phase1 base. Final source and all first-parent commits use the configured owner identity, with no forbidden attribution.

Recommendation: lead re-review and integrate the exact checked source; then confirm the original owner Mac/HDMI setup. No private recording/content was copied or tested.

WINDOWS-GREEN s59-a25-audiodrop 8d736ff0d1821b93fd0443324e59c4bc134b21d3: Windows a25-audiodrop-1130-200016-95021 e2e 48/0/0; Mac a25-audiodrop-1130-200016-95037 144/0/0 (repeat 3); Mac specs: tests/e2e/sound-audiodrop.spec.ts tests/e2e/sound.spec.ts tests/e2e/sound-levels.spec.ts tests/e2e/sound-everything.spec.ts tests/e2e/no-sound.spec.ts tests/e2e/sound-player-keeps-failing.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts unit=src/renderer/src/audio/output-routing.test.ts unit=src/renderer/src/audio/sounds.test.ts unit=src/renderer/src/audio/sounds-link.test.ts unit=src/renderer/src/audio/tone-chain.test.ts unit=src/renderer/src/audio/video-envelope.test.ts unit=src/renderer/src/audio/cue-start-sounds.test.ts unit=src/renderer/src/audio/link-sound.test.ts unit=src/main/audio/audio-output.test.ts
