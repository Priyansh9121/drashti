"""Consume only the approved revision-five source; retain every numeric floor."""
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / 'src/shared/appearance'
spec = importlib.util.spec_from_file_location('ui29_r5_validator', HERE / 'validator.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)

APPROVED_C_TINTS = {
    'black': {'left': '#353035', 'middle': '#545852', 'right': '#000900'},
    'white': {'left': '#f8fef7', 'middle': '#c4c0c7', 'right': '#000900'},
    'graphite': {'left': '#303530', 'middle': '#d0d7d1', 'right': '#000900'},
    'slate': {'left': '#00010b'},
    'ash': {'left': '#c6ccc5', 'middle': '#fff8ff', 'right': '#242a26'},
    'saffron': {'left': '#f9fff8'},
    'teal': {'middle': '#50544e', 'right': '#161e1c'},
    'indigo': {'left': '#fef8ff', 'right': '#070710'},
    'plum': {},
    'rich-gold': {'right': '#16140d'},
}


class ManifestRevision5Tests(unittest.TestCase):
    def test_revision5_contract_is_preserved_under_the_current_revision11_pin(self):
        current = subject.load_manifest()
        self.assertEqual(current['revision'], 11)
        self.assertEqual(subject.MANIFEST_SHA256,
                         '731e15474d31180c050d6c08c8fd44656abcbc26efbe6e31a41aededcb797054')
        previous = json.loads((SOURCE / 'combination-manifest.v3-r4.json').read_text())
        for arrangement, original in previous['arrangements'].items():
            config = current['arrangements'][arrangement]
            self.assertEqual((config['revision'], config['roleInventoryRevision']), (11, 5))
            self.assertEqual({key: value for key, value in config.items() if key not in ('revision', 'roleInventoryRevision')},
                             {key: value for key, value in original.items() if key not in ('revision', 'roleInventoryRevision')})
        self.assertEqual(current['sharedPalette'], previous['sharedPalette'])
        self.assertEqual(current['metadata']['promotion'], previous['metadata']['promotion'])
        self.assertEqual(current['metadata']['core']['derivedRevision'], 3)
        self.assertIn('C-only', current['source']['daylightTintRuling'])
        with self.assertRaises(ValueError):
            subject.load_manifest(SOURCE / 'combination-manifest.v3-r4.json')

    def test_actual_adapter_applies_exact_nineteen_c_tints_and_twenty_derived_red_fills(self):
        original = json.loads((SOURCE / 'core-surface-basis.v1.json').read_text())
        changes = reds = 0
        # This historical r5 correction matrix protects its original eight arrangements.
        # The additional eight actual r6 adapters have their own independent coverage.
        for arrangement in json.loads((SOURCE / 'combination-manifest.v3-r5.json').read_text())['arrangements']:
            bases = subject._core_bases(arrangement)
            for actual, initial in zip(bases, original['sets']):
                self.assertEqual(actual['id'], initial['id'])
                expected = {**initial['tokens'], **((initial['bdLive'] or {}) if arrangement in ('night', 'mirror') else {})}
                tints = APPROVED_C_TINTS[actual['id']] if arrangement == 'daylight' else {}
                for role, value in expected.items():
                    if not role.endswith(('-surface', '-band')) or (role.startswith('--zone-side-') and arrangement not in ('studio', 'big-live')):
                        continue
                    zone = role.removeprefix('--zone-').removesuffix('-surface')
                    if role.endswith('-surface') and zone in tints:
                        self.assertEqual(actual['tokens'][role], tints[zone], (arrangement, actual['id'], role))
                        self.assertGreaterEqual(subject.colour.lch(actual['tokens'][role])[1], 4)
                        changes += 1
                    else:
                        self.assertEqual(actual['tokens'][role], value, (arrangement, actual['id'], role))
                if actual['id'] in ('teal', 'plum'):
                    red = {'teal': '#f53d35', 'plum': '#ee3a33'} if arrangement == 'mirror' else {'teal': '#ef3a33', 'plum': '#fe453b'}
                    self.assertEqual(actual['tokens']['--wallpaper-toggle-fill'], red[actual['id']])
                    reds += 1
                    if arrangement in ('night', 'mirror'):
                        self.assertEqual(actual['tokens']['--zone-right-live-label'], {'teal': '#f53d35', 'plum': '#ee3a33'}[actual['id']])
                        reds += 1
        self.assertEqual(changes, 19)
        self.assertEqual(reds, 20)

    def test_source_gate_rejects_historical_neutral_c_ground(self):
        entries = subject._core_bases('daylight')
        data = {'arrangement': 'daylight', 'combinations': json.loads(json.dumps(entries))}
        data['combinations'][0]['tokens']['--zone-left-surface'] = '#333333'
        result = subject._core_source_validation(data)
        self.assertFalse(result['passed'])
        self.assertEqual(len(result['errors']), 1)
        self.assertEqual(result['errors'][0]['expected'], '#353035')

    def test_historical_source_snapshots_remain_byte_exact(self):
        expected = {
            'combination-manifest.v3-r3.json': '3e57734d9bbaba18aefa25837ad1bd8ab79d132ba6164427f5b5f4cbc27e3798',
            'combination-manifest.v3-r4.json': 'b2d20f031c82a0491dcb5fdf85f8e7b613382ee13bf08b436d2f16f3fd0d901f',
            'core-derived-roles.v2.json': 'd890f4dc05f5728212ea11362dd8c6cb109a1de74c8608b27082bf31d494a051',
            'core-surface-basis.v1.json': 'efab7558ef358d9e1376542403d5860f9c1a6732a01c7e7eda67114416457c51',
        }
        for name, digest in expected.items():
            self.assertEqual(hashlib.sha256((SOURCE / name).read_bytes()).hexdigest(), digest, name)


if __name__ == '__main__':
    unittest.main(verbosity=2)
