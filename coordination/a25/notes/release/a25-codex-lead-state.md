# alpha.25 release lead state

Authoritative checkpoint: 2026-11-30 22:24:14 AEDT. Dated history is preserved in N/lead-plan.md. N=${NOTES_ROOT}; APP=${APP_ROOT}.

## Authority, dates and owner workflow

- QA25-LEAD-2: this Codex chat is the RELEASE LEAD; prior deputy/Claude-lead text is superseded. Owner requests separate worker chats, no subagents.
- QA25-DATE-1 supersedes earlier no-deadlines: alpha.25 published before19:00 AEDT Tue1Dec2026; every piece Windows AND Mac green by08:00 or alpha.26. Merges until10:00, every-spec joined Windows/Mac10:00-12:00, freeze12:00, docs/CHANGELOG/version/dry run then gate. Alpha.26 before15:00 Sun6Dec.
- NEVER push phase1/main/tags or publish without the owner's new typed go for alpha.25. No such go has been requested/given. Final concrete ready gate SHA first; separate publish go after gate0failed/0flaky. No alpha.24 rerun exception transfers.
- For each piece: frozen exact head, independent review MERGE, exact Windows/Mac job-log manifests/counts0failed/0flaky, owner identity/no co-author/tool attribution, --no-ff merge, full bin/merge-checks from APP against that merge's FIRST PARENT ALL CLEAN, dated records. New code conflict: stop/ask owner. Docs keep both meanings.
- HOW TO WORK WITH OWNER: after EVERY pasted result say plainly what it is, verdict, action taken and next exact one-line prompt(s) in separate code blocks. Write prompts yourself. Owner explicitly authorized starting sessions directly; available create_thread used. Keep about10chats busy; never duplicate an active worktree. Keep short status table.
- QA25-AUDIODROP-HW-1: owner exactly "i will check after 25 publisj". Mac/HDMI hardware confirmation is AFTER publish; CI does not prove his physical symptom eliminated.

## APP integration

- Published alpha.24 base b27ef6de20933ca83dc523df589eae7a6f1e4aa3.
- Earlier lead merged phonepics74c3b3534, editfocus162a1c2a0, folderlist0be926329, liverows2de98fcdd1, flowscrolle327ffe93; all full checks clean.
- Audiodrop8d736ff0d MERGE, Windows48/0/0 + Mac144/0/0r3 -> merge8c54d7483e310fbdbcb117cbbf8e20fa1b055d04; first parente327ffe93. ALL CLEAN10457units/18inheritedskips +3types/lint/format/build.
- Loglines43e848cc5 MERGE69/0/0each -> merge9c1ba6dd00ad8dc3f495da789c302c11ed60a990; first parent8c54d7483. ALL CLEAN10466units/18inheritedskips +3types/lint/format/build. Test-only owner-authorized visible-overlap reader correction.
- CURRENT phase1 bedea9730f3b94f65d35b928f856f212e55f1758 = ui1source80adaeffc MERGE203/0/0each, first parent9c1ba6dd0. Item34 splitter + INACTIVE Depth preparation only. Intentional uncommitted lead-owned README.md/docs/operator-guide.md/docs/design.md split-only words being formatted under lock, then docs commit, then REQUIRED bin/merge-checks a25-ui1 9c1ba6dd00ad8dc3f495da789c302c11ed60a990. Do not falsely mark current ui1 integration clean yet.
- Ui1 Depth2/19/49/50/53 remains OPEN. Native palette/White/ring/corners/service/schema/UI and GPU/layer acceptance must land with coordinated livelooks implementation; exact proposal logs/a25-ui1/depth-css-proposal.patch and reports/a25-ui1.md.

## Current pieces

| Piece | Head/stage | Required next |
|---|---|---|
| phonepics/editfocus/folderlist/liverows2/flowscroll | merged/ALL CLEAN | final joined-tree checks |
| audiodrop | merged/ALL CLEAN | owner original HDMI check after publish |
| loglines | merged/ALL CLEAN | final joined-tree checks |
| ui1 item34 | source merged; docs+checks pending | finish lead integration |
| motionpanels |1088cbfd11b2efcc623a5cda98908346a03907b0; final pair46407120233/46407175830 running | frozen-source delta review and W1/M3 result; merge before livelooks |
| livelooks/Depth |21789995726b7104339373b2e7f632fdc7dec2c3 BLOCKED on motionpanels | after base merge resume exact red-first join/fix; authorized W1/M2 pair UNUSED |
| ui2 |cada795d52e31c1975220ff54c92852b84421f8a; W173/0/0, Macjob141756586680r3 pending | delta review closes forced-colour MUST+diagnostic SHOULD; final Mac |
| ui3 |existing a25-ui3 builder active | minimal owner-approved Go/help fixes, prove/review |
| caprealc |e327ffe93 prior W53/0/0/M105/0/1 | one separate bounded numeric Mac diagnostic authorized; causal red-first fix before reserved W/Mrepeat2 final pair |
| x86/crossfade |x868560a4b88; merge-in-progress was blocked; fadea722f5b76 | owner QA25-X86-CONFLICT-1 authorizes builder resolve six named x86 code+2docs conflicts; new conflicts stop; both shipping HELD QA23-FADE-8/9 |
| wifiqr |new builder started | own helpers/UI/IPC/preload/manual-phones; main/index hook waits livelooks claim; no real credentials |
| capspeed/halldrop |already shipped; refresh green12/12 and58/58 | no merge;0.5s latency remains unmeasured |
| relayplan |plan complete; Q1/Q6 answered | other relay account/deployment/permissions choices remain held; no relay implementation in wifiqr |
| releaseprep |new worker active | NEW a25 kit scripts/printout source copies/docs/changelog candidate/joined manifest generator; no APP/kit/CI mutations |

## Worker chats and prompt queue

Owner confirmed3existing workers(ui2/ui3/motionpanels). Lead started6newuser-owned chats, all confirmed ACTIVE =9workers+lead. No manual duplicate pastes needed for those six.

| Worker | Chat ID | Prompt under N/vscode |
|---|---|---|
| existing ui2 |01a22ba1-7862-7250-b52d-5d696b6a5cfa |codex-a25-fixreview.md (ui2) |
| existing ui3 |01a22c27-ace4-7020-9c22-61c6dc6f3e24 |codex-a25-ui3.md |
| existing motionpanels |01a22c25-fa5a-71d0-a965-45b3c07238a0 |codex-a25-continue.md (motionpanels) |
| wifiqr |01a22c2e-f8d0-77c3-beae-e1732786cf8e |codex-a25-wifiqr.md |
| caprealc diagnosis |01a22c2e-f949-7413-884e-5534fd4739f1 |codex-a25-caprealc-diagnose.md |
| x86 conflict successor |01a22c2e-fa04-7240-a117-19efb82bcf1a |codex-a25-x86fade.md (last owner-authorized addendum) |
| motionpanels delta review |01a22c2f-b2a3-7822-a6b9-da00911ebae0 |codex-a25-review-motionpanels-delta.md |
| ui2 delta review |01a22c2f-b36d-7be2-b4e6-34250c149dca |codex-a25-review-ui2-delta.md |
| releaseprep |01a22c2f-b455-7770-a481-d933df1b7e67 |codex-a25-releaseprep.md |

Next free slot: livelooks continuation AFTER motionpanels merged. Do not launch a second owner of any active worktree. Reviews may return CODE-REVIEW-COMPLETE/CI-PENDING; that is not a MERGE readiness verdict. Lead resumes exact-log certification once final proofs arrive.

## Claims, CI and remaining integration

- ci-dispatch5716 and mac-lanes5720 alive. Mac feeder limit2; CI max-running12. Existing direct builder Mac requests also count toward capacity. Caprealc worker told to prepare/check exact candidate/manifest but await lead slot reservation before its already-authorized diagnostic; ui2+motionpanels occupy2Mac slots now. No new owner permission needed for that reservation.
- README/admin shared words remain lead-owned. Lead has current ui1 split-only README/operator/design claims; liverows2 docs claim finished on integration. Wifiqr may edit released IPC/preload/manual-phones; src/main/index.ts remains livelooks-owned. Wifiqr supplies a minimal hook proposal until coordinated release.
- Integrate all approved implemented features' exact proposed docs sentences before final checks/freeze. Do not publish unimplemented Depth or live-appearance claims. Ui1 exact proposals:reports/a25-ui1.md; others in their own reports.
- Releaseprep only NEW bin/kit-swap-a25.sh,bin/plan-edit-a25.py,release/printout-a25 authored copies,release/kit-a25 draft and own notes/scripts; existing bin/APP/realPLAN/kit left untouched. Review all before executing. No final PDF/provenance claimed yet.
- Version commit AFTER freeze preparation: copy829b8a188 approach (package+fourguides+CHANGELOG<=4000chars), release-notes test; final dry-run-push (scratch branch only, authorized preparation), RELEASE_VER=1.0.0-alpha.25 bin/release-commit, owner gate go, gate-watch,0failed/0flaky, owner publish go,publish.sh,kit-check,PDF verify/kit swap/PLAN update.

- 2026-11-30 22:28:36 AEDT RELEASE LEAD: ui1 split-only README/operator/design wording formatted under heavy lock and committed asdd92a0e6f61ec4852a77fae8feae80f08596c13f (owner identity). Source merge bedea9730; first parent9c1ba6dd00ad8dc3f495da789c302c11ed60a990. APP clean. REQUIRED NEXT: merge-checks a25-ui1 against that first parent, including all source+docs. No Depth activation or push/publish.

- 2026-11-30 22:29:47 AEDT: QA25-CHAT-LIMIT-1 owner exactly "keep only 6 chats, no subagents." Interpreted conservatively as SIX TOTAL: this lead +5workers. Retain ui2/ui3/motionpanels/wifiqr/caprealc. STOP requested for both successor certification chats, releaseprep, and held x86/crossfade; preserve all work and CI, no replacement/new chat until a slot is free. Lead assumes certification and release preparation. No subagents have been spawned.

- 2026-11-30 22:36:49 AEDT RELEASE LEAD: UI1 integration COMPLETE, current clean phase1dd92a0e6f61ec4852a77fae8feae80f08596c13f; source merge bedea9730+split-only docs dd92a0e6f. merge-checks a25-ui1 vs9c1ba6dd0 ALL CLEAN:3types/eslint/Prettier/build0,1202files/10553tests passed/18inherited skips. Future Depth2/19/49/50/53 still OPEN. No push/publish.
