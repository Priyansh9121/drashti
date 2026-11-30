# Codex prompt: a25-editfocus (a gate flake). Paste the line below the ---.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N = ${NOTES_ROOT}).
THE FLAKE (alpha.24 gate 3, run 46223824996, Windows Black part 1, passed on retry): tests/e2e/edit-video-parts.spec.ts:130:
after "Add a part" (part 9), focus stayed on "Add a part" instead of moving to "Part 9 start". Find the race (focus moved
before the new part's field exists? the focus keeper of alpha.24's focus piece?), red first (a deterministic repro, e.g. a
held render), fix in the product if the app can lose that focus, else in the test without loosening it. Asks: Windows
edit-video-parts + focus-keeper + focus-review (repeat 5), Mac the same (repeat 3). End with the DONE line.
