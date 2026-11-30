# PLAN's last step for alpha.25 (a copy of plan-edit-a24.py prepared 30 Nov 2026 for the release lead): as plan-edit-a24.py
# added alpha.24 to Session 61's row, this adds alpha.25 to the row, the Distribution sentence, "What is left for 1.0" and
# the §7 row that plan-edit-a24.py extended; then every table row checked to have its header's number of cells. 4 places.
# It REFUSES unless plan-edit-a24.py's four places are there.
#
# Usage: python3 -I plan-edit-a25.py <PLAN.md or a copy> <release sha, 40 hex> <gate run> <release run>
#        "<published date, e.g. 29 Nov 2026>" <printout pages> [--draft]
#   --draft        (a copy only) let any <<...>> placeholder below through, to see the result before it is filled
#
# THE REAL PLAN (~/Desktop/Drashti/PLAN.md) is edited only when ALL of these hold, else it refuses and writes nothing:
#   - alpha.25 is published and checked: kit-check-a25.log says "all checks passed" with the manifest and both Mac apps at
#     1.0.0-alpha.25; GitHub's v1.0.0-alpha.25 is a full release and the Latest; its tag and main are the sha given;
#   - the backup came first: assister/PLAN.before-alpha25.md exists and is byte for byte PLAN.md (made after
#     plan-edit-a24.py wrote alpha.24's step, so the two backups differ);
#   - no <<...>> placeholder is left in the texts below (ROW_ITEMS, GATE_NOTE and S7_A25: each has one, for what is
#     known only at the publish: the pieces that made the freeze, the gates, and the owner's later answers).
# The real PLAN still lacked alpha.24 at preparation (30 Nov): refuse until the lead reconciles that prerequisite.
# This script never creates a backup; the lead makes a fresh byte-identical alpha.25 backup only at its real step.
# Any other path is a TRY on a copy: no publish check, and only that copy is written.
import os
import re
import subprocess
import sys

REAL = '${DRASHTI_ROOT}/PLAN.md'
BACKUP = '${DRASHTI_ROOT}/assister/PLAN.before-alpha25.md'
N = '${NOTES_ROOT}'
APP = '${APP_ROOT}'
LOG = os.path.join(N, 'release', 'logs', 'kit-check-a25.log')
R = 'Priyansh9121/drashti'
VER = '1.0.0-alpha.25'
TAG = 'v' + VER
SESSION = '61'

# ---- The texts: alpha.25's CHANGELOG section (drafted in s59-notes/release/a25-changelog-draft.md; take the final one
# from the release commit), the alpha.25 quick sheet (s59-notes/release/printout-a25/sources/quick.md) and the owner's
# words from s59-notes/questions.md. Appended to row 61: Then **`1.0.0-alpha.25`** (...): ROW_ITEMS. **Done
# <published>**: `1.0.0-alpha.25` published (`<sha8>`; the gate's run <run>GATE_NOTE; Release run <run>); the kit
# refreshed again, **alpha.25 only**, with a new <pages>-page printout.
ROW_ITEMS = ("<<ROW_ITEMS: fill only from alpha.25 final merged CHANGELOG and proven printout; "
             "keep original Mac/HDMI confirmation deferred until the owner checks it after publish>>")
GATE_NOTE = (" (<<GATE_NOTE: all actual failed/cancelled gates and causes, final green attempt, "
             "zero failed/flaky verdict, and any new explicit owner exception; inherit none from alpha.24>>)")
S7_A25 = ("alpha.25: <<OWNER_DECISIONS: exact current QA25 answers from questions.md through publication; "
          "include QA25-DATE-1, the separate gate/publish go and QA25-AUDIODROP-HW-1; final freeze scope only>>")
TEXTS = (('ROW_ITEMS', ROW_ITEMS), ('GATE_NOTE', GATE_NOTE), ('S7_A25', S7_A25))


def published_and_checked(sha):
    """Reasons alpha.25 is not yet published and checked (empty: it is)."""
    why = []
    try:
        text = open(LOG, encoding='utf-8').read()
    except OSError:
        text = ''
        why.append(f'no kit-check log at {LOG}')
    if text:
        if '== result: all checks passed' not in text:
            why.append('kit-check-a25.log does not say all checks passed')
        if f'version in manifest: {VER}\n' not in text:
            why.append(f'kit-check-a25.log: the manifest is not {VER}')
        if text.count(f'Drashti.app version {VER} (right)') != 2:
            why.append(f'kit-check-a25.log: not both Mac apps at {VER}')

    def out(args):
        p = subprocess.run(args, capture_output=True, text=True, cwd=APP)
        return p.stdout.strip() if p.returncode == 0 else ''

    rel = out(['gh', 'release', 'view', TAG, '-R', R, '--json', 'tagName,isDraft,isPrerelease',
               '--jq', '"\\(.tagName) \\(.isDraft) \\(.isPrerelease)"'])
    if rel != f'{TAG} false false':
        why.append(f'GitHub\'s {TAG} is not published as a full release (gh: "{rel}")')
    latest = out(['gh', 'api', f'repos/{R}/releases/latest', '--jq', '.tag_name'])
    if latest != TAG:
        why.append(f'the Latest release is "{latest}", not {TAG}')
    refs = {}
    for line in out(['git', 'ls-remote', 'origin', f'refs/tags/{TAG}', f'refs/tags/{TAG}^{{}}', 'refs/heads/main']).split('\n'):
        if '\t' in line:
            h, name = line.split('\t', 1)
            refs[name] = h
    tag_sha = refs.get(f'refs/tags/{TAG}^{{}}') or refs.get(f'refs/tags/{TAG}')
    if tag_sha != sha:
        why.append(f'the tag {TAG} is at {tag_sha or "nothing"}, not {sha}')
    if refs.get('refs/heads/main') != sha:
        why.append(f'main is at {refs.get("refs/heads/main") or "nothing"}, not the release commit {sha}')
    return why


def main():
    usage = ('usage: python3 -I plan-edit-a25.py <PLAN.md or a copy> <release sha> <gate run> <release run> '
             '"<published date>" <printout pages> [--draft]')
    rest, draft = [], False
    for a in sys.argv[1:]:
        if a == '--draft':
            draft = True
        elif a.startswith('--'):
            sys.exit(f'unknown option {a}\n{usage}')
        else:
            rest.append(a)
    if len(rest) != 6:
        sys.exit(usage)
    path, sha, gate, release, pub, pages = rest
    if not re.fullmatch(r'[0-9a-f]{40}', sha):
        sys.exit('the release sha: 40 hex')
    if not (gate.isdigit() and release.isdigit() and pages.isdigit()):
        sys.exit('the gate run, the release run and the printout pages are numbers')
    if not re.fullmatch(r'\d{1,2} [A-Z][a-z]{2} 20\d\d', pub):
        sys.exit(f'the published date like "24 Nov 2026", not "{pub}"')
    real = os.path.realpath(path) == os.path.realpath(REAL)
    holes = [name for name, v in TEXTS if '<<' in v or '>>' in v]
    if real:
        if draft:
            sys.exit('REFUSED: --draft is for a copy only')
        why = published_and_checked(sha)
        if not os.path.exists(BACKUP):
            why.append(f'no backup yet: cp {REAL} {BACKUP}')
        elif open(BACKUP, 'rb').read() != open(REAL, 'rb').read():
            why.append(f'{BACKUP} is not byte for byte PLAN.md (make the backup again, right before this step)')
        if holes:
            why.append('placeholders left in: ' + ', '.join(holes))
        if why:
            sys.exit('REFUSED (PLAN.md not touched):\n  ' + '\n  '.join(why))
    else:
        if holes and not draft:
            sys.exit('placeholders left in: ' + ', '.join(holes) + ' (fill them, or --draft to try the copy anyway)')
        print(f'TRY on a copy ({path}); the real PLAN.md is not touched' + (' (draft: placeholders kept)' if draft else ''))
    for name, v in TEXTS:
        if '|' in v or '\n' in v:
            sys.exit(f'{name}: no "|" or line break in a table cell')

    t = open(path, encoding='utf-8').read()
    if f'`{VER}` published' in t:
        sys.exit(f'this PLAN already says {VER} was published: applied before?')

    def one(pattern, what):
        found = re.findall(pattern, t, re.M)
        if len(found) != 1:
            sys.exit(f'{what}: found {len(found)} times, not once (plan-edit-a24.py first?)')
        return found[0]

    # 1. What is left for 1.0: alpha.24's words (plan-edit-a24.py) -> alpha.25's.
    left = one(r'\*\*What is left for 1\.0 \([^)]*\):\*\* the setup weekend with `1\.0\.0-alpha\.24` \(published [^)]*\), its \d+-page printout', 'What is left (alpha.24)')
    t = t.replace(left, f'**What is left for 1.0 ({pub}):** the setup weekend with `{VER}` (published {pub}), its {pages}-page printout')

    # 2. Row 61 (plan-edit-a24.py's): alpha.25 appended, as alpha.24 was.
    row = one(rf'^\| {SESSION} \| \*\*.*`1\.0\.0-alpha\.24` published.*\|$', f'row {SESSION} with alpha.24 published')
    if not row.endswith(' printout. |'):
        sys.exit(f'row {SESSION} does not end as plan-edit-a24.py wrote it ("... printout. |")')
    add = (f' Then **`{VER}`**: {ROW_ITEMS}. **Done {pub}**: `{VER}` '
           f'published (`{sha[:8]}`; the gate\'s run {gate}{GATE_NOTE}; Release run {release}); '
           f'the kit refreshed again, **alpha.25 only**, with a new {pages}-page printout. |')
    t = t.replace(row, row[:-2] + add)

    # 3. The Distribution row: alpha.25 after alpha.24's sentence (plan-edit-a24.py's).
    dist = one(r'`1\.0\.0-alpha\.24` published by its session on [^(]*\(Session \d+, `[0-9a-f]{8}`; the gate\'s run \d+; Release run \d+\), the Latest: twenty-six releases in all; the USB kit refreshed by the agent the same day, \*\*alpha\.24 only\*\*, with a new \d+-page printout\. \|', 'the Distribution row\'s alpha.24 sentence')
    t = t.replace(dist, dist[:-2] + f' `{VER}` published by its session on {pub} (Session {SESSION}, `{sha[:8]}`; the gate\'s run '
                  f'{gate}; Release run {release}), the Latest: twenty-seven releases in all; the USB kit refreshed by the agent '
                  f'the same day, **alpha.25 only**, with a new {pages}-page printout. |')

    # 4. Require alpha.24's decisions to have been appended by the preceding PLAN step.
    row7 = one(rf"^\| Session {SESSION}'s alpha\.21 \([^)]*\) \|.*; alpha\.24: .+\. \|$",
               f"§7's Session {SESSION} row with alpha.24's decisions")
    t = t.replace(row7, row7[:-3] + f'; {S7_A25}. |')

    # Every table row has its header's number of cells.
    lines = t.split('\n')
    bad, header = [], None
    for i, l in enumerate(lines):
        if not l.startswith('|'):
            header = None
            continue
        cells = len(re.findall(r'(?<!\\)\|', l)) - 1
        if header is None:
            header = cells
        elif cells != header:
            bad.append(i + 1)
    if bad:
        sys.exit(f'rows with the wrong number of cells: {bad[:10]}')
    open(path, 'w', encoding='utf-8').write(t)
    print(f'PLAN edited: 4 places ({path})')


if __name__ == '__main__':
    main()
