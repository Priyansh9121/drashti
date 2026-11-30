# alpha.25 review: folderlist

2026-11-30 12:04:23 AEDT

Frozen head: d330c49a525917f320aaf503c682c7e270ed046f

MERGE.

Reviewed the database transaction, durable folder-to-child identity, existing child adoption, converted-media canonical identities, invalid-batch rollback and rename/deletion/restore paths. Later additions reuse the recorded child, duplicate-only additions do not add rows, and invalid batches roll back child creation and items together. Existing folder confirmation/deletion remains in use.

Reviewed operator-only IPC registration/policy and strict arguments, bounded Simple folder/import-kind authorization, renderer drop/menu import paths, destination capture while imports run, error reporting, selection/opening and Undo of only returned new IDs. Existing import delivery catches placement errors and offers the existing retry notice. The child remains reusable after an Undo, as documented. New capability is not exposed to phone or output pages.

Red 38664d23b/ab75d9b11 precedes fix 94b6e13e3; saved locked evidence records 20 expected unit failures and both new Pro/Simple e2e cases red at the missing-child assertion. New real-DB tests cover identity/reload/rename, nesting, duplicates/conversions, invalid transactions, Undo and delete/restore. Renderer tests cover captured destination and errors. Both new platform cases exercise real drops, Pro library drag, keyboard/menu imports, rename, Undo and delete confirmation. README, manual, admin guide and API explain the new behavior.

Fresh GitHub verification: Windows run 46323825425/job 141541804580 and Mac run 46323789446/job 141541592521 each 59 passed, zero failure/flaky/skip/retry markers; selected units 84 per platform. All nine requested specs include mandatory live-sections/operator-fit/a11y-keyboard. Ubuntu and secret scans succeeded. Both dispatcher wrapper parents equal the frozen head and trees match exactly. Raw logs and verification JSON are in the lead workspace work/review-ci/.

No existing test assertion, timeout, retry, skip, permission rule or library weakened. Worktree and diff whitespace clean, configured owner identities only, commit messages clean. No blocking findings.

REVIEW folderlist d330c49a525917f320aaf503c682c7e270ed046f: MERGE
