#!/bin/bash
# The kit for alpha.25 (a copy of kit-swap-a24.sh prepared 30 Nov 2026 for the release lead), the lead's kit step after the
# Release publish and the read-only checks (N/bin/kit-check.sh v1.0.0-alpha.25, its log in
# N/release/logs/kit-check-a25.log), and after alpha.24's own kit step (published 29 Nov; verify its kit step first). In this
# order:
#  1. REFUSES unless alpha.25 is published and checked: kit-check-a25.log says "all checks passed" with the manifest and
#     both Mac apps at 1.0.0-alpha.25; GitHub's release v1.0.0-alpha.25 is published (not a draft or a pre-release) and
#     the Latest; its tag and main are the release commit given; the downloads are there. It reads nothing in the kit
#     before these pass.
#  2. Checks the printout (its sha256 as given, made from the release commit), the README draft (the alpha.25 kit text
#     with the 11 placeholders once each, and its page map the same as the printout's own: new in Session 59, as the
#     map is written from a trial print), and that the kit still holds alpha.24's files.
#  3. STAGES the new README.txt (the draft filled with the release's numbers) and session-21-prompt.md (item 3: twenty-seven
#     releases, alpha.25 the Latest, alpha.25 from <from when>) in a new folder under N/release, before anything moves;
#     README lines <= 100. With --dry it stops here: it prints what would change and moves nothing.
#  4. Swaps: alpha.24's three installers, installers/SHA256SUMS.txt, Drashti-setup-weekend.pdf, README.txt and
#     session-21-prompt.md to ~/.Trash/drashti-kit-alpha24-<date> (a new folder; refuses if it exists); alpha.25's
#     installers MOVED in from the checked download (a rename, no second copy) and SHA256SUMS.txt copied, each checked
#     in place; the printout copied in and checked; the staged README.txt and session-21-prompt.md copied in.
# KEPT AS THEY ARE, never read, moved or copied: opening-pack/ (the owner's rule: private; Session 57 found its 17 files
# matching the owner's pack), Placeholder-deck-for-the-setup-test.pptx, audit/ (a NOTE if tools/audit changed since
# alpha.24: refreshing it is not this script's), and anything else in the kit. The owner's own opening pack
# (~/Desktop/Drashti/opening-pack) is never read.
# Usage: kit-swap-a25.sh [--dry] <release sha, 40 hex> "<published, e.g. 19 Nov 2026>" "<from when, e.g. the evening
#        of 19 Nov>" <printout sha256>
# Paths (all durable, under N/release; Session 58's /private/tmp copies were lost in a restart): the downloads where
# N/bin/kit-check.sh's S puts them ($KS/kit-1.0.0-alpha.25), its log $LOG; the printout in $PR (made by
# $PR/run.sh <release sha>: Drashti-setup-weekend.pdf + work/print-result.json) and the README draft $RD
# (kit-a25/README.txt). Log it: ... 2>&1 | tee $LS/logs/kit-swap-a25.log
# BASE (for the audit/ note only) is alpha.24's release commit read from its tag (the rewritten v1.0.0-alpha.24,
# b27ef6de2, the published alpha.24 base); it refuses if the tag is not in app/. The tag and main checks in step 1 want the release
# commit as given (the printout is made from it): run this before anything moves v1.0.0-alpha.25 or main.
# The alpha.25 README holds <PENDING: ...> freeze, feature, page-map and installer facts. Step 2
# refuses until each is filled from the final release or removed when it did not ship.
set -u
N=${NOTES_ROOT}
APP=${APP_ROOT}
LS=$N/release
KS=$(sed -n 's/^S=//p' "$N/bin/kit-check.sh" | head -1)
K=${DRASHTI_ROOT}/weekend-setup
TR=$HOME/.Trash
PR=$LS/printout-a25
RD=$LS/kit-a25/README.txt
R=Priyansh9121/drashti; VER=1.0.0-alpha.25; TAG=v$VER; OLD=1.0.0-alpha.24
BASE=$(git -C "$APP" rev-parse --verify -q "v$OLD^{commit}") || { echo "kit-swap-a25: REFUSED: the tag v$OLD is not in app/ (git -C $APP fetch --tags)"; exit 1; }
D=$KS/kit-$VER; LOG=$LS/logs/kit-check-a25.log
INST=(Drashti-mac-apple-silicon.dmg Drashti-mac-intel.dmg Drashti-windows-setup.exe)
dry=0; [ "${1:-}" = --dry ] && { dry=1; shift; }
sha=${1:?release sha (40 hex)}; pub=${2:?published date, e.g. 19 Nov 2026}; from=${3:?from when, e.g. the evening of 19 Nov}
PDFSUM=${4:?printout sha256}
no() { echo "kit-swap-a25: REFUSED: $*"; exit 1; }
[[ $sha =~ ^[0-9a-f]{40}$ ]] || no "give the release commit's full 40-hex sha"
[[ $pub =~ ^[0-9]{1,2}\ [A-Z][a-z]{2}\ 20[0-9]{2}$ ]] || no "published date like \"19 Nov 2026\", not \"$pub\""
[[ $PDFSUM =~ ^[0-9a-f]{64}$ ]] || no "give the printout's sha256 (64 hex)"
[ -n "$KS" ] && [ -d "$KS" ] || no "kit-check.sh's download folder ($KS) is not there"

# 1. alpha.25 is published and checked (nothing in the kit is read before these pass).
[ -s "$LOG" ] || no "no kit-check log at $LOG (run: $N/bin/kit-check.sh $TAG 2>&1 | tee $LOG)"
grep -q '^== result: all checks passed$' "$LOG" || no "kit-check-a25.log doesn't say all checks passed"
grep -q "^version in manifest: $VER$" "$LOG" || no "kit-check-a25.log: the manifest is not $VER"
[ "$(grep -c "Drashti.app version $VER (right)" "$LOG")" = 2 ] || no "kit-check-a25.log: not both Mac apps at $VER"
for f in "${INST[@]}" SHA256SUMS.txt drashti-update.json; do [ -s "$D/$f" ] || no "missing $D/$f (kit-check.sh downloads it)"; done
rel=$(gh release view "$TAG" -R "$R" --json tagName,isDraft,isPrerelease --jq '"\(.tagName) \(.isDraft) \(.isPrerelease)"' 2>/dev/null)
[ "$rel" = "$TAG false false" ] || no "GitHub's $TAG is not published as a full release (gh: \"$rel\")"
latest=$(gh api "repos/$R/releases/latest" --jq .tag_name 2>/dev/null)
[ "$latest" = "$TAG" ] || no "the Latest release is \"$latest\", not $TAG"
refs=$(git -C "$APP" ls-remote origin "refs/tags/$TAG" "refs/tags/$TAG^{}" refs/heads/main) || no "git ls-remote failed"
tagsha=$(echo "$refs" | awk -v t="refs/tags/$TAG^{}" '$2==t {print $1}'); [ -n "$tagsha" ] || tagsha=$(echo "$refs" | awk -v t="refs/tags/$TAG" '$2==t {print $1}')
mainsha=$(echo "$refs" | awk '$2=="refs/heads/main" {print $1}')
[ "$tagsha" = "$sha" ] || no "the tag $TAG is at ${tagsha:-nothing}, not $sha"
[ "$mainsha" = "$sha" ] || no "main is at ${mainsha:-nothing}, not the release commit $sha"
pics=$(grep -o 'pictures: [0-9]*' "$LOG" | awk '{print $2}' | sort -u)
[ "$(echo "$pics" | wc -l | tr -d ' ')" = 1 ] && [ -n "$pics" ] || no "picture counts differ or are missing in the log: $pics"
echo "published and checked: $TAG at ${sha:0:8} = main, the Latest; kit-check-a25.log all checks passed ($pics guide pictures)"

# 2. The printout, the README draft (and its page map against the printout's own), and the kit as alpha.24 left it.
PDF=$PR/Drashti-setup-weekend.pdf
[ -s "$PDF" ] || no "no printout at $PDF"
[ "$(shasum -a 256 "$PDF" | cut -d' ' -f1)" = "$PDFSUM" ] || no "the PDF is not the checked printout ($PDFSUM)"
grep -q "\"source_head\": *\"$sha\"" "$PR/work/print-result.json" 2>/dev/null || no "the printout is not from $sha ($PR/work/print-result.json)"
grep -q "\"pdf_sha256\": *\"$PDFSUM\"" "$PR/work/print-result.json" || no "print-result.json is not this PDF's (pdf_sha256 is not $PDFSUM): print again, or give its sha256"
[ -s "$RD" ] || no "no README draft at $RD"
head -1 "$RD" | grep -q "^Drashti setup kit - $VER (updated <KIT UPDATED DATE>)\.$" || no "the README draft's first line is not alpha.25's"
# (a21-release) the draft's <PENDING: ...> sentences (features merged after the draft was written) are filled first.
grep -q '<PENDING' "$RD" && no "the README draft still holds $(grep -c '<PENDING' "$RD") <PENDING ...> lines: fill each from the CHANGELOG (or take it out)"
# Reject installer versions alpha.20 through alpha.24 (including alpha.20.1); current kit is alpha.25 only.
OLDRE='1\.0\.0-alpha\.2[01234]($|[^0-9])'
grep -qE "$OLDRE" "$RD" && no "the README draft still names an older 1.0.0-alpha.20, 1.0.0-alpha.21, 1.0.0-alpha.22, 1.0.0-alpha.23 or $OLD ($(grep -cE "$OLDRE" "$RD") lines): the kit speaks of alpha.25 only (alpha.24's draft named none of them)"
python3 -I - "$PR/work/print-result.json" "$RD" <<'PY' || no "the README draft's page map is not the printout's (fix $RD as said above, then run this again)"
import json, sys
r = json.load(open(sys.argv[1], encoding='utf-8'))
words = ' '.join(open(sys.argv[2], encoding='utf-8').read().split())
m, blanks, total = r['map'], r['blanks'], r['total']
span = lambda k: f'{m[k][0]}' if m[k][0] == m[k][1] else f'{m[k][0]} to {m[k][1]}'
plan = f'page {m["plan"][0]}' if m['plan'][0] == m['plan'][1] else f'pages {span("plan")}'
want = [f'{total} pages: the plan ({plan})', f'the setup-day checklist ({span("setup")})',
        f"the operators' checklist twice ({span('ops1')} and {span('ops2')})", f'the key card ({span("keys")})',
        f'the alpha.25 quick sheet ({span("quick")})', f'the What we found sheet ({span("found")})']
if len(blanks) > 1:
    want.append('(pages ' + ', '.join(map(str, blanks[:-1])) + f' and {blanks[-1]} are blank,')
elif len(blanks) == 1:
    want.append(f'(page {blanks[0]} is blank,')
elif ' are blank,' in words or ' is blank,' in words:
    want.append('(no blank page, as the printout has none)')
missing = [w for w in want if w not in words]
for w in missing:
    print(f'README draft: not found (the printout says so): {w}')
print(f'README page map {"differs from" if missing else "matches"} the printout: {total} pages, {json.dumps(m)}, blanks {blanks}')
sys.exit(1 if missing else 0)
PY
for f in "${INST[@]/#/installers/}" installers/SHA256SUMS.txt Drashti-setup-weekend.pdf README.txt session-21-prompt.md; do
  [ -e "$K/$f" ] || no "not in the kit: $f"
done
head -1 "$K/README.txt" | grep -q "^Drashti setup kit - $OLD " || no "the kit's README.txt is not alpha.24's (alpha.24's kit step first: kit-swap-a24.sh; or swapped already?)"
T=$TR/drashti-kit-alpha24-$(date +%Y-%m-%d)
[ -e "$T" ] && no "$T exists"
git -C "$APP" diff --quiet "$BASE" "$sha" -- tools/audit || echo "NOTE: tools/audit changed since alpha.24: the kit's audit/ folder is NOT refreshed here (look first)"

# 3. Stage the new README.txt and session-21-prompt.md before anything moves.
ST=$LS/kit-a25-stage-$(date +%H%M%S); mkdir -p "$ST" || exit 1
mb() { python3 -I -c "import sys; print(round(int(sys.argv[1]) / 1e6))" "$(stat -f %z "$D/$1")"; }
assets=$(gh api "repos/$R/releases/tags/$TAG" --jq '.assets[] | "\(.name) \(.size)"') || no "could not read the release's files"
mib() { echo "$assets" | awk -v n="$1" '$1==n {printf "%.1f", $2/1048576}'; }
zipA=$(echo "$assets" | awk '$1 ~ /mac.*(arm64|apple).*\.zip$/ {print $1; exit}'); zipI=$(echo "$assets" | awk '$1 ~ /mac.*(x64|intel).*\.zip$/ {print $1; exit}')
[ -n "$zipA" ] && [ -n "$zipI" ] || no "update zips not found: $assets"
python3 -I - "$RD" "$ST/README.txt" "$(date '+%-d %b %Y')" "$pub" "$pics" "$(mb "${INST[0]}")" "$(mb "${INST[1]}")" \
  "$(mb "${INST[2]}")" "${sha:0:8}" "$(mib "$zipA")" "$(mib "$zipI")" "$(mib Drashti-windows-setup.exe)" <<'PY' || no "README not staged"
import sys
src, out, today, pub, pics, mba, mbi, mbw, short, ua, ui, uw = sys.argv[1:]
t = open(src, encoding='utf-8').read()
vals = {'<KIT UPDATED DATE>': today, '<PUBLISHED DATE>': pub, '<CHECKED DATE>': today, '<GUIDE PICTURES>': pics,
        '<INSTALLER MB apple silicon>': mba, '<INSTALLER MB intel>': mbi, '<INSTALLER MB windows>': mbw,
        '<RELEASE SHA>': short, '<UPDATE MB apple silicon>': ua, '<UPDATE MB intel>': ui, '<UPDATE MB windows>': uw}
for k, v in vals.items():
    if not v:
        sys.exit(f'README: no value for {k}')
    if t.count(k) != 1:
        sys.exit(f'README: expected once: {k} (found {t.count(k)})')
    t = t.replace(k, v)
if any(seg.startswith('<') and seg.endswith('>') for seg in t.split()):
    sys.exit('README: a placeholder is left')
open(out, 'w', encoding='utf-8').write(t)
print('README.txt staged')
PY
awk 'length > 100 {print "README line over 100: " NR; bad=1} END {exit bad}' "$ST/README.txt" || no "README line too long"
python3 -I - "$K/session-21-prompt.md" "$ST/session-21-prompt.md" "$pub" "${sha:0:7}" "$from" <<'PY' || no "session-21-prompt.md not staged"
import sys, re
src, out, pub, sha7, frm = sys.argv[1:]
t = open(src, encoding='utf-8').read()
if t.count('Twenty-six releases are published') != 1:
    sys.exit('session-21-prompt.md: expected once: Twenty-six releases are published')
t = t.replace('Twenty-six releases are published', 'Twenty-seven releases are published')
latest = re.findall(r"to `v1\.0\.0-alpha\.24` \([^)]*, the Latest\)", t)
if len(latest) != 1:
    sys.exit(f'session-21-prompt.md: the alpha.24 Latest phrase found {len(latest)} times')
t = t.replace(latest[0], f'to `v1.0.0-alpha.25` ({pub}, from `{sha7}`, the Latest)')
older = re.findall(r"`1\.0\.0-alpha\.24` from [^,`]+, with no older version", t)
if len(older) != 1:
    sys.exit(f'session-21-prompt.md: the alpha.24 "with no older version" phrase found {len(older)} times')
t = t.replace(older[0], older[0].replace(', with no older version', f', `1.0.0-alpha.25` from {frm}, with no older version'))
open(out, 'w', encoding='utf-8').write(t)
print('session-21-prompt.md item 3 staged: ' + latest[0] + ' -> alpha.25')
PY
echo "staged in $ST:"
diff "$K/README.txt" "$ST/README.txt" | grep -c '^[<>]' | sed 's/^/  README.txt: changed lines (old+new) /'
diff "$K/session-21-prompt.md" "$ST/session-21-prompt.md" | sed 's/^/  session-21-prompt.md: /' | cut -c1-240
if [ $dry = 1 ]; then echo "--dry: nothing moved, nothing written in the kit (staged copies in $ST)"; exit 0; fi

# 4. The swap.
mkdir -p "$T/installers" || exit 1
for f in "${INST[@]/#/installers/}" installers/SHA256SUMS.txt Drashti-setup-weekend.pdf README.txt session-21-prompt.md; do
  mv "$K/$f" "$T/$f" || { echo "could not move $f (the kit is part-swapped: alpha.24's files so far are in $T)"; exit 1; }
done
echo "alpha.24's kit files moved to $T"
cp -p "$D/SHA256SUMS.txt" "$K/installers/" || exit 1
for f in "${INST[@]}"; do mv "$D/$f" "$K/installers/$f" || { echo "could not move $f into the kit"; exit 1; }; done
for f in "${INST[@]}"; do
  want=$(awk -v n="$f" '$2==n || $2=="*"n {print $1}' "$K/installers/SHA256SUMS.txt"); got=$(shasum -a 256 "$K/installers/$f" | cut -d' ' -f1)
  [ -n "$want" ] && [ "$want" = "$got" ] && echo "in place: $f $got matches" || { echo "MISMATCH $f"; exit 1; }
done
cp -p "$PDF" "$K/Drashti-setup-weekend.pdf" || exit 1
got=$(shasum -a 256 "$K/Drashti-setup-weekend.pdf" | cut -d' ' -f1)
[ "$got" = "$PDFSUM" ] && echo "printout in place: $got" || { echo "PRINTOUT MISMATCH $got"; exit 1; }
cp "$ST/README.txt" "$K/README.txt" && cp "$ST/session-21-prompt.md" "$K/session-21-prompt.md" || exit 1
cmp -s "$ST/README.txt" "$K/README.txt" && cmp -s "$ST/session-21-prompt.md" "$K/session-21-prompt.md" || { echo "README/prompt copy differs"; exit 1; }
echo "README.txt and session-21-prompt.md in place; opening-pack/, the placeholder deck and audit/ left as they are"
echo "kit done: $(ls "$K" | tr '\n' ' ')"
