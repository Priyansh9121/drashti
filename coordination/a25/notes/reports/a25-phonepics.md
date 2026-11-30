# alpha.25 phone screenshot recipes

2026-11-30 10:22:56 AEDT

Branch: s59-a25-phonepics. Worktree: N/wt/a25-phonepics, based on phase1 b27ef6de2. Only tests/e2e/screenshots.spec.ts changed in Git.

The two screenshot scenes now follow docs/manual/phones.md, docs/manual/simple.md and the phone specs: Pro Mode shows the live kirtan as a view and offers only the playlist’s PDF pages; Simple Mode shows LIVE, Sabha flow and Chat without controls or rows. Every existing phone API refusal stays in place.

The local-network timeout was traced without running anything: N/logs/lead/pictures-a24-run2.log reports the 240-second timeout; the saved trace in N/wt/lead-pictures-a24/test-results/screenshots-the-local-netw-371ad-ges-on-a-phone-and-a-tablet/trace.zip shows the announcement text fill never reached its form. Four announcement script/style requests received HTTP 429 when several uncached browsers loaded from one loopback address. The fixture now waits for each paired page and its fonts, then allows the existing 200-request bucket to refill at 50 requests/second before opening the next device. It also checks announcement readiness and rejects any static asset 429. No server limit or test timeout changed, and no page is retried.

The row scene used phone-gestures.ts longPress(), whose last assertion requires the removed row menu. It now holds and lifts a touch at the PDF row’s center, checks there is no menu before and after lifting, and takes the picture with page 2 confirmed live in the engine. Simple Mode’s picture checks Show/Chat/flow and absence of controls, then starts at the top of Show. The same screenshot filenames are retained; no image files were changed.

Commits:
- ca8a52245924a00bfa26ee10ec0b6f315eda2c2a: Red picture assertions, committed before the fix. Runtime red intentionally not executed because this task prohibits the loud screenshot/e2e run. Existing lead failure evidence was read instead.
- 2ee707462a3959fc832363061ebec77f355870fc: Fixture pacing and current phone steps. Entry points: screenshots.spec.ts:700 (local network) and :3114 (phone rows and Simple Mode).

Validation through N/bin/heavy as a25-phonepics:
- First pass: node, web and e2e TypeScript projects 3/3 clean; ESLint --max-warnings 0 clean; Prettier write/check clean. Log: N/logs/a25-phonepics/type-lint-format.log.
- After the trace-driven fixture correction: tsc --noEmit --composite false -p tsconfig.e2e.json clean; ESLint --max-warnings 0 clean; Prettier clean. Log: N/logs/a25-phonepics/final-e2e-type-lint-format.log.
- git diff --check clean; final worktree clean. Owner’s configured commit identity only, no coauthor trailer.
- No unit, build, e2e, screenshot or CI run was started. The lead runs the two scenes at the owner’s picture round. No new library or download.

CHANGELOG suggestion: Updated the manual’s phone-picture recipes for the current phone controls.

READY s59-a25-phonepics 2ee707462a3959fc832363061ebec77f355870fc
