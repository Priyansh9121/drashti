"""Sixteen actual source inventories, contexts and gates; no borrowed checker."""
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / 'src/shared/appearance'
spec = importlib.util.spec_from_file_location('ui29_r6_validator', HERE / 'validator.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
IDS = ('console', 'night', 'daylight', 'mirror', 'slides-first', 'studio', 'big-live', 'cue-list',
       'companion-desk', 'reading-desk', 'media-workbench', 'laptop-deck',
       'lyrics-desk', 'video-watch', 'stage-cues', 'room-to-read',
       'cross-desk', 'inner-spine', 'broadcast-bridge', 'paired-bays')
NEW = {'companion-desk': (145, 139, 9, 6), 'reading-desk': (138, 135, 4, 6),
       'media-workbench': (145, 139, 6, 8), 'laptop-deck': (145, 139, 7, 5),
       'lyrics-desk': (144, 141, 6, 6), 'video-watch': (145, 139, 9, 6),
       'stage-cues': (147, 146, 5, 6), 'room-to-read': (138, 135, 6, 6)}


class ManifestRevision6Tests(unittest.TestCase):
    def manifest(self):
        manifest = subject.load_manifest()
        self.assertEqual(tuple(manifest['arrangements']), IDS,
                         'The actual pinned source must publish all20 approved IDs.')
        return manifest

    def test_current_revision10_pin_preserves_all_eight_historical_numeric_contracts(self):
        current = self.manifest()
        self.assertEqual((current['version'], current['revision']), (3, 10))
        self.assertEqual(subject.MANIFEST_SHA256, '759169aa3696f66ed8f9c2b2b21f7965de9d3adcc299e4ab2585db807e7af942')
        previous = json.loads((SOURCE / 'combination-manifest.v3-r5.json').read_text())
        self.assertEqual(current['sharedPalette'], previous['sharedPalette'])
        self.assertEqual(current['metadata']['core']['entries'], previous['metadata']['core']['entries'])
        self.assertEqual(current['metadata']['promotion'], previous['metadata']['promotion'])
        for arrangement, old in previous['arrangements'].items():
            config = current['arrangements'][arrangement]
            self.assertEqual((config['revision'], config['roleInventoryRevision']), (10, 5))
            self.assertEqual({key: value for key, value in config.items() if key not in ('revision', 'roleInventoryRevision')},
                             {key: value for key, value in old.items() if key not in ('revision', 'roleInventoryRevision')})
        self.assertEqual(hashlib.sha256((SOURCE / 'combination-manifest.v3-r5.json').read_bytes()).hexdigest(),
                         '22e08d23fa27a707220659949e08c08aebc0c117ea30cec43e2b5a30dc31a46d')
        with self.assertRaises(ValueError):
            subject.load_manifest(SOURCE / 'combination-manifest.v3-r5.json')

    def test_every_new_inventory_runs_all_actual_pairs_and_retains_strict_rail_contacts(self):
        manifest = self.manifest()
        for arrangement, (roles, aa, main, bars) in NEW.items():
            with self.subTest(arrangement=arrangement):
                config = manifest['arrangements'][arrangement]
                self.assertEqual(len(config['roles']), roles)
                self.assertEqual(len(config['aaPairs']), aa)
                self.assertEqual(sum(pair['kind'] == 'main' for pair in config['zonePairs']), main)
                self.assertEqual(sum(pair['kind'] == 'bar' for pair in config['zonePairs']), bars)
                self.assertTrue(all(pair['divider'] is None for pair in config['zonePairs'] if pair['kind'] == 'main'))
                entry = {'id': 'fixture', 'name': 'Source coverage fixture', 'family': 'Fixture', 'base': 'dark',
                         'arrangement': arrangement, 'default': False, 'tokens': {role: '#000000' for role in config['roles']}}
                self.assertEqual(subject.strict_parse(entry, 'candidate')['arrangement'], arrangement)
                report = subject._run_rules({'arrangement': arrangement, 'combinations': [entry]}, manifest)
                self.assertEqual(set(report['rulesExecuted']), set(subject.RULES))
                self.assertEqual(sum(item['rule'] == 'R1' for item in report['checks']), aa)
                self.assertEqual(sum(item['rule'] == 'R2' for item in report['checks']), main + bars)
                self.assertFalse(report['numericPassed'], 'Black fixture coverage must never become numerical acceptance.')
                self.assertEqual(sum(item['rule'] == 'R6' and item['id'] == 'card-live-next-normal' for item in report['checks']), 1)
                self.assertFalse(any(item['id'] == 'preview-live-next-normal' for item in report['checks']))

    def test_actual_contexts_and_core_source_gate_cover_each_new_id(self):
        manifest = self.manifest()
        for arrangement in NEW:
            with self.subTest(arrangement=arrangement):
                config = manifest['arrangements'][arrangement]
                chrome = '--zone-right-surface' if arrangement == 'reading-desk' else '--zone-top-surface'
                self.assertEqual(config['tools']['grounds']['chrome'], [chrome])
                tool_band = '--zone-side-band' if arrangement in ('companion-desk', 'media-workbench', 'laptop-deck', 'video-watch') else '--zone-right-band'
                self.assertEqual(config['tools']['grounds']['live'], [tool_band])
                wallpaper = next(pair for pair in config['aaPairs'] if pair['id'] == 'wallpaper-edge')
                self.assertEqual(wallpaper['background'], '--zone-right-surface' if arrangement == 'stage-cues' else '--zone-left-surface')
                bases = subject._core_bases(arrangement)
                self.assertEqual([entry['id'] for entry in bases], [entry['id'] for entry in manifest['metadata']['core']['entries']])
                self.assertTrue(all(set(entry['tokens']) <= set(config['roles']) for entry in bases))
                data = {'arrangement': arrangement, 'combinations': json.loads(json.dumps(bases))}
                self.assertTrue(subject._core_source_validation(data)['passed'])
                role = '--zone-side-surface' if '--zone-side-surface' in bases[0]['tokens'] else '--zone-left-surface'
                expected = bases[0]['tokens'][role]
                data['combinations'][0]['tokens'][role] = '#010101'
                result = subject._core_source_validation(data)
                self.assertFalse(result['passed'])
                self.assertEqual(len(result['errors']), 1)
                self.assertEqual(result['errors'][0]['expected'], expected)


if __name__ == '__main__':
    unittest.main(verbosity=2)
