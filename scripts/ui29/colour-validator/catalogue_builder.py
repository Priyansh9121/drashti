"""Owned A/C and I-L core completion through the sole validator, never a checker fork.

Approved core values come from piece 4's real adapter. The remaining roles are
explicit construction choices. A complete map still requires full validation.
"""
import argparse
from collections import Counter
from functools import lru_cache
import importlib.util
import json
from pathlib import Path
import random

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ui29_builder_validator', HERE / 'validator.py')
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)
colour = validator.colour
OWNED_ARRANGEMENTS = ('console', 'daylight', 'companion-desk', 'reading-desk', 'media-workbench', 'laptop-deck')

FAMILIES = (
    ('mandir', 'Mandir', 65, ('Lamp Court', 'Temple Stone', 'Golden Prayer', 'Saffron Hall', 'Brass Canopy'), 'ddlll'),
    ('night', 'Deep night', 275, ('Observatory', 'Night Harbour', 'Moon Atlas', 'Quiet Theatre', 'Northern Watch'), 'ddddd'),
    ('day', 'Daylight', 220, ('Open Sky', 'Sunlit Atrium', 'Porcelain Room', 'Paper Terrace', 'Cloud Gallery'), 'lllll'),
    ('pastel', 'Pastel', 325, ('Lilac Window', 'Sea Glass', 'Peach Blossom', 'Pistachio Room', 'Rose Quartz'), 'lllll'),
    ('jewel', 'Jewel', 150, ('Emerald Court', 'Sapphire Hall', 'Amethyst Chamber', 'Peacock Enamel', 'Opal Pavilion'), 'ddddl'),
    ('earth', 'Earth', 90, ('Basalt Garden', 'Terracotta Kiln', 'Olive Grove', 'Sandstone Steps', 'Copper Workshop'), 'dddll'),
    ('festival', 'Festival', 35, ('Lantern Court', 'Rangoli Evening', 'Silk Pavilion', 'Garden Gathering', 'Colour Bazaar'), 'dddll'),
    ('season', 'Seasonal', 185, ('Monsoon Veranda', 'Winter Glass', 'Summer Canopy', 'Autumn Orchard', 'Spring Terrace'), 'dddll'),
)

# Explicit A/C construction metadata; the shared Default display group is separate.
CORE_FAMILIES = {
    'black': 'Deep night', 'white': 'Daylight', 'graphite': 'Deep night',
    'slate': 'Deep night', 'ash': 'Daylight', 'saffron': 'Mandir',
    'teal': 'Jewel', 'indigo': 'Jewel', 'plum': 'Jewel', 'rich-gold': 'Mandir',
}


def _require_arrangement(arrangement):
    if arrangement not in OWNED_ARRANGEMENTS:
        raise ValueError('This builder owns only A/C and I-L; no peer catalogue is borrowed.')


def _pick(pair, ground):
    return pair[validator._select_shade(pair, ground)]


def _glyph(ground):
    return max(('#121316', '#ffffff'), key=lambda item: colour.ratio(item, ground))


def _muted(ground, text):
    choices = ('#c8ccd3', '#d9dde2', '#f2f3f5', '#ffffff') if colour.lum(text) > 0.5 else ('#3d4450', '#242a33', '#14171c', '#000000')
    return next(value for value in choices if colour.ratio(value, ground) >= 4.5)


def complete_tokens(arrangement, supplied):
    _require_arrangement(arrangement)
    manifest = validator.load_manifest()
    config, palette = manifest['arrangements'][arrangement], manifest['sharedPalette']
    tokens = dict(supplied)
    tokens.setdefault('--zone-bar-surface', tokens['--zone-top-surface'])
    tokens.setdefault('--zone-bar-band', tokens['--zone-top-band'])
    for zone in ('top', 'left', 'middle', 'right', 'side', 'desk', 'bar'):
        prefix = '--zone-' + zone + '-'
        if prefix + 'surface' not in config['roles']:
            continue
        if prefix + 'surface' not in tokens or prefix + 'band' not in tokens:
            raise ValueError('An owned proposal must provide every literal declared ground/band: ' + prefix)
        ground = tokens[prefix + 'surface']
        if zone == 'desk':
            tokens.setdefault(prefix + 'text', tokens['--zone-right-text'])
            tokens.setdefault(prefix + 'muted', tokens['--zone-right-muted'])
        elif zone == 'bar':
            tokens.setdefault(prefix + 'text', max(('#f2f3f5', '#14171c'), key=lambda value: colour.ratio(value, ground)))
        tokens.setdefault(prefix + 'text', max(('#f2f3f5', '#14171c'), key=lambda value: colour.ratio(value, ground)))
        tokens.setdefault(prefix + 'muted', _muted(ground, tokens[prefix + 'text']))
        text = tokens[prefix + 'text']
        band = tokens[prefix + 'band']
        tokens.setdefault(prefix + 'on-band', text if colour.ratio(text, band) >= 4.5 else _glyph(band))
        tokens.setdefault(prefix + 'edge', tokens[prefix + 'muted'])
        tokens.setdefault(prefix + 'line', ground)
    tokens.setdefault('--zone-middle-card', '#1f2228')
    tokens.setdefault('--zone-middle-on-card', '#f2f3f5')
    tokens.setdefault('--zone-right-live-label', '#d42a31')
    tokens.setdefault('--zone-right-on-live-label', '#ffffff')
    tokens.setdefault('--zone-right-live-edge', '#ff5c5c')
    tokens.setdefault('--zone-right-next-text', '#f29a3a')
    tokens.setdefault('--zone-desk-meter', '#4cc26a')
    tokens.setdefault('--zone-desk-meter-hot', '#f2b23e')
    tokens.setdefault('--zone-bar-blackout', '#000000')
    tokens.setdefault('--zone-bar-on-blackout', '#ffffff')
    tokens.setdefault('--frame-live-on-card', '#ff5c5c')
    tokens.setdefault('--frame-next-on-card', '#f29a3a')
    for context, grounds in config['tools']['grounds'].items():
        for tool, pair in palette['tools'].items():
            tokens.setdefault('--tool-' + tool + '-' + context, _pick(pair, tokens[grounds[0]]))
    for tool in palette['tools']:
        tokens.setdefault('--tool-' + tool + '-on-chrome', _glyph(tokens['--tool-' + tool + '-chrome']))
    for context, groups in config['groups'].items():
        for slug, role in groups.items():
            ground = next(pair['background'] for pair in config['aaPairs'] if pair['id'] == slug + '-' + context)
            tokens.setdefault(role, _pick(palette['groups'][slug], tokens[ground]))
    tokens.setdefault('--clear-all-edge', tokens['--zone-bar-text'])
    tokens.setdefault('--clear-slide-edge', _pick({'light': '#e9e6e1', 'deep': '#2b2f36'}, tokens['--zone-bar-surface']))
    for slug, tool in config['tools']['clearIdentities'].items():
        tokens.setdefault('--clear-' + slug + '-edge', _pick(palette['tools'][tool], tokens['--zone-bar-surface']))
    wallpaper_ground = next(pair['background'] for pair in config['aaPairs'] if pair['id'] == 'wallpaper-chosen-frame')
    tokens.setdefault('--wallpaper-chosen-edge', _pick(palette['tools']['messages'], tokens[wallpaper_ground]))
    tokens.setdefault('--wallpaper-on-chosen', _glyph(tokens['--wallpaper-chosen-edge']))
    edge_ground = next(pair['background'] for pair in config['aaPairs'] if pair['id'] == 'wallpaper-edge')
    tokens.setdefault('--wallpaper-edge', _pick(palette['tools'][config['tools']['clearIdentities']['background']],
                                               tokens[edge_ground]))
    tokens.setdefault('--wallpaper-toggle-fill', tokens['--zone-right-live-label'])
    tokens.setdefault('--wallpaper-on-toggle', _glyph(tokens['--wallpaper-toggle-fill']))
    if arrangement not in ('console', 'daylight'):
        # First-time completion of unsupplied roles only. Actual acceptance remains
        # the sole validator's full R2 pass; no main pair gains an escape here.
        dividers = {pair['divider']['role'] for pair in config['zonePairs']
                    if pair['kind'] == 'bar' and pair['divider'] is not None}
        for role in dividers - supplied.keys():
            needs = [pair for pair in config['zonePairs'] if pair['kind'] == 'bar'
                     and pair['divider'] is not None and pair['divider']['role'] == role
                     and colour.ratio(tokens[pair['left']], tokens[pair['right']]) < pair['ratioMin']
                     and colour.dE(tokens[pair['left']], tokens[pair['right']]) < pair['deltaEMin']]
            if not needs:
                continue
            # Reuse existing word colours; never rewrite a supplied canonical line.
            candidates = dict.fromkeys((tokens['--zone-bar-text'], tokens['--zone-top-text']))
            passing = next((value for value in candidates if all(
                colour.ratio(value, tokens[ground]) >= pair['divider']['contrastMin']
                for pair in needs for ground in (pair['left'], pair['right']))), None)
            if passing is not None:
                tokens[role] = passing
    if set(tokens) != set(config['roles']):
        raise ValueError('Constructed roles differ from the exact canonical inventory: ' + str(set(tokens) ^ set(config['roles'])))
    return dict(sorted(tokens.items()))


@lru_cache(maxsize=len(OWNED_ARRANGEMENTS))
def _core_entries(arrangement):
    manifest = validator.load_manifest()
    entries = []
    for core in manifest['metadata']['core']['entries']:
        basis = validator.strict_parse({'arrangement': arrangement, 'id': core['id']}, 'core-basis')
        entries.append({'id': basis['id'], 'name': basis['name'], 'base': basis['base'],
                        'family': CORE_FAMILIES[core['id']], 'arrangement': arrangement, 'default': False,
                        'tokens': complete_tokens(arrangement, basis['tokens'])})
    return entries


def core_entries(arrangement):
    _require_arrangement(arrangement)
    # Independent copies prevent later search/construction from mutating approved core data.
    return json.loads(json.dumps(_core_entries(arrangement)))


def _lch(rng, lightness, chroma, hue):
    for _ in range(40):
        value = colour.lch_hex(rng.uniform(*lightness), rng.uniform(*chroma), (hue + rng.uniform(-50, 50)) % 360)
        if value is not None:
            return value
    return None


def propose(arrangement, base, hue, rng):
    light = base == 'light'
    surfaces = {
        'top': _lch(rng, (3, 32), (8, 40), hue + 180),
        'left': _lch(rng, (85, 98) if light else (3, 16), (8, 26), hue),
        'middle': _lch(rng, (80, 96) if light or rng.random() < 0.35 else (27, 34), (10, 35), hue + 85),
        'right': _lch(rng, (2, 16), (8, 28), hue + 240),
        'desk': _lch(rng, (24, 33), (12, 36), hue + 160),
    }
    if any(value is None for value in surfaces.values()):
        return None
    surfaces['bar'] = surfaces['left'] if light else surfaces['top']
    supplied = {}
    for zone, value in surfaces.items():
        ll, cc, hh = colour.lch(value)
        band_l = ll - rng.uniform(7, 12) if ll > 70 else ll + rng.uniform(8, 14)
        band = colour.lch_hex(band_l, cc * 0.6, hh)
        if band is None:
            return None
        supplied['--zone-' + zone + '-surface'] = value
        supplied['--zone-' + zone + '-band'] = band
    ll, cc, hh = colour.lch(surfaces['left'])
    selected = colour.lch_hex(min(97, ll + 3) if light else min(18, ll + 3), cc * 0.7, hh)
    if selected is None:
        return None
    supplied['--zone-left-selected'] = selected
    palette = validator.load_manifest()['sharedPalette']['tools']
    supplied['--zone-left-selected-edge'] = _pick(palette['messages'], selected)
    for zone in ('top', 'bar'):
        supplied['--zone-' + zone + '-line'] = _glyph(surfaces[zone])
    return complete_tokens(arrangement, supplied)


def build(arrangement, attempts, seed, output, report_path, rejection_path):
    _require_arrangement(arrangement)
    manifest = validator.load_manifest()
    config = manifest['arrangements'][arrangement]
    rng = random.Random(seed)
    entries = core_entries(arrangement)
    rejected = Counter()
    used = 0
    for slug, family, hue, names, bases in FAMILIES:
        for name, base_code in zip(names, bases):
            identifier = arrangement + '-' + slug + '-' + name.lower().replace(' ', '-')
            accepted = None
            while used < attempts:
                used += 1
                tokens = propose(arrangement, 'light' if base_code == 'l' else 'dark', hue, rng)
                if tokens is None:
                    rejected['construction-out-of-gamut'] += 1
                    continue
                entry = {'id': identifier, 'name': name, 'family': family, 'base': 'light' if base_code == 'l' else 'dark',
                         'arrangement': arrangement, 'default': False, 'tokens': tokens}
                if any(not validator.compare_main_surfaces(entry, earlier, config)['passed'] for earlier in entries):
                    rejected['R7-construction-selection'] += 1
                    continue
                # Whole-catalogue R8/R7 remain mandatory in the final common analysis below.
                probe = validator._run_rules({'arrangement': arrangement, 'combinations': [entry]}, manifest)
                failures = [item for item in probe['checks'] if item.get('candidateId') == identifier and not item['passed']]
                if failures:
                    for failure in failures:
                        rejected[failure['rule'] + ':' + failure['id']] += 1
                    continue
                accepted = entry
                break
            if accepted is None:
                break
            entries.append(accepted)
            print(json.dumps({'arrangement': arrangement, 'constructed': len(entries), 'attempts': used,
                              'id': accepted['id']}), flush=True)
        if used >= attempts:
            break
    data = {'version': 3, 'status': 'draft', 'arrangement': arrangement,
            'intendedDefaultIds': {'dark': 'black', 'light': 'white'}, 'combinations': entries}
    Path(output).parent.mkdir(parents=True, exist_ok=True)
    Path(output).write_text(json.dumps(data, indent=2) + '\n')
    report = validator.analyze_catalogue(data, manifest)
    Path(report_path).write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
    rejection = {'arrangement': arrangement, 'attemptBudget': attempts, 'attemptsUsed': used, 'seed': seed,
                 'constructedEntries': len(entries), 'searchRejections': dict(rejected.most_common()),
                 'accepted': report['eligibleForPromotion'], 'sourceManifestSha256': validator.MANIFEST_SHA256,
                 'checkerSha256': report['checkerSha256'], 'inputSha256': report['inputSha256']}
    Path(rejection_path).write_text(json.dumps(rejection, indent=2) + '\n')
    print(json.dumps({'arrangement': arrangement, 'entries': len(entries), 'attempts': used,
                      'summary': report['summary']['byRule'], 'numericPassed': report['numericPassed'],
                      'promotionBlockers': report['promotionBlockers']}), flush=True)
    return 0 if report['eligibleForPromotion'] else 1


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--arrangement', choices=('console', 'daylight'), required=True)
    parser.add_argument('--attempts', type=int, required=True)
    parser.add_argument('--seed', type=int, required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--report', required=True)
    parser.add_argument('--rejections', required=True)
    args = parser.parse_args()
    return build(args.arrangement, args.attempts, args.seed, args.output, args.report, args.rejections)


if __name__ == '__main__':
    raise SystemExit(main())
