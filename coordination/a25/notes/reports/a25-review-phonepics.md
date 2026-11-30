# alpha.25 review: phonepics

2026-11-30 10:28:27 AEDT; frozen head 2ee707462a3959fc832363061ebec77f355870fc.

MERGE. No blocking findings. Reviewed phase1...HEAD, surrounding phone UI/helper/server code, manual and actual static logs.

- Only tests/e2e/screenshots.spec.ts changes. The scenes match the current phone rule: Pro shows live content as a view and offers only PDF/PowerPoint rows; Simple shows Show/flow/Chat without controls. Selected playlist, exact page counts and engine page identity are checked before pictures.
- The old longPress helper required the removed menu, contradicting the next assertion. Its replacement preserves the 800 ms gesture at the row center and checks no menu before/after lift. Existing API refusal checks remain.
- The saved historical timeout trace shows static-asset 429 responses. Fixture readiness/fonts and refill pacing respect the unchanged 50/s, 200-burst address bucket. No server limit, timeout, verdict, skip or retry was loosened. Static 429s now fail explicitly.
- Actual logs: node/web/e2e typechecks 3/3, ESLint and Prettier exit 0; final changed-e2e check also exit 0. diff --check and worktree clean. Both commits use the configured owner's identity; no co-author or agent/skip message.
- Task-specific scope forbids picture/e2e/CI runs. No runtime green is claimed; the two scenes still require the owner's hands-off picture round when scheduled. No image assets changed. Red assertion commit ca8a52245 precedes fix 2ee707462; runtime red was intentionally not run under that explicit scope.

REVIEW phonepics 2ee707462a3959fc832363061ebec77f355870fc: MERGE
