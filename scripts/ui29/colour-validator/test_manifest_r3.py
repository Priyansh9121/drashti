"""Revision-3 actual Wallpaper roles, explicit identity membership and full AA coverage."""
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ui29_r3_validator', HERE / 'validator.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
PREVIOUS = json.loads((HERE.parents[2] / 'src/shared/appearance/combination-manifest.v3-r3.json').read_text())
MANIFEST = subject.load_manifest()


def pool(arrangement='console'):
    return {'arrangement': arrangement, 'combinations': [{'id': 'probe',
        'tokens': {role: '#000000' for role in MANIFEST['arrangements'][arrangement]['roles']}}]}


class ManifestRevision3Tests(unittest.TestCase):
    def test_revision3_pairs_and_roles_are_preserved_without_historical_pin_acceptance(self):
        current = subject.load_manifest()
        self.assertEqual(current['revision'], 11)
        self.assertEqual(current['sharedPalette'], PREVIOUS['sharedPalette'])
        for arrangement, config in PREVIOUS['arrangements'].items():
            for field in ('roles', 'aaPairs', 'rules', 'tools', 'groups', 'framePairs', 'tintChroma'):
                self.assertEqual(current['arrangements'][arrangement][field], config[field])
        with self.assertRaises(ValueError):
            subject.load_manifest(HERE.parents[2] / 'src/shared/appearance/combination-manifest.v3-r3.json')

    def test_reserved_membership_is_exact_and_includes_new_wallpaper_red(self):
        report = subject._run_rules(pool(), MANIFEST)
        checks = [item for item in report['checks'] if item.get('subrule') == 'reserved'
                  and '--wallpaper-toggle-fill' in item['roles']]
        self.assertEqual(len(checks), 4 * 8)
        self.assertTrue(all(item['floor'] == 15 for item in checks))
        self.assertFalse(any(item['id'].startswith(context + '-slate-reserved')
                             for context in ('chrome', 'list', 'live', 'desk') for item in checks))

    def test_new_wallpaper_edge_preserves_actual_value_and_checks_its_actual_column(self):
        for arrangement, ground in [('console', '--zone-left-surface'), ('mirror', '--zone-right-surface')]:
            with self.subTest(arrangement=arrangement):
                data = pool(arrangement)
                data['combinations'][0]['tokens'].update({ground: '#ffffff', '--wallpaper-edge': '#87b88d'})
                report = subject._run_rules(data, MANIFEST)
                checks = [item for item in report['checks'] if item['id'] == 'wallpaper-edge-shared-shade']
                self.assertEqual(len(checks), 1)
                self.assertEqual(checks[0]['roles'], ['--wallpaper-edge', ground])
                self.assertEqual(checks[0]['colours'], ['#87b88d', '#ffffff'])
                self.assertFalse(checks[0]['passed'])
                self.assertEqual(checks[0]['value']['expectedColour'], '#1a682a')

    def test_actual_picker_word_and_count_pairs_keep_four_point_five(self):
        for arrangement, config in MANIFEST['arrangements'].items():
            zone = {'mirror': 'right', 'stage-cues': 'right', 'cross-desk': 'side', 'paired-bays': 'middle'}.get(arrangement, 'left')
            prefix = '--zone-' + zone + '-'
            expected = {(prefix + 'muted', prefix + 'band', 4.5),
                        (prefix + 'text', prefix + 'surface', 4.5),
                        (prefix + 'muted', prefix + 'surface', 4.5),
                        ('--wallpaper-on-toggle', '--wallpaper-toggle-fill', 4.5)}
            if zone != 'left':
                expected.add((prefix + 'text', prefix + 'band', 4.5))
            declared = {(pair['foreground'], pair['background'], pair['floor']) for pair in config['aaPairs']}
            self.assertTrue(expected <= declared, arrangement)
            report = subject._run_rules(pool(arrangement), MANIFEST)
            self.assertEqual(sum(item['rule'] == 'R1' for item in report['checks']), len(config['aaPairs']))


if __name__ == '__main__':
    unittest.main(verbosity=2)
