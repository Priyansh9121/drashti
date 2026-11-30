#!/bin/bash
# run.sh <release sha, 40 hex>: alpha.25 printout from the frozen release commit.
# Adapted from the alpha.24 authored recipe; no old print/provenance/results copied.
# Uses only wt/print-a25 / s59-print-a25, then preflight, locked Electron print and
# readback. Logs are release/logs/printout-a25-*.log. Never touches the kit.
set -euo pipefail
P=${NOTES_ROOT}/release/printout-a25
N=${NOTES_ROOT}
APP=${APP_ROOT}
L=$N/release/logs
sha=${1:?release sha, 40 hex}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "run.sh: give the release commit's 40-hex sha"; exit 2; }
# No "<<" placeholder left in the sheets (the quick sheet's <<PENDING: ...>> paragraphs; the lead's A, Session 60): refuse
# before anything moves, naming each file and line.
set +e; left=$(cd "$P" && grep -n -E '<<|<PENDING' sources/quick.md scripts/plan.md sources/found.md); rc=$?; set -e
if [ "$rc" = 0 ]; then printf '%s\n' "$left" | cut -c1-160 | sed 's/^/placeholder left: /'; echo "run.sh: REFUSED: fill or remove each << >> placeholder above first"; exit 1; fi
[ "$rc" = 1 ] || { echo "run.sh: REFUSED: could not read sources/quick.md, scripts/plan.md and sources/found.md (grep exit $rc)"; exit 1; }
# Validate pending freeze facts BEFORE making or moving a source worktree.
node -e 'require(process.argv[1]).validateFacts(process.argv[2])' "$P/scripts/freeze.cjs" "$sha"
mkdir -p "$L"
W=$N/wt/print-a25
if [ -d "$W" ]; then git -C "$W" checkout -q -B s59-print-a25 "$sha"; else git -C "$APP" worktree add -q -B s59-print-a25 "$W" "$sha"; fi
echo "== the source: $(git -C "$W" log -1 --format='%h %s' | cut -c1-90)"
(cd "$P/scripts" && node check.cjs --source-head="$sha") > "$L/printout-a25-preflight.log" 2>&1 || { tail -5 "$L/printout-a25-preflight.log"; echo "PREFLIGHT FAILED"; exit 1; }
grep -c '^ok ' "$L/printout-a25-preflight.log" | sed 's/^/preflight checks passed: /'
rm -f "$P/Drashti-setup-weekend.pdf"
env -u ELECTRON_RUN_AS_NODE HEAVY_WHO=lead "$N/bin/heavy" lead "the alpha.25 printout" \
  "$APP/node_modules/.bin/electron" "$P/scripts/print.cjs" --source-head="$sha" > "$L/printout-a25-print.log" 2>&1 || { tail -8 "$L/printout-a25-print.log"; echo "PRINT FAILED"; exit 1; }
[ -s "$P/Drashti-setup-weekend.pdf" ] || { echo "no PDF made"; exit 1; }
node "$P/readback.mjs" "$P/Drashti-setup-weekend.pdf" | tee "$L/printout-a25-readback.log"
shasum -a 256 "$P/Drashti-setup-weekend.pdf" | tee -a "$L/printout-a25-readback.log"
