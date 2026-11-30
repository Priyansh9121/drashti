# Codex prompt: a25-x86fade (x86's Mac lip sync first, then the crossfade stack, both on the NEW history). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25 (an Electron app for a mandir hall's screens; "x86" = the stream's
separate sound window; the crossfade = videos fading into each other).

FIRST read ${NOTES_ROOT}/vscode/codex-common-a24-a25.md (the rules) and
everything it names. N = ${NOTES_ROOT}.

ALPHA.25 RULES: build and check ON THIS MAC ONLY; NO ci-ask or perf-ask until the lead says alpha.24 is published.

YOUR TWO WORKTREES (the lead made both from GitHub's REWRITTEN copies; NEVER use the local s59-a22-x86sync,
s59-a22-fade* or s59-x86-stream-sound branches: they are pre-rewrite history):
- N/wt/a22-a25x86, branch s59-a22-a25x86, from origin/s59-a22-x86sync c7af1cc1f (79 own commits, 886 behind phase1).
  who: a22-a25x86.
- N/wt/a22-a25fade, branch s59-a22-a25fade, from origin/s59-a22-fade ae594b3de (73 own, 886 behind). who:
  a22-a25fade. The rest of the stack is on GitHub, rewritten: origin/s59-a22-fade-tests 7143846e1,
  origin/s59-a22-fade-picture a19073020, origin/s59-a22-fade-pictureb ac8b4fcdf (merge from these shas only).
Progress: N/reports/a25-x86fade-progress.md.

READ: N/reports/x86.md, a22-x86sync.md, a22-review-x86.md, a22-review-x86sync.md, a22-fade.md, a22-fade2.md,
a22-fade-picture.md, a22-review-fade*.md, a22-fadeprep.md, a22-fadeskip.md, and N/questions.md's QA23-FADE-* lines.
The owner HELD both for this release (QA23-FADE-8): FIRST fix the Mac stream's lip sync with x86's separate sound
window (a 300-440 ms spread on the Mac vs 40-70 ms with one page; Windows steady); THEN the crossfade stack, with its
strict tests. The owner judges the crossfade's B/C choice himself later.

DO:
1. In a22-a25x86: `git merge 09d34203a`; resolve; checks. Find the Mac lip-sync cause from the code and the kept
   evidence in the reports (no runs on CI yet); fix red first.
2. In a22-a25fade: `git merge 09d34203a`, then merge fade-tests, fade-picture (and say whether pictureb belongs, from
   the notes), each from its GitHub sha; resolve; checks. Make S6's set-up sturdier on the slow Mac VM (the notes).
3. Keep both branches separate; the crossfade may need x86's fix: if so, merge s59-a22-a25x86 into a25fade, never the
   other way.

CHECKS: `HEAVY_WHO=<who> N/bin/checks <name> <folders>` in each worktree, ALL CLEAN.

DONE for now: last line "a25-x86fade LOCAL-READY x86 <sha>, fade <sha>; CI waits for alpha.24's publish". Tell the
owner the same line.

## 30 Nov alpha.25 lead resume instructions

These replace the older local-only wait, completed setup steps and LOCAL-READY hand-in above. Read
N/vscode/codex-a25-common.md too; use the EXISTING worktrees and who names above, never make duplicate ones.

- alpha.24 IS PUBLISHED (main and phase1 b27ef6de2). CI is open. The alpha.25 owner says "no deadlines"
  (QA25-SCHEDULE-1); no freeze is scheduled. Hall-audio a25-audiodrop remains the first priority.
- Read ALL of N/reports/a25-x86fade-progress.md before changing anything. Audited 30 Nov: x86 =
  8560a4b88, fade = a722f5b76, both clean, both on the rewritten history, neither in phase1. The lip-sync
  cause and StreamPictureClock fix already exist; S6's setup correction is on x86 only. Do not redo them.
- First read N/a21/a25-board.md and claim only your own files. Merge the CURRENT local phase1 into each
  existing worktree. If a CODE conflict occurs, stop, report the paths and ask the owner; do not guess a
  resolution or touch another builder's worktree. Explain a docs-only conflict without dropping either meaning.
- In fade, merge the current s59-a22-a25x86 so S6's setup reaches it. Lead 2 already chose fadeprep A at
  26 Nov 23:24 (N/questions.md): merge the REWRITTEN 0fa020703 after x86, keeping the stack held. Do not
  merge the pre-rewrite local fade branches or add fadecopies 6215ed2a8 without a separate supported decision.
  Read the named fadeprep/fadeskip reports and owner QA23-FADE-8/9 and QFP-1 before this merge.
- Run required checks through the heavy lock, unicode-check and diff whitespace. Never loosen a verdict,
  raise a timeout, add a retry/skip, download anything or introduce a library. No perf/soak/loud/local e2e.
- Prove x86 first: the progress file's Windows spec/unit manifest, then the Mac S6 manifest at repeat=2
  keep=1. Mac proofs go through the lead's queue N/ci/macq-a24.txt with the existing who and worktree,
  real unit=<file> arguments, never unit=-; leave the committed head clean and frozen until the ask lands.
  At most TWO Windows and TWO Mac asks per worktree; a failed/flaky proof requires a cause/fix, never a
  rerun into green. The shared Mac lane limit is two.
- Then prove fade's combined stack on both systems using the strict fadeprep manifest plus live-sections,
  operator-fit and a11y-keyboard. Preserve every existing cost/lip-sync/picture bound; no gate exception is
  transferred from alpha.24. Record exact request IDs, tested shas and counts from actual job logs.
- Keep progress dated using date. Hand in each exact tested head as WINDOWS-GREEN (or BLOCKED with cause,
  evidence and a recommendation). Explicitly state that x86/crossfade remain HELD: QA23-FADE-8/9 requires
  the owner's own shipping decision after green CI and review. This prompt authorizes proof work, not
  merging the held stack into phase1, pushing phase1/main/tags or publishing.


## Release lead continuation 2026-11-30 22:17:43 AEDT — owner-authorized conflict resolution

The owner answered exactly: "Authorize the x86 builder to resolve them (Recommended)". This explicitly authorizes THIS existing x86 builder to resolve the six reported code conflicts in its own a22-a25x86 worktree: src/main/index.ts; src/main/stream/program-window.ts; src/renderer/src/program/sound.ts; src/renderer/src/render/BackgroundMedia.tsx; src/renderer/src/render/playback.test.ts; src/renderer/src/render/playback.ts. It also may reconcile the two reported docs conflicts (README.md and docs/api.md), retaining both meanings in the current documentation structure. These are only the already-reported conflicts from merging phase1 e327ffe93. Read the full progress and conflict stages before editing; preserve x86's StreamPictureClock/S6 correction and all current phase1 show/audio/recovery safeguards. Do not take an entire side of a code file blindly; record each resolution and its regression coverage. Existing current-builder claims outside this worktree still hold. A new code conflict outside these six still requires an owner direction.

Continue checks/proofs from this original prompt after resolving/committing the merge using the configured owner identity. No new library/download, test loosening, skip/retry, raised timeout, perf/soak/loud/local e2e, or force action. Existing ask budgets and exact manifest requirements remain. Both x86/crossfade remain HELD under QA23-FADE-8/9: this authorization is for integration/proof, NOT shipping or phase1 merge. QA25-DATE-1 supersedes old no-deadlines text: Windows AND Mac green by 08:00 AEDT Tue 1 Dec or alpha.26; alpha.25 publication before19:00, freeze12:00.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
