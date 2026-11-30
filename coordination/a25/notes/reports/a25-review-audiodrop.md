# alpha.25 audiodrop review

Reviewed 2026-11-30 (AEDT). **Do not merge: 2 MUSTs.**

- Piece: `audiodrop`; worktree: `${NOTES_ROOT}/wt/a25-audiodrop`.
- Frozen head: `1fdf91d723bd0a58a44264ae2a3c726f5b22e6e9`.
- Local APP `phase1` at review: `0be926329aac64a56f65faed5e1e099b20efa546`; three-dot merge base: `74c3b35346829dcfa42343b12e4c030321b359a4`.
- Read the review/common instructions and their referenced rules, the audiodrop prompt, all three audiodrop reports, QA25 questions/answers, claims board, complete diff and surrounding audio/output-selection code.

## MUSTs

1. **[P1] An unsuccessful native switch can strand hall sound on the default output indefinitely.** `src/renderer/src/audio/main.ts:451` and `:474` (with the existing fallback at `:105`). A probe of HDMI can succeed, then the real `AudioContext.setSinkId(HDMI)` can reject during device renegotiation. `playOn` catches that rejection and successfully switches to `''`, but `sinkId` has already been recorded as HDMI. Every subsequent scan that lists HDMI skips both the probe and the native move, and even choosing that same output again cannot repair it. The context clock and mix meter can remain healthy on the wrong physical output, while the operator is told the chosen hall output is active. Track the route actually applied, distinguish a failed switch from an unchanged healthy route, and recheck/retry a failed application without reinstating probes on healthy playback. Add a red test where the probe succeeds but the context switch rejects.

   Confirmed with a small, synchronous source-function replay, using the real `findOutputs`/`playOn` implementations from both revisions and browser-device stand-ins. After the initial context rejection, one failed-probe device event and one successful return event, baseline native calls are `[HDMI, '', '', HDMI]` and sound returns to HDMI. This head makes only `[HDMI, '']`, remains on default and continues reporting HDMI/`chosen`. This demonstrates the regression introduced by the unchanged-route assumption; it is not a hardware recording.

2. **[P2] The hold removes the active output from the operator's selector while claiming it is chosen.** `src/renderer/src/audio/main.ts:467` and `:490`; consumer: `src/renderer/src/screens/SoundOutput.tsx:27`, `:38`, `:45`. When a non-default HDMI output disappears from enumeration, the new hold keeps its route and reports `state='chosen'`, but reports the incomplete device list. `SoundOutput` only preserves an absent selected option for `state='missing'`, so its controlled value now has no matching option. React selects the first available option, “System default,” while sound is still held on HDMI. An operator trying to override the hold by choosing that already displayed option does not change the selector's value and cannot invoke the normal choice handler that way. This also gives keyboard and screen-reader users the wrong current selection. Preserve a selectable representation of the held choice, or coordinate an explicit hold representation with the consumer. Cover a real non-default choice and an explicit operator override during the hold.

   Confirmed by passing the real held-device report through `SoundOutput`'s selection expressions and the installed React DOM `updateOptions` function: applied route/controlled value `placeholder-hdmi`, reported devices `[]`, state `chosen`, displayed option `System default`, recheck scheduled for 2000 ms. No browser or app was launched.

## SHOULDs

1. **Observe the applied route, in addition to the requested route.** `tests/e2e/sound-audiodrop.spec.ts:120`, `:187`, `:271`. The new spec prefers the virtual `default` device and reads the renderer's own `data-sinkId`; it does not assert the actual context sink. MUST-1 can therefore leave the meter loud, the clock advancing and the recorded sink correct while the hall is silent. Include actual-context sink diagnostics and focused native-switch rejection coverage. Keep the owner's original Mac/HDMI check outstanding before claiming his physical dropout is resolved: baseline CI proved route churn, not a >=250 ms silent mix; final Mac still observed a 166 ms diagnostic run and a suspended state.

2. **Replace the arbitrary readiness sleep.** `tests/e2e/sound-audiodrop.spec.ts:128`. The unconditional 500 ms “settles” wait does not establish that sound is audible and progressing after the route change, and the drop monitor starts only afterward. A slow device can still be settling when triggers begin, or a startup interruption can fall entirely outside observation. Wait for observable audio/context readiness before arming the monitor. The timed omission and continuity observation intervals test time-dependent behavior; this readiness sleep does not.

3. **Remove the new local-only skip guard.** `tests/e2e/sound-audiodrop.spec.ts:23`. With FFmpeg absent outside CI, the entire regression spec is skipped rather than reporting the missing prerequisite. The review requests no new skips. Preserve a clear prerequisite failure instead. This guard was already present in the committed red; it was not added to turn a failing CI run green, and none of the reviewed CI cases skipped.

## Verified evidence and scope

Existing runs were read directly with `gh api .../actions/jobs/<id>/logs`; no CI was started or rerun.

| Source | Windows | Mac |
| --- | --- | --- |
| Red `ef804ba7b` | [46322234588 / job 141536328233](https://github.com/Priyansh9121/drashti/actions/runs/46322234588/job/141536328233): 17 passed, 2 failed, 0 flaky; 37 selected units | [46322195926 / job 141536667806](https://github.com/Priyansh9121/drashti/actions/runs/46322195926/job/141536667806): 51 passed, 6 failed, 0 flaky, repeat 3; 37 selected units per repetition |
| Final `1fdf91d72` | [46331268080 / job 141566396414](https://github.com/Priyansh9121/drashti/actions/runs/46331268080/job/141566396414): 19/0/0; 50 selected units | [46331237395 / job 141565401558](https://github.com/Priyansh9121/drashti/actions/runs/46331237395/job/141565401558): 57/0/0, repeat 3; 50 selected units per repetition |

- Both final manifests and actual jobs held all six requested sound specs, including the changed `sound-audiodrop.spec.ts`, and all eight named unit files, including `output-routing.test.ts`. Both final native jobs had zero retry headers and zero skipped cases. Each final Ubuntu job passed 10,410 units with 32 inherited skips, plus type/lint/format/Unicode gates.
- Verified whole-tree equality between each dispatcher commit and its requested source: final Windows `725396139`, final Mac `aa92ad744` match `1fdf91d72`; red Windows `4490fd334`, red Mac `8e18333ac` match `ef804ba7b`. Final source tree: `63be1b72663fea652dc34696e40015956e489cda`.
- Red first is real: committed routing red `19fa3b8ae` has a saved 5-fail/1-pass log before the fix; stopped-clock red `175941838` has 1-fail/7-pass evidence; corrected held/prepared red `333ffd98f` has 2-fail/11-pass behavioral evidence. Platform baseline jobs ran the pinned red source and failed on both first attempts and retries; their results arrived after local fix work. The final e2e spec is byte-identical to the platform red spec. No existing assertion, timeout, threshold or retry configuration was loosened in the piece.
- The diff contains only claimed `src/renderer/src/audio/main.ts`, `src/renderer/src/audio/output-routing.test.ts` and `tests/e2e/sound-audiodrop.spec.ts`. All ten piece commits use the configured owner's author/committer identity; no forbidden attribution trailer or tool name appears in their messages.
- No layout, style, keyboard-binding or `data-show-control` move is present. Sizes 1024×645, 1280×720 and 1410×900, reduced motion and forced colours have no new geometry/style path to inspect; no new visual matrix run is claimed. MUST-2 affects the shared selector independently of size and mode. Pro/Simple use the same hidden audio routing; the existing crash/notice test covered both modes. No new hall/stage/phone/stream content or stream-audio change is introduced.
- The worktree remained clean at the requested head. This review changed no app code, made no commits and launched no app, e2e suite, heavy check or CI. Only report/claim records and review evidence were written.

Reproduction and machine-readable evidence: [source-function replay]([local-evidence-on-A]), [replay results]([local-evidence-on-A]), [source/identity audit]([local-evidence-on-A]). Fresh raw job logs are retained in this review chat's `work/a25-audiodrop-review/` directory.

REVIEW audiodrop 1fdf91d72: 2 MUSTs


## DELTA re-review — 2026-11-30 22:13:34 AEDT

**MERGE at `8d736ff0d1821b93fd0443324e59c4bc134b21d3`: both MUSTs and all three SHOULDs are closed.** This appended verdict supersedes the earlier no-merge verdict for this exact candidate. No new blocking or advisory code findings were identified in the delta.

- Re-read the review/common rules, audiodrop and fixreview prompts, all audiodrop diagnosis/progress/hand-in reports, QA25 answers and renewed claims. Reviewed `git diff phase1...8d736ff0d` and the correction delta from `1fdf91d72`, including surrounding routing and the shared selector consumer.
- Local APP `phase1` and the three-dot merge base are both `e327ffe93b1126af974ce294d71a1201181173b2`. The worktree is clean at the requested head and contains that phase1.

### Disposition of the five original findings

1. **MUST-1 — FIXED: a successful probe followed by a rejected native switch recovers.** `src/renderer/src/audio/main.ts:109`, `:256`, `:493`, `:525`. `playOn` returns the acknowledged route (or no acknowledgement); ordered moves keep their target separate from the applied sink. A successful default fallback is recorded as default with `state='missing'`, and a 500 ms recheck retries the selected output. Reselecting the same output, one subsequent failed probe, and a failure when the first context is created all recover. If both native applications reject, the last acknowledged route is retained for retry. Healthy-route scans still avoid probes and switches; queued duplicates stop after the first successful move. Committed red coverage starts at `src/renderer/src/audio/output-routing.test.ts:228`; further cases at `:253`, `:265`, `:279`, `:291`, `:458`. The real-context e2e case at `tests/e2e/sound-audiodrop.spec.ts:385` passed once on Windows and three times on Mac: each log records one injected native rejection after a successful probe, default fallback, then a successful second application to the chosen native sink.

2. **MUST-2 — FIXED: an omitted non-default output stays selectable during the hold.** `src/renderer/src/audio/main.ts:507`, `:515`. The held report now includes the applied device identifier and remembered label while reporting `chosen`. This supplies the matching option used by `src/renderer/src/screens/SoundOutput.tsx:27`, `:29`, `:49` without changing that component. The operator sees the held choice and can explicitly choose System default. `src/renderer/src/audio/output-routing.test.ts:309` covers stable and label-remapped identifiers and cancellation of the pending hold after the override. `tests/e2e/sound-audiodrop.spec.ts:410` exercises the actual operator combobox, omitted-device report, selected value and explicit default override; it passed on Windows and all three Mac repetitions.

3. **SHOULD-1 — FIXED: observe the applied native route.** `tests/e2e/sound-audiodrop.spec.ts:128`, `:245`, `:378`, `:385`. The spec prefers a real non-default native device, samples `AudioContext.sinkId` independently of the renderer dataset, asserts that native route throughout continuity observations, and covers native-switch rejection. A documented, annotated device stand-in remains available for default-only runners; the actual final Windows/Mac logs used non-default native identifiers directly. All 16 continuity observations retained actual=requested sinks, with zero probes/moves and zero measured steady-state diagnostic runs. The owner's original Mac/HDMI setup check remains outstanding in the hand-in and in this review; these virtual-device results do not establish that his physical dropout is eliminated.

4. **SHOULD-2 — FIXED: replace the arbitrary 500 ms readiness sleep.** `tests/e2e/sound-audiodrop.spec.ts:233`, `:255`. Sampling begins before output selection. Readiness requires three recent loud, positive-gain, running, unpaused/unseeking samples on the actual native sink, with both media and context clocks advancing. Startup samples and sink calls are retained separately before steady-state monitoring is armed. The unchanged 50 ms sampling and 250 ms gap limit remain. Final Mac startup diagnostics reached 202 ms; no claim of zero raw interruption is made.

5. **SHOULD-3 — FIXED: absent FFmpeg fails instead of skipping.** `tests/e2e/sound-audiodrop.spec.ts:22`. The local-only skip guard is removed. `beforeAll` throws a clear missing-bundled-FFmpeg prerequisite error; no download or library was added, and neither final native job skipped a case.

### Independently verified evidence and scope

Read the four existing job logs directly with `gh api .../actions/jobs/<id>/logs`; no job was started or rerun.

| Final request | Actual native job | E2e passed / failed / flaky | Selected audio units |
| --- | --- | --- | --- |
| Windows `a25-audiodrop-1130-200016-95021` | [46387420607 / 141748134961](https://github.com/Priyansh9121/drashti/actions/runs/46387420607/job/141748134961) | **48 / 0 / 0** | 8 files, 58 passed |
| Mac `a25-audiodrop-1130-200016-95037` | [46387741243 / 141748061714](https://github.com/Priyansh9121/drashti/actions/runs/46387741243/job/141748061714) | **144 / 0 / 0**, repeat 3 | 8 files, 58 passed in each repetition |

- Both request manifests, executed commands and passed-case lines contain all nine requested specs: the six original sound specs plus `live-sections.spec.ts`, `operator-fit.spec.ts` and `a11y-keyboard.spec.ts`. The changed audiodrop spec contributes 6 Windows / 18 Mac passes. Every Mac per-spec count is exactly three times Windows. Both runs are attempt 1, with no retry headers, flaky cases or skipped e2e cases.
- Both Ubuntu jobs (Windows request `141741155360`, Mac request `141742230743`) passed **10,443 units**, with **32 inherited skips** in two inherited skipped files; type/lint/format/Unicode gates passed. Run metadata also confirms both secret scans passed. Those inherited unit skips and unselected matrix jobs are distinct from the native test-case counts above.
- Dispatcher heads `b3af9b15c` and `e55b21772` both have whole-tree hash `c7695bb63fb509836d15174da1407cb9d567263c`, identical to the requested head. This verifies the actual CI source, including the changed specs, against the frozen candidate.
- Red first is verified for both MUSTs: `849358f14` changes only `output-routing.test.ts`; production audio source is unchanged in that commit. The saved `logs/a25-audiodrop/unit-193440.log` records **6 behavioral failures / 13 passes** before fix `adf8c92db`: four native-application failures and both held-selector identifiers. The committed red assertions remain in the final source. Additional tests cover double rejection and pending duplicate moves. Saved final local checks `checks-audiodrop-fixreview-typed.log` show all three typechecks, lint/format/build and 58 selected units passing before the CI requests.
- Only the three claimed files differ from phase1: `src/renderer/src/audio/main.ts`, `src/renderer/src/audio/output-routing.test.ts`, `tests/e2e/sound-audiodrop.spec.ts`. All 15 piece commits (five since the prior review) use the configured owner's author and committer identity; no forbidden attribution trailer or tool name appears. No test assertion was loosened, timeout raised, skip added, retry configuration changed, new readiness sleep introduced, or dependency added. `git diff --check` is clean.
- The existing native operator guards cover Pro/Simple and 1024×645, 1280×720, 1410×900. The corrected native select preserves its value for keyboard/screen-reader users through the hold; no geometry, style, focus, key binding or `data-show-control` changes occur. Reduced motion and forced colours introduce no separate routing path; no new manual visual or screen-reader run is claimed. There is no new hall/stage/phone/stream content or stream-audio change.
- This re-review changed no app code, made no commits, and ran no app, local test suite, heavy check or CI. Only the existing report, its board claim/result records and review scratch evidence were written. Fresh logs plus `ci-log-audit.json` and `source-audit.json` are retained under this chat's `work/a25-audiodrop-delta/`.

Remaining MUSTs: **0**. Remaining SHOULD findings: **0**. Follow-up: confirm the owner's original Mac/HDMI setup before declaring that physical symptom resolved.

REVIEW audiodrop 8d736ff0d: MERGE
