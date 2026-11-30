# Codex prompt: a25-halldrop (tell the operator when the hall drops a video; phone zoom on turned pages). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25 (an Electron app for a mandir hall's screens).

FIRST read ${NOTES_ROOT}/vscode/codex-common-a24-a25.md (the rules) and
everything it names. N = ${NOTES_ROOT}.

ALPHA.25 RULES: build and check ON THIS MAC ONLY; NO ci-ask until the lead says alpha.24 is published.

YOUR WORKTREE: N/wt/a22-a25halldrop, branch s59-a22-a25halldrop, from phase1 09d34203a. who: a22-a25halldrop.
Progress: N/reports/a25-halldrop-progress.md.

ITEM 1 (from the owner's Intel Mac report, N/reports/a22-intel-video.md; alpha23-plan.md's "Next release, video on the
hall" line): when the hall reports "no first frame", "slow start" or "cannot play", Main silently takes the video off
the hall (src/main/index.ts, search for those reasons) while LIVE keeps showing it. Tell the operator why, plainly, in
the status line (and LIVE should not claim the video is up). Red first: a unit test of the reason-to-words mapping and
an e2e spec through the existing test seam that makes the hall refuse a video. It changes the operator window's
status line, so its CI later includes live-sections, operator-fit and a11y-keyboard.

ITEM 2 (a22-review-x95; alpha23-plan.md "Next release, small"): the phone's zoom frames on turned PDF pages ignore
the page's 90° rotation. Red first.

CHECKS: `HEAVY_WHO=a22-a25halldrop N/bin/checks a25halldrop <folders>` ALL CLEAN.

DONE for now: last line "a25-halldrop LOCAL-READY <sha>; CI waits for alpha.24's publish". Tell the owner the same line.
