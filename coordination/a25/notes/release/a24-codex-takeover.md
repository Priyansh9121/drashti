# alpha.24: release-lead takeover for a Codex chat (written by the Claude release lead, Sat 28 Nov 2026 ~08:2x AEDT)

Use this when Claude's weekly usage reaches 99% (the owner's rule). From then on a Codex chat is the release lead.
N = ${NOTES_ROOT}. APP = ${APP_ROOT} (the
lead's checkout, branch phase1: only the release lead edits it). Read first, all of them:
1. N/vscode/codex-common-a24-a25.md (the rules, binding).
2. /Users/priyanshranpura/Desktop/Drashti/HANDOVER.md, §2 "Release steps" (version commit, release-commit, gate push,
   gate-watch, publish.sh, kit-check) and §3 owner decisions.
3. N/questions.md from 27 Nov (every owner decision; the newest lines win) and the tail of N/lead-plan.md.

## Owner rules for this release (all in N/questions.md)
- QA24-BIG-1 + QA24-BIG-2: a BIGGER alpha.24 (the 48-item UI list, plus motion looks, security hardening and pro appearances: N/vscode/codex-a24late-common.md); FREEZE Sun 29 Nov 08:00 (was 04:00);
  gate push ~Sun 10:30; PUBLISH Sun by 17:00 at the latest (aim 16:00).
- QA24-GATE-RERUN-1: if the gate trips ONLY on video-cue-crossfade.spec.ts (the held-cue "starts within one frame of
  Go" tests) and/or video-cue-audio-queue.spec.ts:126, re-run the failed jobs ONCE. Anything else, or a second trip:
  no publish; fix, rerun in full, tell the owner.
- Owner identity only (git config user = Priyansh9121), NO Co-Authored-By line, never "Codex" in a commit, never
  force-push, never loosen a test or raise a timeout, never print secrets, never open N/private/. The gate push and
  publish.sh: tell the owner first and wait for his "go" in chat.
- Max Codex agents are allowed; Claude agents are not (usage).

## State at handover (check `git -C APP log --first-parent --oneline -15` for newer merges)
Local phase1 b9faf3519 (28 Nov 09:29), ALL CLEAN, UNPUSHED: also helpcards, keys and goquiet are in. In it: every alpha.24 piece
before 27 Nov night, signing (4th dry run green), the gate fixes lookgap / streamwarm / pdfwindow / evalimm, and 8 of
the 13 UI pieces: misc404, cuerace, middlehelp, targets, bar, depthall, topbar, motion2.

Still to merge (each: Windows green + joined Mac green + Codex review MERGE):
| piece | head | Windows | Mac | review |
|---|---|---|---|---|
| helpcards | accd16346 | 104/0/0 | macjoin6 (with keys) queued | delta re-review in a Codex chat |
| keys | 135a1cd51 | 198/0/0 | macjoin6 queued | review in a Codex chat |
| statusbar | ee92a6bee | 203/0/0 | macjoin7 queued | review in a Codex chat |
| goquiet | ee656cc35 | 123/0/0 | a22-goquiet line (6 cue specs repeat 5) queued | delta re-review in a Codex chat |
| focus | c8e324ca3 | one replacement ask authorized | none yet | earlier 2 MUSTs, fixed; re-review after green |
| liverows | its branch head | its final ask pending | none yet | review after green |
Mac results land in N/ci/results/<ask id>.txt (the ids: N/logs/lead/mac-lanes.log). DONE: success with
failOnFlakyTests means 0 flaky; read counts from the job log (`gh api --allow-escape-sequences
repos/Priyansh9121/drashti/actions/jobs/<id>/logs`, strip ANSI).

## How to merge one piece (in APP, on phase1)
1. `git -C APP status --short` empty; no merge-checks running (/private/tmp/drashti-heavy-lock holds no who.* file).
2. `git merge --no-ff --no-edit -m "Merge s59-a22-<piece> <sha> (<what it does>; Windows <counts>, Mac <counts>, review MERGE)" <sha>`.
3. A conflict in docs/design.md or README is expected (shared paragraphs): keep BOTH sides' meaning in one text.
   A conflict in code: stop and ask the owner.
4. `N/bin/merge-checks a24-<piece> $(git -C APP log -1 --format=%h HEAD^1)`: must say ALL CLEAN.
5. Identity: `git -C APP log --format='%an <%ae>|%cn <%ce>' 09d34203a..HEAD | sort -u` = the owner only.
6. After liverows: video-cue-still's two item-47 waits come out (in liverows itself; see its progress file).

## How to make a joined Mac proof (2-3 Windows-green pieces)
`N/bin/mkwt a22-macjoinN s59-a22-macjoinN` (from phase1), then in it `git merge --no-edit <sha>` one piece at a time
(docs conflicts in a scratch join: `git checkout --ours -- <file>`; it is never merged). Append ONE line to
N/ci/macq-a24.txt: `a22-macjoinN|a22-macjoinN|<the pieces' Mac specs, de-duplicated> unit=<file> ...`. NEVER write
`unit=-` (it stops the line). The lane feeder (mac-lanes, pid in N/logs/lead/) asks it.

## Then the release (HANDOVER.md §2 has the commands)
- ~Sat 19:00: the VERSION COMMIT (package.json 1.0.0-alpha.24 + the four docs' version lines; copy alpha.23's "Set the
  release version" commit). The pictures show the version, so it comes before the picture round.
- ~Sat 20:00-22:00: the picture round (a25 items 14 + 44): ONE loud screenshots run on Windows + Mac (lead 2's plan:
  N/a21/lead2-big-a24.md piece 14; N/reports/a24-*-pictures* if any). The kit printout's page count changes.
- ~Sat 22:00: joined run 3, every spec on Windows + Mac on phase1 (the method: N/reports/a24-joined-run2.md).
- Sun 04:00 FREEZE. Then: the docs touch (N/release/a24-docs-todo.md, every item), the CHANGELOG from
  N/release/a24-changelog-v3.md plus lines for the 48-item list pieces, cuerace, goquiet, pdfwindow, the gate fixes
  (<= 4,000 characters; scripts/release-notes.mjs; drop words, never pieces' facts); re-date the heading to the push day.
- The final DRY RUN: first `git -C APP merge --no-edit 28ecab473` (release-dry-run's head; its tree equals phase1's own,
  checked 27 Nov), then `N/bin/dry-run-push $(git -C APP rev-parse HEAD)` and watch it green (signed Mac builds).
- `RELEASE_VER=1.0.0-alpha.24 N/bin/release-commit "<words>"`, then the owner's go, then `git -C APP push origin
  phase1` = the gate. `N/bin/gate-watch <run id> 1`. Green with 0 flaky (or the one QA24-GATE-RERUN-1 re-run): the
  owner's go, then `N/bin/publish.sh <full sha>`, watch the Release run, then `N/bin/kit-check.sh v1.0.0-alpha.24`,
  the kit swap (copy kit-swap-a23.sh to a24 as before), N/release/a24-after-publish-steps.md, and the log.
- alpha.25 notes: N/release/a25-release-lead-notes.md and N/reports/a25-ui-list.md.

## Update 13:19 28 Nov
- Codex: ONLY 2 more chats (owner). Chat 1: statusbar 2 MUSTs (N/reports/a24-review-statusbar.md end) else statusbar -> alpha.25. Chat 2: picture round after the version commit.
- motionpanels -> alpha.25. Merge after Mac green: secnet f2b4ba64e (review MERGE), focus 959dc289e (review MERGE). motionui, motionlooks, liverows: only if green + reviewed, else alpha.25.
- Local phase1 4637f67e8 ALL CLEAN (10,244 unit tests).
- 13:34: Codex chats now motionlooks + liverows; statusbar MUSTs take the next free slot, then the picture round.
- 14:13: secnet + focus MERGED; local phase1 1d72e7955 ALL CLEAN. motionui: test-only fix 5832663e1 re-proving (Windows a22-motionui-1128-141029-71166 + Mac line, repeat 5); motionlooks Mac a22-motionlooks-1128-134215-59241 pending (review MERGE).
- 16:12: phase1 bb0994c07 ALL CLEAN (+ motionui, motionlooks). Left: statusbar 34f439e23 (review MERGE; Mac a22-statusbar-1128-155921-82626), liverows (MUST fixes in a Codex chat; QA24-LIVEROWS-1: stage 1 ships if MUST-1 is late; then Mac + delta review). Then version commit, picture round, joined run 3.
- 17:13: phase1 1a628c7a7 ALL CLEAN (+ statusbar). Left: liverows (chat A; QA24-LIVEROWS-1), motionpanels (chat B; QA24-BIG-3: green by Sun 02:00 else a25). PUBLISH BY SUN 14:00 (owner). golive + studiofonts stay out.
