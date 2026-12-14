"""Consume the canonical twenty actual inventories without a mapping or math fork."""
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / 'src/shared/appearance'
spec = importlib.util.spec_from_file_location('ui29_r7_validator', HERE / 'validator.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
IDS = ('console', 'night', 'daylight', 'mirror', 'slides-first', 'studio', 'big-live', 'cue-list',
       'companion-desk', 'reading-desk', 'media-workbench', 'laptop-deck',
       'lyrics-desk', 'video-watch', 'stage-cues', 'room-to-read',
       'cross-desk', 'inner-spine', 'broadcast-bridge', 'paired-bays')
NEW = {'cross-desk': (145, 140, 6, 6), 'inner-spine': (151, 145, 6, 8),
       'broadcast-bridge': (145, 139, 8, 4), 'paired-bays': (145, 140, 7, 7)}
PIN = 'fcf7d446d4d169af8cf54130eb93d16bd32c96663d8b3acd94d2449c17d2babc'


class ManifestRevision7Tests(unittest.TestCase):
    def manifest(self):
        manifest = subject.load_manifest()
        self.assertEqual(tuple(manifest['arrangements']), IDS,
                         'The sole checker must consume the canonical twenty actual IDs first.')
        return manifest

    def test_current_pin_retains_exact_revision7_snapshot_and_every_prior_numeric_contract(self):
        latest = self.manifest()
        self.assertEqual((latest['version'], latest['revision']), (3, 10))
        self.assertEqual(subject.MANIFEST_SHA256, '759169aa3696f66ed8f9c2b2b21f7965de9d3adcc299e4ab2585db807e7af942')
        current = json.loads((SOURCE / 'combination-manifest.v3-r7.json').read_text())
        self.assertEqual((current['version'], current['revision']), (3, 7))
        self.assertEqual(hashlib.sha256((SOURCE / 'combination-manifest.v3-r7.json').read_bytes()).hexdigest(), PIN)
        previous = json.loads((SOURCE / 'combination-manifest.v3-r6.json').read_text())
        self.assertEqual(current['sharedPalette'], previous['sharedPalette'])
        self.assertEqual(current['metadata']['roleInventoryRevision'], 5)
        self.assertEqual(previous['metadata']['roleInventoryRevision'], 4)
        self.assertEqual({key: value for key, value in current['metadata'].items() if key != 'roleInventoryRevision'},
                         {key: value for key, value in previous['metadata'].items() if key != 'roleInventoryRevision'})
        self.assertEqual(current['source']['approvedAdditionalExpansion']['sha256'],
                         '6b1e3fe34a72b3a5d3116c708f39626a3581ab972a8cf9a1f1d0f747a7c95a9c')
        self.assertEqual({key: value for key, value in current['source'].items() if key != 'approvedAdditionalExpansion'},
                         previous['source'])
        for arrangement, old in previous['arrangements'].items():
            config = current['arrangements'][arrangement]
            self.assertEqual((config['revision'], config['roleInventoryRevision']), (7, 5))
            self.assertEqual({key: value for key, value in config.items() if key not in ('revision', 'roleInventoryRevision')},
                             {key: value for key, value in old.items() if key not in ('revision', 'roleInventoryRevision')})
        self.assertEqual(hashlib.sha256((SOURCE / 'combination-manifest.v3-r6.json').read_bytes()).hexdigest(),
                         '1a12c7f3b72cba9d21cd32f0b4a9369bed6b123924536c80cca06aae0533d1c7')
        with self.assertRaises(ValueError):
            subject.load_manifest(SOURCE / 'combination-manifest.v3-r6.json')

    def test_four_actual_q_to_t_inventories_execute_every_pair_without_main_divider_escape(self):
        manifest = self.manifest()
        for arrangement, (roles, aa, main, bars) in NEW.items():
            with self.subTest(arrangement=arrangement):
                config = manifest['arrangements'][arrangement]
                self.assertEqual(len(config['roles']), roles)
                self.assertEqual(len(config['aaPairs']), aa)
                self.assertEqual(sum(pair['kind'] == 'main' for pair in config['zonePairs']), main)
                self.assertEqual(sum(pair['kind'] == 'bar' for pair in config['zonePairs']), bars)
                self.assertTrue(all(pair['divider'] is None for pair in config['zonePairs'] if pair['kind'] == 'main'))
                entry = {'id': 'fixture', 'name': 'Actual Q to T coverage fixture', 'family': 'Fixture', 'base': 'dark',
                         'arrangement': arrangement, 'default': False, 'tokens': {role: '#000000' for role in config['roles']}}
                self.assertEqual(subject.strict_parse(entry, 'candidate')['arrangement'], arrangement)
                report = subject._run_rules({'arrangement': arrangement, 'combinations': [entry]}, manifest)
                self.assertEqual(set(report['rulesExecuted']), set(subject.RULES))
                self.assertEqual(sum(item['rule'] == 'R1' for item in report['checks']), aa)
                self.assertEqual(sum(item['rule'] == 'R2' for item in report['checks']), main + bars)
                self.assertFalse(report['numericPassed'], 'Coverage fixtures cannot claim numeric acceptance.')
                self.assertFalse(any(item['id'] == 'preview-live-next-normal' for item in report['checks']))

    def test_qt_actual_wallpaper_tool_contexts_and_source_gate_reject_a_protected_core_change(self):
        manifest = self.manifest()
        for arrangement in NEW:
            with self.subTest(arrangement=arrangement):
                config = manifest['arrangements'][arrangement]
                self.assertEqual(config['tools']['grounds']['chrome'], ['--zone-top-surface'])
                self.assertEqual(config['tools']['grounds']['live'], ['--zone-side-band'])
                wallpaper_zone = {'cross-desk': 'side', 'paired-bays': 'middle'}.get(arrangement, 'left')
                wallpaper = next(pair for pair in config['aaPairs'] if pair['id'] == 'wallpaper-edge')
                self.assertEqual(wallpaper['background'], '--zone-' + wallpaper_zone + '-surface')
                bases = subject._core_bases(arrangement)
                self.assertEqual([entry['id'] for entry in bases], [entry['id'] for entry in manifest['metadata']['core']['entries']])
                self.assertTrue(all(set(entry['tokens']) <= set(config['roles']) for entry in bases))
                data = {'arrangement': arrangement, 'combinations': json.loads(json.dumps(bases))}
                self.assertTrue(subject._core_source_validation(data)['passed'])
                role = '--zone-side-surface'
                expected = bases[0]['tokens'][role]
                data['combinations'][0]['tokens'][role] = '#010101'
                result = subject._core_source_validation(data)
                self.assertFalse(result['passed'])
                self.assertEqual(len(result['errors']), 1)
                self.assertEqual(result['errors'][0]['expected'], expected)


if __name__ == '__main__':
    unittest.main(verbosity=2)
