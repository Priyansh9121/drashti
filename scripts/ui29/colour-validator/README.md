# UI29 shared colour validator

Piece 14 owns this directory. Pieces 4, 15 and 16 consume the exact committed version; they do not fork or weaken it.

Current state: a tested reusable checkpoint against piece 4's manifest at commit
`a3cb05e1db9a27d73ac222d9bfa09f8999fcdf40`, SHA256
`c9ae8fc82591bd3d008d1e9f109a99ffb70e5aa74ebe445721e5b0b3a42fbcd2`.
All 25 math/rule/promotion/report tests pass after recorded AssertionError reds. No actual candidate or default
has been accepted. The new shared palette and variant-aware deep-shade chroma correction require piece 4's
next canonical source/manifest revision; this checkpoint deliberately rejects unpinned manifest changes.

The validator consumes piece 4's emitted version-2 JSON manifest and DRAFT candidate/catalogue input described in
`N/reports/ui29/colours/V2-PLUMBING.md`. It does not define a competing role manifest or app schema. All R1–R8
thresholds and exact pair clarifications come from BUILD-SPEC section 8 and that shared manifest. Arrangement
metadata is separate from the persisted Saral/Ek/Rekha type/density Layout setting.

Run only in an allocated slot, through the existing normal heavy queue:

```sh
HEAVY_WHO=codex-ui29-colours-a /Users/priyanshranpura/Desktop/Drashti/assister/s59-notes/bin/heavy worker ui29-validator python3 -I -B -m unittest discover -s scripts/ui29/colour-validator -p 'test_*.py' -v
```

`test_colour_math.py` includes independently published numeric anchors and reference parity. It imports only
`distinction.py` for comparison. Never import `feasibility.py`: its top level runs searches. No external library
or package installation is needed, and `-B` prevents Python bytecode files.

The owner has approved the A–H arrangement pictures. Palette generation/rendering still needs the current
canonical palette and an allocated slot. The Wallpaper picker look remains separately held; do not invent it.
Preserve Sabha flow entry points, the remembered overlay, Today action, tool-dock share and Simple Mode phone view.

## Common API

`validator.py` exposes `load_manifest`, `analyze_catalogue`, `validate_catalogue`, and `promote_catalogue`.
The common input is exactly the metadata/role contract in `V2-PLUMBING.md`. Analysis uses all `default:false`
entries plus `intendedDefaultId`; it runs every numeric/spread check. A small diagnostic pool fails R8 rather
than suppressing it. Promotion requires successful analysis, sets one intended flag, invokes piece 4's actual
`parseDraftCatalogue`, and full-checks all R1–R8 again. The input is not mutated; failed promotion emits no catalogue.

`schema_bridge.cjs` bundles the existing strict TypeScript parser in memory with the already installed esbuild
and zod dependencies. It writes no bundle, modifies no application file and installs no library. Structural
parsing and thresholds therefore remain owned by piece 4.

```sh
python3 -I -B scripts/ui29/colour-validator/validator.py analyze --input /absolute/path/DRAFT-pool.json --report /absolute/path/DRAFT-analysis.json
python3 -I -B scripts/ui29/colour-validator/validator.py promote --input /absolute/path/DRAFT-pool.json --report /absolute/path/DRAFT-promotion.json --draft-promoted-output /absolute/path/DRAFT-promoted.json
```

CPU checks/experiments run only through the allocated heavy queue. A report includes every check/role/colour,
unrounded measurements, floors/verdicts, rule counts, worst pairs, rejected IDs, CVD clipping and source hashes.
It separates numeric eligibility from promotion and installed/owner/rendered acceptance. Missing categories or
altered manifest thresholds cannot pass. Frame/cue/divider declarations are explicitly distinguished from
unperformed rendered verification. Optional separate evidence can contradict declarations and produce a failure.

The promotion orchestration tests use a labelled numerical test double solely to prove that the second full
check runs and can revoke promotion. Real schema parsing still runs. Those grey synthetic schema fixtures are
not passing palettes or numeric acceptance evidence. All actual numeric rule fixtures run the real math.
