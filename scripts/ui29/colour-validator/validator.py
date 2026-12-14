"""One manifest-pinned UI29 DRAFT analysis and promotion checker; no search on import.

R1--R8 are consumed from piece 4's immutable manifest. Strict metadata parsing is
performed by its actual TypeScript parsers through schema_bridge.cjs, not a
second independently authored schema. This module never certifies rendering or
owner approval and never installs a palette.
"""
import argparse
import copy
from collections import Counter
from functools import lru_cache
import hashlib
import importlib.util
import itertools
import json
import math
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent
MANIFEST_PATH = HERE.parents[2] / 'src/shared/appearance/combination-manifest.v3-r10.json'
MANIFEST_SHA256 = '759169aa3696f66ed8f9c2b2b21f7965de9d3adcc299e4ab2585db807e7af942'
CHECKER_VERSION = '3.0.10'
RULES = tuple('R' + str(number) for number in range(1, 9))
_spec = importlib.util.spec_from_file_location('ui29_colour_math', HERE / 'colour_math.py')
colour = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(colour)


def _digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()


def load_manifest(path=MANIFEST_PATH):
    content = Path(path).read_bytes()
    if hashlib.sha256(content).hexdigest() != MANIFEST_SHA256:
        raise ValueError('The shared v3 manifest bytes differ from the approved immutable input.')
    return json.loads(content)


def _manifest(value):
    expected = load_manifest()
    if value is not None and _digest(value) != _digest(expected):
        raise ValueError('The supplied manifest differs from the approved common rule/role inventory.')
    return expected


def strict_parse(data, stage):
    try:
        result = subprocess.run(
            ['node', str(HERE / 'schema_bridge.cjs'), stage],
            input=json.dumps(data, allow_nan=False), text=True, capture_output=True, timeout=30,
            cwd=str(HERE.parents[2]), check=False,
        )
        answer = json.loads(result.stdout)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        raise ValueError('The shared strict schema parser did not complete: ' + str(error)) from error
    if result.returncode or not answer.get('ok'):
        raise ValueError(answer.get('error', result.stderr or 'The shared schema rejected the input.'))
    return answer['value']


def _checker_hash():
    digest = hashlib.sha256()
    for name in ('colour_math.py', 'validator.py', 'schema_bridge.cjs'):
        digest.update(name.encode())
        digest.update((HERE / name).read_bytes())
    return digest.hexdigest()


def _shade(pair, actual):
    if isinstance(actual, str):
        return next((variant for variant, value in pair.items() if actual.lower() == value.lower()), None)
    return None


def _select_shade(pair, ground):
    return 'deep' if colour.ratio(pair['deep'], ground) > colour.ratio(pair['light'], ground) else 'light'


def _promotion_blockers(manifest):
    metadata = manifest['metadata']
    promotion = metadata['promotion']
    blockers = []
    if promotion.get('markedEntries') != 2:
        blockers.append('Canonical v3 requires exactly Black/dark and White/light as its two promoted defaults.')
    if promotion.get('requirePublishedCoreValues') and metadata['core']['valuesStatus'] == 'pending-BUILD-SPEC-8.8':
        blockers.append('The canonical manifest has not yet incorporated the published section 8.8 core values.')
    return blockers


@lru_cache(maxsize=8)
def _core_bases(arrangement):
    return strict_parse({'arrangement': arrangement}, 'core-bases')


def _core_source_validation(data):
    """Compare actual supplied core values with piece 4's actual canonical adapter."""
    try:
        expected = _core_bases(data.get('arrangement'))
    except ValueError as error:
        return {'passed': False, 'source': 'piece4 actual coreSurfaceBasis', 'errors': [{'error': str(error)}]}
    entries = data.get('combinations', [])
    actual = {entry.get('id'): entry for entry in entries if isinstance(entry, dict)} if isinstance(entries, list) else {}
    errors = []
    compared = 0
    for basis in expected:
        identifier = basis['id']
        entry = actual.get(identifier)
        if entry is None:
            errors.append({'coreId': identifier, 'error': 'Missing mandatory core entry.'})
            continue
        if entry.get('base') != basis['base']:
            errors.append({'candidateId': identifier, 'field': 'base', 'expected': basis['base'], 'actual': entry.get('base')})
        tokens = entry.get('tokens', {})
        for role, value in basis['tokens'].items():
            supplied = tokens.get(role) if isinstance(tokens, dict) else None
            compared += 1
            if supplied != value:
                errors.append({'candidateId': identifier, 'role': role, 'expected': value, 'actual': supplied,
                               'error': 'The approved canonical core role value must be byte-exact.'})
    return {'passed': not errors, 'source': 'piece4 actual coreSurfaceBasis',
            'coreEntries': len(expected), 'comparedRoles': compared, 'errors': errors}


def compare_main_surfaces(first, second, config):
    """The same R7 comparison serves search selection and the final full checker."""
    distances = {role: colour.dE(first['tokens'][role], second['tokens'][role])
                 for role in config['mainSurfaces']}
    count = sum(value >= config['rules']['R7']['deltaE'] for value in distances.values())
    return {'distances': distances, 'count': count,
            'passed': count >= config['rules']['R7']['minDifferentSurfaces']}


def _run_rules(data, manifest, evidence=None):
    evidence = evidence or {}
    arrangement = data.get('arrangement')
    if arrangement not in manifest['arrangements']:
        return {'checks': [], 'rulesExecuted': [], 'numericPassed': False,
                'errors': ['Unknown arrangement: no role mapping is inferred.']}
    config = manifest['arrangements'][arrangement]
    rules = config['rules']
    entries = data.get('combinations', [])
    if not isinstance(entries, list):
        entries = []
    entries = [entry for entry in entries if isinstance(entry, dict)]
    checks = []
    clipping = []

    def record(rule, identifier, entry, roles, metric, floor, calculate, **details):
        tokens = entry.get('tokens', {}) if entry else {}
        if not isinstance(tokens, dict):
            tokens = {}
        item = {'rule': rule, 'id': identifier, 'candidateId': entry.get('id') if entry else None,
                'roles': list(roles), 'colours': [tokens.get(role) for role in roles],
                'metric': metric, 'floor': floor, **details}
        try:
            for role in roles:
                colour.rgb(tokens.get(role))
            value, passed = calculate(tokens)
            if isinstance(value, (int, float)) and not math.isfinite(value):
                raise ValueError('Non-finite numerical result.')
            item.update(value=value, passed=bool(passed))
        except (KeyError, TypeError, ValueError, ArithmeticError) as error:
            item.update(value=None, passed=False, error=str(error))
        checks.append(item)
        return item

    def scalar(rule, identifier, entry, roles, metric, floor, calculate, *, maximum=False, **details):
        def evaluate(tokens):
            value = calculate(tokens)
            return value, value <= floor if maximum else value >= floor
        return record(rule, identifier, entry, roles, metric, floor, evaluate,
                      comparison='<=' if maximum else '>=', **details)

    def palette_checks(rule, stem, entry, role, pair, grounds, *, ground_in_id=False):
        record(rule, stem + '-palette', entry, [role], 'canonical-shared-palette-member', pair,
               lambda values: (values[role], _shade(pair, values[role]) is not None),
               subrule='shared-palette')
        for ground in grounds:
            identifier = stem + '-shared-shade' + ('-' + ground if ground_in_id else '')

            def selected(values, role=role, ground=ground, pair=pair):
                variant = _select_shade(pair, values[ground])
                expected = pair[variant]
                actual = values[role]
                return {'actualColour': actual, 'expectedColour': expected, 'expectedShade': variant,
                        'actualContrast': colour.ratio(actual, values[ground]),
                        'permittedContrasts': {key: colour.ratio(value, values[ground])
                                               for key, value in pair.items()}}, actual.lower() == expected.lower()
            record(rule, identifier, entry, [role, ground], 'canonical-shade-on-actual-ground',
                   'higher-contrast permitted shade; exact tie chooses light', selected,
                   subrule='shared-shade-selection')

    def chroma_check(identifier, entry, role, pair, **details):
        values = entry.get('tokens', {})
        variant = _shade(pair, values.get(role)) if isinstance(values, dict) else None
        floor = config['rules']['R4']['chromaMinByShade'].get(variant)
        record('R4', identifier, entry, [role], 'CIELCh-chroma', floor,
               lambda values: (colour.lch(values[role])[1],
                               variant is not None and colour.lch(values[role])[1] >= floor),
               comparison='>=', shade=variant, **details)

    for entry in entries:
        tokens = entry.get('tokens', {})
        for pair in config['aaPairs']:
            roles = (pair['foreground'], pair['background'])
            scalar('R1', pair['id'], entry, roles, 'contrast', pair['floor'],
                   lambda values, refs=roles: colour.ratio(values[refs[0]], values[refs[1]]))
        for pair in config['zonePairs']:
            roles = [pair['left'], pair['right']]
            divider = pair['divider']
            if divider:
                roles.append(divider['role'])

            def zone(values, pair=pair, divider=divider):
                first, second = values[pair['left']], values[pair['right']]
                rr, dd = colour.ratio(first, second), colour.dE(first, second)
                measurements = {'ratio': rr, 'deltaE': dd}
                passed = rr >= pair['ratioMin'] or dd >= pair['deltaEMin']
                if divider:
                    contrasts = [colour.ratio(values[divider['role']], ground) for ground in (first, second)]
                    width = evidence.get('dividerWidths', {}).get(pair['id'], divider['widthPx'])
                    measurements.update(dividerContrasts=contrasts, declaredWidthPx=width)
                    passed = passed or (pair['kind'] == 'bar' and width >= divider['widthPx']
                                        and all(value >= divider['contrastMin'] for value in contrasts))
                return measurements, passed
            record('R2', pair['id'], entry, roles, 'ratio-or-deltaE-or-bar-divider',
                   {'ratio': pair['ratioMin'], 'deltaE': pair['deltaEMin'], 'divider': divider}, zone,
                   kind=pair['kind'], geometryProof='manifest declaration; rendering unverified')
        for pair in config['bandPairs']:
            refs = (pair['band'], pair['surface'])

            def band(values, refs=refs, pair=pair):
                rr, dd = colour.ratio(values[refs[0]], values[refs[1]]), colour.dE(values[refs[0]], values[refs[1]])
                return {'ratio': rr, 'deltaE': dd}, rr >= pair['ratioMin'] or dd >= pair['deltaEMin']
            record('R3', pair['id'], entry, refs, 'ratio-or-deltaE',
                   {'ratio': pair['ratioMin'], 'deltaE': pair['deltaEMin']}, band)
        tint = config['tintChroma']
        if tint:
            for role in tint['roles']:
                scalar('R3', 'tint-' + role, entry, [role], 'CIELCh-chroma', tint['min'],
                       lambda values, role=role: colour.lch(values[role])[1], subrule='daylight-tint')

        tools = config['tools']
        palette = manifest['sharedPalette']
        for context, grounds in tools['grounds'].items():
            for tool, pair in palette['tools'].items():
                palette_checks('R4', context + '-' + tool, entry, '--tool-' + tool + '-' + context,
                               pair, grounds, ground_in_id=True)
        reserved = [role for group in tools['reserved'].values() for role in group]
        for context, identities in tools['contexts'].items():
            order = tools['order']
            for first, second in itertools.combinations(order, 2):
                refs = [identities[first], identities[second]]
                stem = context + '-' + first + '-' + second
                scalar('R4', stem + '-normal', entry, refs, 'deltaE2000', rules['R4']['normalDeltaE'],
                       lambda values, refs=refs: colour.dE(values[refs[0]], values[refs[1]]),
                       subrule='apart', context=context, model='normal')
                for model, matrix in colour.CVD.items():
                    scalar('R4', stem + '-' + model + '-any', entry, refs, 'deltaE2000', rules['R4']['cvdAnyDeltaE'],
                           lambda values, refs=refs, matrix=matrix: colour.dE(values[refs[0]], values[refs[1]], matrix),
                           subrule='cvd-any', context=context, model=model, severity=1.0)
            for first, second in zip(order, order[1:]):
                refs = [identities[first], identities[second]]
                for model, matrix in colour.CVD.items():
                    scalar('R4', context + '-' + first + '-' + second + '-' + model + '-adjacent',
                           entry, refs, 'deltaE2000', rules['R4']['cvdAdjacentDeltaE'],
                           lambda values, refs=refs, matrix=matrix: colour.dE(values[refs[0]], values[refs[1]], matrix),
                           subrule='cvd-adjacent', context=context, model=model, severity=1.0)
            for identity, role in identities.items():
                for reserved_role in (reserved if identity in tools['reservedIdentities'] else ()):
                    refs = [role, reserved_role]
                    scalar('R4', context + '-' + identity + '-reserved-' + reserved_role, entry, refs,
                           'deltaE2000', rules['R4']['reservedDeltaE'],
                           lambda values, refs=refs: colour.dE(values[refs[0]], values[refs[1]]),
                           subrule='reserved', context=context, model='normal')
                if identity == 'slate':
                    scalar('R4', context + '-slate-chroma', entry, [role], 'CIELCh-chroma',
                           rules['R4']['slateChromaMax'], lambda values, role=role: colour.lch(values[role])[1],
                           maximum=True, subrule='identity', context=context)
                else:
                    centre = tools['hueCentres'][identity]
                    chroma_check(context + '-' + identity + '-chroma', entry, role, palette['tools'][identity],
                                 subrule='identity', context=context)
                    scalar('R4', context + '-' + identity + '-hue', entry, [role], 'hue-distance-degrees',
                           rules['R4']['hueTolerance'],
                           lambda values, role=role, centre=centre: abs((colour.lch(values[role])[2] - centre + 180) % 360 - 180),
                           maximum=True, subrule='identity', context=context, hueCentre=centre)
            slate_roles = tools['sharedSlate'][context]
            for role in slate_roles[1:]:
                refs = [slate_roles[0], role]
                record('R4', context + '-shared-slate-' + role, entry, refs, 'same-sRGB-colour', True,
                       lambda values, refs=refs: (values[refs[0]].lower() == values[refs[1]].lower(),
                                                 values[refs[0]].lower() == values[refs[1]].lower()),
                       subrule='shared-slate', context=context)
        for reserved_group, roles in tools['reserved'].items():
            low, high = tools['reservedHueBands'][reserved_group]
            for role in roles:
                def reserved_hue(values, role=role, low=low, high=high):
                    hue = colour.lch(values[role])[2]
                    return hue, low <= hue <= high
                record('R4', 'reserved-hue-' + role, entry, [role], 'CIELCh-hue-degrees',
                       {'minimum': low, 'maximum': high}, reserved_hue, subrule='reserved-identity')
        for slug, identity in tools['clearIdentities'].items():
            role, centre = '--clear-' + slug + '-edge', tools['hueCentres'][identity]
            ground = next(pair['background'] for pair in config['aaPairs'] if pair['id'] == 'clear-' + slug)
            palette_checks('R4', 'clear-' + slug, entry, role, palette['tools'][identity], [ground])
            chroma_check('clear-' + slug + '-chroma', entry, role, palette['tools'][identity],
                         subrule='clear-identity')
            scalar('R4', 'clear-' + slug + '-hue', entry, [role], 'hue-distance-degrees', rules['R4']['hueTolerance'],
                   lambda values, role=role, centre=centre: abs((colour.lch(values[role])[2] - centre + 180) % 360 - 180),
                   maximum=True, subrule='clear-identity', hueCentre=centre)
        wallpaper = next(pair for pair in config['aaPairs'] if pair['id'] == 'wallpaper-edge')
        wallpaper_identity = tools['clearIdentities']['background']
        wallpaper_role = wallpaper['foreground']
        palette_checks('R4', 'wallpaper-edge', entry, wallpaper_role, palette['tools'][wallpaper_identity],
                       [wallpaper['background']])
        chroma_check('wallpaper-edge-chroma', entry, wallpaper_role, palette['tools'][wallpaper_identity],
                     subrule='wallpaper-identity')
        centre = tools['hueCentres'][wallpaper_identity]
        scalar('R4', 'wallpaper-edge-hue', entry, [wallpaper_role], 'hue-distance-degrees', rules['R4']['hueTolerance'],
               lambda values, role=wallpaper_role, centre=centre: abs((colour.lch(values[role])[2] - centre + 180) % 360 - 180),
               maximum=True, subrule='wallpaper-identity', hueCentre=centre)
        declared_cues = evidence.get('toolCues', tools['requiredVisibleCues'])
        record('R4', 'tool-icon-and-name', entry, [], 'declared-visible-cues', tools['requiredVisibleCues'],
               lambda values: (declared_cues, all(cue in declared_cues for cue in tools['requiredVisibleCues'])),
               subrule='redundant-cues', proof='declaration only; rendered presence unverified')

        for context, groups in config['groups'].items():
            for slug, role in groups.items():
                ground = next(pair['background'] for pair in config['aaPairs'] if pair['id'] == slug + '-' + context)
                palette_checks('R5', context + '-' + slug, entry, role, palette['groups'][slug], [ground])
            # BUILD-SPEC8.3 R5 and sanctioned rules.py both distinguish named groups from neutral Blank.
            named_groups = config['groupPairwiseSlugs']
            for first, second in itertools.combinations(named_groups, 2):
                refs = [groups[first], groups[second]]
                scalar('R5', context + '-' + first + '-' + second, entry, refs, 'deltaE2000', rules['R5']['deltaE'],
                       lambda values, refs=refs: colour.dE(values[refs[0]], values[refs[1]]), context=context)
            role = groups['blank']
            scalar('R5', context + '-blank-chroma', entry, [role], 'CIELCh-chroma', rules['R5']['blankChromaMax'],
                   lambda values, role=role: colour.lch(values[role])[1], maximum=True, context=context)
        for pair in config['framePairs']:
            refs = [pair['live'], pair['next']]
            for model, matrix in [('normal', None), *colour.CVD.items()]:
                floor = pair['deltaEMin'] if model == 'normal' else pair['cvdDeltaEMin']
                scalar('R6', pair['id'] + '-' + model, entry, refs, 'deltaE2000', floor,
                       lambda values, refs=refs, matrix=matrix: colour.dE(values[refs[0]], values[refs[1]], matrix),
                       model=model, severity=0 if model == 'normal' else 1)
            shape = evidence.get('frames', {}).get(pair['id'],
                        {key: pair[key] for key in ('liveStyle', 'nextStyle', 'widthPx')})
            record('R6', pair['id'] + '-shape', entry, refs, 'declared-frame-shape',
                   {key: pair[key] for key in ('liveStyle', 'nextStyle', 'widthPx')},
                   lambda values, shape=shape, pair=pair: (shape, all(shape.get(key) == pair[key]
                       for key in ('liveStyle', 'nextStyle', 'widthPx'))),
                   proof='declaration only; rendered shape/width unverified')
        if isinstance(tokens, dict):
            for role, value in tokens.items():
                try:
                    linear = tuple(map(colour.lin, colour.rgb(value)))
                except (ValueError, TypeError):
                    continue
                for model, matrix in colour.CVD.items():
                    raw = [sum(row[index] * linear[index] for index in range(3)) for row in matrix]
                    clipped = [min(1.0, max(0.0, channel)) for channel in raw]
                    if raw != clipped:
                        clipping.append({'candidateId': entry.get('id'), 'role': role, 'colour': value,
                                         'model': model, 'severity': 1.0, 'rawLinearRgb': raw, 'clippedLinearRgb': clipped})

    for first, second in itertools.combinations(entries, 2):
        identifier = str(first.get('id')) + '/' + str(second.get('id'))
        surfaces = config['mainSurfaces']
        item = {'rule': 'R7', 'id': identifier, 'candidateId': None, 'combinationIds': [first.get('id'), second.get('id')],
                'roles': surfaces, 'metric': 'main-surfaces-differing', 'floor': rules['R7']['minDifferentSurfaces']}
        try:
            comparison = compare_main_surfaces(first, second, config)
            distances, count = comparison['distances'], comparison['count']
            item.update(value=count, floorPerSurface=rules['R7']['deltaE'], distances=distances,
                        colours=[[first['tokens'][role], second['tokens'][role]] for role in surfaces],
                        passed=count >= rules['R7']['minDifferentSurfaces'])
        except (KeyError, TypeError, ValueError) as error:
            item.update(value=None, passed=False, error=str(error))
        checks.append(item)
    spread = rules['R8']
    scalar('R8', 'entry-count', None, [], 'entries', spread['minEntries'], lambda values: len(entries))
    families = Counter(str(entry.get('family', '')).strip().lower() for entry in entries)
    reserved = {name.strip().lower() for name in manifest['metadata']['familyReservedDisplayGroups']}
    scalar('R8', 'reserved-display-group-family', None, [], 'entries-using-reserved-display-group', 0,
           lambda values: sum(count for family, count in families.items() if family in reserved), maximum=True)
    scalar('R8', 'family-count', None, [], 'families-casefolded', spread['minFamilies'],
           lambda values: len(set(families) - reserved))
    for family, count in sorted(families.items()):
        scalar('R8', 'family-' + family, None, [], 'entries-per-family', spread['maxPerFamily'],
               lambda values, count=count: count, maximum=True)
    for base in ('dark', 'light'):
        count = sum(entry.get('base') == base for entry in entries)
        scalar('R8', 'base-' + base, None, [], 'base-count', spread['min' + base.title()], lambda values, count=count: count)
    return {'checks': checks, 'rulesExecuted': list(RULES), 'numericPassed': all(item['passed'] for item in checks),
            'cvdClipping': clipping}


def _report(data, manifest, stage, evidence=None):
    try:
        strict_parse(data, stage)
        structure = {'passed': True, 'parser': 'piece4 actual TypeScript strict parser', 'stage': stage}
    except ValueError as error:
        structure = {'passed': False, 'parser': 'piece4 actual TypeScript strict parser', 'stage': stage, 'error': str(error)}
    result = _run_rules(data, manifest, evidence)
    core_source = _core_source_validation(data)
    checks = result.get('checks', [])
    executed = result.get('rulesExecuted', sorted({item['rule'] for item in checks}))
    counts = {rule: {'checks': sum(item['rule'] == rule for item in checks),
                     'failed': sum(item['rule'] == rule and not item['passed'] for item in checks)} for rule in RULES}
    def margin(item):
        value, floor = item.get('value'), item.get('floor')
        if isinstance(value, (int, float)) and not isinstance(value, bool) and isinstance(floor, (int, float)):
            return floor - value if item.get('comparison') == '<=' else value - floor
        if isinstance(value, dict) and isinstance(floor, dict) and 'ratio' in floor:
            paths = [value.get('ratio', 0) / floor['ratio'] - 1,
                     value.get('deltaE', 0) / floor['deltaE'] - 1]
            if value.get('dividerContrasts') and floor.get('divider'):
                divider = floor['divider']
                paths.append(min(min(value['dividerContrasts']) / divider['contrastMin'] - 1,
                                 value['declaredWidthPx'] / divider['widthPx'] - 1))
            return max(paths)
        return 0 if item['passed'] else -math.inf

    worst = {}
    for rule in RULES:
        records = [item for item in checks if item['rule'] == rule]
        worst[rule] = sorted(records, key=lambda item: (item['passed'], margin(item)))[:5]
    rejected = set()
    for item in checks:
        if not item['passed']:
            if item.get('candidateId'):
                rejected.add(item['candidateId'])
            rejected.update(item.get('combinationIds', []))
    rejected.update(item['candidateId'] for item in core_source['errors'] if item.get('candidateId'))
    numeric_passed = bool(result.get('numericPassed')) and set(executed) == set(RULES)
    passed = numeric_passed and structure['passed'] and core_source['passed']
    blockers = _promotion_blockers(manifest)
    return {**result, 'checkerVersion': CHECKER_VERSION, 'status': 'DRAFT_INTERNAL', 'stage': stage,
            'manifestSha256': MANIFEST_SHA256, 'checkerSha256': _checker_hash(), 'inputSha256': _digest(data),
            'arrangement': data.get('arrangement'),
            'systemDefaultIds': data.get('intendedDefaultIds', data.get('defaultIds')),
            'promotionBlockers': blockers,
            'structure': structure, 'coreSource': core_source, 'rulesExecuted': executed, 'numericPassed': numeric_passed,
            'eligibleForPromotion': stage == 'analysis' and passed and not blockers,
            'passed': stage == 'promoted' and passed and not blockers,
            'promoted': stage == 'promoted' and passed and not blockers, 'ownerApproved': False, 'installed': False,
            'renderedAcceptance': False,
            'unverified': ['Visible tool icons and names', 'Actual dashed/solid frame rendering and 2px widths',
                           'Actual 2px bar-divider rendering', 'Owner acceptance of the palette catalogue', 'App integration'],
            'summary': {'totalChecks': len(checks), 'failedChecks': sum(not item['passed'] for item in checks),
                        'byRule': counts, 'worst': worst, 'rejectedCandidates': sorted(rejected),
                        'clippedRoleModels': len(result.get('cvdClipping', []))}}


def analyze_catalogue(data, manifest=None, evidence=None):
    return _report(data, _manifest(manifest), 'analysis', evidence)


def validate_catalogue(data, manifest=None, evidence=None):
    return _report(data, _manifest(manifest), 'promoted', evidence)


def promote_catalogue(data, manifest=None, evidence=None):
    manifest = _manifest(manifest)
    analysis = analyze_catalogue(data, manifest, evidence)
    if not analysis['eligibleForPromotion']:
        return {'status': 'DRAFT_INTERNAL', 'promoted': False, 'analysis': analysis,
                'ownerApproved': False, 'installed': False,
                'reason': ('Promotion unavailable: ' + ' '.join(analysis['promotionBlockers'])
                           if analysis['promotionBlockers'] else
                           'Full analysis or both-default structure failed; no fallback.')}
    promoted = copy.deepcopy(data)
    defaults = promoted.pop('intendedDefaultIds')
    promoted['defaultIds'] = defaults
    marked_ids = set(defaults.values())
    for entry in promoted['combinations']:
        entry['default'] = entry['id'] in marked_ids
    # validate_catalogue invokes the real strict v3 parser AND every full rule again.
    validation = validate_catalogue(promoted, manifest, evidence)
    result = {'status': 'DRAFT_INTERNAL', 'promoted': validation['passed'],
              'analysis': analysis, 'validation': validation, 'ownerApproved': False, 'installed': False}
    if validation['passed']:
        result['catalogue'] = promoted
    else:
        result['reason'] = 'The required post-parse full check failed; promotion revoked.'
    return result


def exit_code(operation, result):
    key = {'analyze': 'eligibleForPromotion', 'validate': 'passed', 'promote': 'promoted'}[operation]
    return 0 if result.get(key) is True else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation', choices=('analyze', 'validate', 'promote'))
    parser.add_argument('--input', required=True)
    parser.add_argument('--report', required=True)
    parser.add_argument('--manifest', default=str(MANIFEST_PATH))
    parser.add_argument('--evidence')
    parser.add_argument('--draft-promoted-output')
    args = parser.parse_args()
    manifest = load_manifest(args.manifest)
    data = json.loads(Path(args.input).read_text())
    evidence = json.loads(Path(args.evidence).read_text()) if args.evidence else None
    function = {'analyze': analyze_catalogue, 'validate': validate_catalogue, 'promote': promote_catalogue}[args.operation]
    result = function(data, manifest, evidence)
    Path(args.report).write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    if args.draft_promoted_output and result.get('promoted') and 'catalogue' in result:
        Path(args.draft_promoted_output).write_text(json.dumps(result['catalogue'], indent=2, allow_nan=False) + '\n')
    accepted = exit_code(args.operation, result) == 0
    print(json.dumps({'status': 'DRAFT_INTERNAL_ONLY', 'operation': args.operation, 'accepted': accepted,
                      'ownerApproved': False, 'installed': False, 'report': args.report}))
    return exit_code(args.operation, result)


if __name__ == '__main__':
    raise SystemExit(main())
