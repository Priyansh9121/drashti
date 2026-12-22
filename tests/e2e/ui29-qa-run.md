# Alpha.29 parity QA

Run the real integrated app, with its own new Black and White entries for all eight arrangements. The suite registers 64 matrix cases (eight arrangements × Black/White × two sizes × Pro/Simple), checking all three retained Saral/Ek/Rekha densities in each. The 32 flow cases additionally exercise both modes, open/Close/Esc, the existing Library overlay, both remembered states across real restarts, unchanged live engine state, pinned controls and the exact 96px read-list / 192px PDF-frame floors. Pro column minima follow the Main final BUILD-SPEC1a ruling of14Dec12:4x:513px in every arrangement except D549px, with the54px header in all8. The earlier523px B/C/F mock figure is superseded. All96/192 visible reading floors and pinned content sizes stay exact. Simple keeps the alpha.28 layout and eligibility.

The components already merged here are checked sources, not an assembled app or a palette substitute. Do not run this against a tip whose App still mounts the legacy layout. No screenshot, video, trace, new picture or profile cleanup is part of this runner. Profiles and logs remain for inspection. The standard launch fixture sweeps older passed profiles, so this QA runner uses the existing access stand-in with a test-local Electron launch and preserves profiles. It checks quit codes/signals. Existing production security and access rules are unchanged.

## Integration handoff

Set `UI29_QA_HANDOFF` to a JSON file supplied from the actual integration/checker results. Paths below are relative to that file, or absolute. The loader verifies candidate ancestry, catalogue and sole-checker receipt hashes, exactly eight different arrangement sources, each source's own Black/dark and White/light entries, and every selected role's actual computed CSS value. `fullRulesPassed: true` is the integration lead's attestation for the pinned sole-checker receipt, not a second colour checker. No catalogue/default policy or schema is recreated in QA.

The handoff has these fields:

- `version`: 1.
- `candidate`: the full 40-character actual integrated commit, merged in the QA checkout before the app is built.
- `catalogues`: eight objects, one for each canonical arrangement. Each has `arrangement`, `file`, `sha256`, and `checkerReceipt: { file, sha256, fullRulesPassed }`. Each hash is SHA256 of the exact file bytes; the attestation must be true. Catalogue entries are read from their actual `combinations` array.
- `recipesFile`: a JSON array of reviewed row-to-journey mappings, described below.

Run through the shared heavy launcher, from the checkout containing that candidate and this QA commit:

```sh
node_modules/.bin/playwright test --config tests/ui29-qa.playwright.config.ts
```

The task's normal heavy/lane rules still apply. Listing cases uses the same command with `--list`; it does not launch the app. Actual app runs use the existing 90-second test/20-second expect settings unchanged, one worker and zero retries. Missing data or feature evidence fails; nothing is skipped or passed as an empty fixture. There are no automatic reruns. A hover/tooltip failure records the Mac cursor location when available; it is not attributed to the product without examining that evidence. Recheck on the next real code change.

## Every alpha.28 row needs executed evidence

`ui29-parity-baseline.json` is the immutable source/evidence projection of all 3,504 IDs from QA's PARITY-28.md, pinned to d516cc4d0a39c50de81651aee58fbd55379af1d5, less five: P1533, P1534 and P2409 to P2411, **Phones and tablets may add files** and **Share with Phones and Tablets** with its mark, taken out of the window in alpha.31. It does not label any row as passed. The full central inventory remains authoritative for arrangement destinations. All original feature/mode/role/device restrictions still apply; for example, a Pro-only row in Simple needs a real guard assertion, never a new Pro feature.

The built-in journeys cover all ten original Pro tool names and actual bodies (including the original More path), single chosen-tool region/bar and unobscured name/Calendar in320 planned arrangement/colour/size states; binding Header placement/actions, 29 original native-menu rows (expanding all seven Tools values and retaining Pro-only guards), the actual bottom/Wallpaper actions and original audio A/B/media-information path. Each additional recipe contains:

```json
{
  "id": "a concrete feature journey",
  "mode": "pro",
  "rows": ["P1732"],
  "steps": [
    { "action": "click", "selector": "[data-testid='open-stream']" },
    { "action": "visible", "selector": "[role='dialog']" },
    { "action": "text", "selector": "[role='dialog']", "text": "Stream" },
    { "action": "press", "selector": "[role='dialog']", "key": "Escape" }
  ]
}
```

This is a format example, not an executed receipt. Supported steps are click, press, fill, visible, count, text, attribute, native menu activation (`menu`/`id`) and native `menu-state` (`id`, `visible`, `enabled`). Steps use real current entry points and retain the original behavior assertions. Computed families need every eligible value. A locator assertion must actually run; a recipe with only setup/actions is rejected. Unknown IDs, wrong-mode-only evidence and unmapped rows fail the completeness gate. A shared journey may cover several related rows only when its assertions prove each retained contract.

Each matrix result attaches `parity-row-evidence.json` with executed journeys and uncovered IDs. It never converts a source mapping, static registry, renamed locator or absent family into runtime PASS. The initial source inventory has unresolved mappings, so a final all-feature PASS is intentionally impossible until those routes and assertions are supplied and executed. Do not remove this gate to make the new geometry cases green.

## Verification scope

Pure QA guard tests run under `tests/ui29-qa.vitest.config.ts`. Component checks run the existing piece-owned tests against the checked component sources. Neither is physical fit, real keyboard interaction, colour contrast or full feature parity. Those verdicts require the real App/catalogue run above. Existing alpha.28 e2e assertions and their files remain unchanged.
