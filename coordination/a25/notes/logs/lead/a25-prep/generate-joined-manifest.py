#!/usr/bin/env python3
"""Prepare alpha.25 joined-run lists from one immutable commit; never request CI.

Method: reports/a24-joined-run2.md and its first-units.txt. Run again at the
lead's actual frozen head. No old skip/flake exception is an acceptance here.
Only output under this script's own a25-prep/runs directory is permitted.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parent
DEFAULT_REPO = Path('${APP_ROOT}')
PAIR = ['tests/e2e/caption-ai-chain.spec.ts', 'tests/e2e/caption-ai-real.spec.ts']
UNIT_SELECTOR = r'(skipIf|runIf)\(.*(ffmpegHere|process\.platform)'
CONDITIONAL = re.compile(r'\b(?:skip|skipIf|runIf|fixme|only)\s*\(')


def refuse(message):
    raise SystemExit('REFUSED: ' + message)


def ordered(items):
    return sorted(items, key=lambda item: item.encode('utf-8'))


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def git(repo, *args, allowed=(0,)):
    result = subprocess.run(['git', '--no-optional-locks', '-C', str(repo), *args],
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode not in allowed:
        refuse('read-only git command failed: ' + ' '.join(args[:2]))
    return result.stdout


def chunks(items, number):
    if len(items) < number:
        refuse('too few specs for the established number of batches')
    width, extra = divmod(len(items), number)
    offset = 0
    result = []
    for index in range(number):
        count = width + (index < extra)
        result.append(items[offset:offset + count])
        offset += count
    assert offset == len(items)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=DEFAULT_REPO)
    parser.add_argument('--head', required=True, help='full 40-hex frozen source commit, selected by the lead')
    parser.add_argument('--out', type=Path, help='new directory below a25-prep/runs; default: runs/<head>')
    args = parser.parse_args()
    if not re.fullmatch(r'[0-9a-f]{40}', args.head):
        refuse('give a full 40-hex commit; no date/head placeholders')
    repo = args.repo.resolve()
    head = git(repo, 'rev-parse', '--verify', args.head + '^{commit}').decode().strip()
    if head != args.head:
        refuse('the chosen object does not resolve to the exact given commit')
    tree = git(repo, 'rev-parse', head + '^{tree}').decode().strip()
    listing = git(repo, 'ls-tree', '-r', '--name-only', '-z', head, '--', 'tests/e2e', 'src')
    paths = [row.decode('utf-8') for row in listing.split(b'\0') if row]
    specs = ordered(p for p in paths if p.startswith('tests/e2e/') and p.endswith('.spec.ts'))
    if not specs or len(specs) != len(set(specs)):
        refuse('missing or duplicate source spec inventory')
    if not set(PAIR) <= set(specs):
        refuse('both real-caption specs must exist; review any rename before generating')
    for name in specs:
        if not re.fullmatch(r'[A-Za-z0-9_./-]+', name):
            refuse('a spec path cannot be passed safely to the established CI helper')

    # Recompute the selection at the supplied head instead of inheriting 28 as a count.
    raw_units = git(repo, 'grep', '-l', '-E', UNIT_SELECTOR, head, '--', 'src/**/*.test.ts', allowed=(0, 1))
    units = ordered(line.decode().split(':', 1)[1] for line in raw_units.splitlines())
    baseline_path = ROOT / 'platform-unit-baseline.json'
    baseline_bytes = baseline_path.read_bytes()
    baseline = json.loads(baseline_bytes)
    missing_units = ordered(set(baseline['files']) - set(units))
    if missing_units:
        refuse('platform/FFmpeg baseline files no longer selected: ' + ', '.join(missing_units)
               + '; lead must reconcile the selection, never silently drop a file')
    if not units or len(units) != len(set(units)) or not set(units) <= set(paths):
        refuse('platform/FFmpeg unit inventory is empty, duplicated or not committed')

    main_specs = [name for name in specs if name not in PAIR]
    jobs = []
    for platform, prefix, number in [('windows', 'W', 6), ('macos', 'M', 5)]:
        for index, batch in enumerate(chunks(main_specs, number), 1):
            jobs.append(dict(id=f'{prefix}{index}', platform=platform, kind='e2e',
                             specs=batch, units=[], repeat=1, real_captions=False))
        jobs.append(dict(id=prefix + 'C', platform=platform, kind='real-caption-pair',
                         specs=PAIR, units=[], repeat=1, real_captions=True,
                         requirement='Established helper fetch step and DRASHTI_E2E_REAL_CAPTIONS; keep pair isolated'))
        jobs.append(dict(id=prefix + 'U', platform=platform, kind='platform-ffmpeg-units',
                         specs=[], units=units, repeat=1, real_captions=False))

    for platform in ['windows', 'macos']:
        selected = [name for job in jobs if job['platform'] == platform for name in job['specs']]
        # Explicit assertion: every committed spec exactly once per platform, including the caption pair.
        assert Counter(selected) == Counter({name: 1 for name in specs}), 'spec coverage incomplete or duplicated'
        assert len(selected) == len(specs), 'spec totals disagree'
        selected_units = [name for job in jobs if job['platform'] == platform for name in job['units']]
        assert Counter(selected_units) == Counter({name: 1 for name in units}), 'unit list duplicated or incomplete'
        for job in jobs:
            assert job['specs'] == ordered(job['specs']), 'nonalphabetical batch'
            assert job['units'] == ordered(job['units']), 'nonalphabetical units'
        real = [job for job in jobs if job['platform'] == platform and job['real_captions']]
        assert len(real) == 1 and real[0]['specs'] == PAIR, 'caption pair not isolated'

    # Keep current conditional/exclusive sites visible. This is an audit inventory, never approval of a skip.
    audit = []
    source_hashes = {}
    unit_candidates = []
    test_paths = ordered(set(specs) | {p for p in paths if p.endswith('.test.ts')})
    for name in test_paths:
        data = git(repo, 'show', head + ':' + name)
        text = data.decode('utf-8')
        matches = [dict(line=i, source=row.strip()) for i, row in enumerate(text.splitlines(), 1)
                   if CONDITIONAL.search(row)]
        if name in specs or name in units:
            source_hashes[name] = sha256(data)
        if matches:
            audit.append(dict(path=name, kind='e2e' if name in specs else 'unit', sites=matches,
                              accepted=False, review='REQUIRED AT THIS HEAD; no alpha.24 exception inherited'))
        if name not in specs and name not in units and matches and re.search(r'platform|ffmpeg|darwin|win32', text, re.I):
            unit_candidates.append(name)

    package = json.loads(git(repo, 'show', head + ':package.json'))
    manifest = dict(kind='alpha25-joined-run-MANIFEST-PREPARATION', source_head=head, source_tree=tree,
                    package_version_at_source=package['version'], method='reports/a24-joined-run2.md',
                    generator_sha256=sha256(Path(__file__).read_bytes()),
                    unit_selector=UNIT_SELECTOR, unit_baseline_sha256=sha256(baseline_bytes),
                    spec_count_per_platform=len(specs), platform_unit_file_count_per_platform=len(units),
                    coverage_asserted_complete_and_nonduplicated=True, byte_order='UTF-8 / LC_ALL=C',
                    accepted_skips=[], accepted_flakes=[], previous_release_exceptions_inherited=False,
                    audit_reviewed=False, ci_requested=False, results=None, jobs=jobs, source_sha256=source_hashes,
                    additional_conditional_unit_candidates=ordered(unit_candidates))
    run_root = (ROOT / 'runs').resolve()
    output = (args.out if args.out else run_root / head).resolve()
    if not output.is_relative_to(run_root) or output == run_root:
        refuse('output must be a new child directory under ' + str(run_root))
    if output.exists():
        refuse('output already exists; preserve it and choose a new run subdirectory')
    output.mkdir(parents=True, exist_ok=False)

    def write(name, data):
        (output / name).write_text(data, encoding='utf-8')

    write('all-specs.txt', '\n'.join(specs) + '\n')
    write('main-specs.txt', '\n'.join(main_specs) + '\n')
    write('real-caption-pair.txt', '\n'.join(PAIR) + '\n')
    write('platform-ffmpeg-units.txt', '\n'.join(units) + '\n')
    for job in jobs:
        write(job['id'] + '.txt', '\n'.join(job['specs'] if job['specs'] else job['units']) + '\n')
    write('MANIFEST.json', json.dumps(manifest, indent=2) + '\n')
    write('skip-audit.json', json.dumps(audit, indent=2) + '\n')
    lines = ['# alpha.25 joined-run MANIFEST — preparation only', '', f'Source: `{head}`; tree `{tree}`.', '',
             'Rerun at the lead-selected frozen head. No CI was requested and no result is claimed.',
             'Every spec occurs exactly once on Windows and exactly once on Mac (asserted).',
             'Caption chain/real are one isolated pair on each platform. Platform/FFmpeg units run separately on each.',
             'The Ubuntu whole-unit prerequisite of each ask remains required by the established helper.', '',
             'All current skip/fixme/runIf/exclusive sites require review in skip-audit.json.',
             'No accepted skips or flaky/retry exceptions are inherited. Loud pictures and physical/GPU proof need',
             'their own current authorization/evidence; listing a spec never proves its guarded cases ran.',
             'Review additional_conditional_unit_candidates before dispatch; the line selector is deliberately explicit.', '',
             '| Batch | Platform | Kind | Specs | Units |', '| --- | --- | --- | ---: | ---: |']
    lines += [f"| {job['id']} | {job['platform']} | {job['kind']} | {len(job['specs'])} | {len(job['units'])} |" for job in jobs]
    lines += ['', 'The lead prepares the frozen scratch checkout and reviews capacity/authorization before using',
              'the existing ci-ask/Mac-lane method. This generator makes no worktree, asks, queue entries or commands.',
              'Record every actual request/job/attempt, source parent/tree, executed spec, unit and retry/skip count',
              'after dispatch. A failure or flake is not accepted by this manifest.']
    write('MANIFEST.md', '\n'.join(lines) + '\n')
    print(f'MANIFEST prepared in {output}; {len(specs)} specs/platform; no CI or test execution')


if __name__ == '__main__':
    main()
