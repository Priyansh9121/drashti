"""Latest canonical source pin, authorised grounds and added O row values."""
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / 'src/shared/appearance'
spec = importlib.util.spec_from_file_location('ui29_r9_validator', HERE / 'validator.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
PIN = 'c509c7414308f6b9dc0e0ac6ca4cce50c1c096cd7c96af34649a98f73f4dcc47'
JKL = {
    'reading-desk': {'black': ('desk', '#535353', '#353035'), 'plum': ('desk', '#2d445b', '#453a64'),
                     'rich-gold': ('desk', '#524626', '#452b13')},
    'media-workbench': {'black': ('middle', '#555655', '#000000'), 'plum': ('middle', '#415255', '#2e2628'),
                        'rich-gold': ('middle', '#5e4f35', '#1f2228')},
    'laptop-deck': {'black': ('side', '#313332', '#353035'), 'graphite': ('side', '#323332', '#303530'),
                    'teal': ('right', '#161e1c', '#1f2228'), 'rich-gold': ('right', '#16140d', '#1f2228'),
                    'white': ('side', '#313333', '#313433')},
}
ROWS = {'black': '#ff7f79', 'white': '#cf242e', 'teal': '#fd7671', 'plum': '#ff706c', 'rich-gold': '#fd7671'}


class ManifestRevision9Tests(unittest.TestCase):
    def test_revision9_snapshot_and_every_prior_rule_role_ground_context_are_exact(self):
        # The pin moved to r10 (test_manifest_r10.py); r9's own snapshot stays exact.
        current = json.loads((SOURCE / 'combination-manifest.v3-r9.json').read_text())
        self.assertEqual((current['version'], current['revision']), (3, 9))
        self.assertEqual(hashlib.sha256((SOURCE / 'combination-manifest.v3-r9.json').read_bytes()).hexdigest(), PIN)
        previous = json.loads((SOURCE / 'combination-manifest.v3-r7.json').read_text())
        self.assertEqual(tuple(current['arrangements']), tuple(previous['arrangements']))
        self.assertEqual(len(current['arrangements']), 20)
        self.assertEqual(current['sharedPalette'], previous['sharedPalette'])
        new_metadata = {'coreConsumerBindings', 'coreRowFills'}
        self.assertEqual({key: value for key, value in current['metadata'].items() if key not in new_metadata}, previous['metadata'])
        new_source = {'coreConsumerBindingRuling', 'coreRowFillRuling'}
        self.assertEqual({key: value for key, value in current['source'].items() if key not in new_source}, previous['source'])
        for arrangement, old in previous['arrangements'].items():
            config = current['arrangements'][arrangement]
            self.assertEqual((config['revision'], config['roleInventoryRevision']), (9, 5))
            self.assertEqual({key: value for key, value in config.items() if key != 'revision'},
                             {key: value for key, value in old.items() if key != 'revision'})
        for filename, expected in (('core-consumer-bindings.v1.json', '720a665fa80f13cdc7a5f7db90fd339570280e3d7447a570e24de5e01b7835cc'),
                                   ('mop-core-consumer-bindings.v1.json', '99c6546959340040494ba8da86eeaecd108e7ff79180557fcd23bcdb3a88906e'),
                                   ('core-row-fills.v1.json', '527fefdef04c1053ce7545cf0f05ba64be6404dc5bb1630b9e878061ace97f82')):
            self.assertEqual(hashlib.sha256((SOURCE / filename).read_bytes()).hexdigest(), expected)
        with self.assertRaises(ValueError):
            subject.load_manifest(SOURCE / 'combination-manifest.v3-r7.json')

    def test_actual_jkl_ground_bindings_preserve_every_old_same_zone_line(self):
        for arrangement, corrections in JKL.items():
            bases = {entry['id']: entry for entry in subject._core_bases(arrangement)}
            for identifier, (zone, old, new) in corrections.items():
                with self.subTest(arrangement=arrangement, core=identifier):
                    self.assertEqual(bases[identifier]['tokens']['--zone-' + zone + '-surface'], new)
                    self.assertEqual(bases[identifier]['tokens']['--zone-' + zone + '-line'], old)

    def test_actual_core_gate_requires_new_supplied_lines_and_rejects_old_ground(self):
        for arrangement, count in (('reading-desk', 298), ('media-workbench', 318), ('laptop-deck', 320)):
            data = {'arrangement': arrangement, 'combinations': subject._core_bases(arrangement)}
            report = subject._core_source_validation(data)
            self.assertTrue(report['passed'])
            self.assertEqual(report['comparedRoles'], count)
            copied = json.loads(json.dumps(data))
            identifier, (zone, old, new) = next(iter(JKL[arrangement].items()))
            entry = next(row for row in copied['combinations'] if row['id'] == identifier)
            entry['tokens']['--zone-' + zone + '-surface'] = old
            rejected = subject._core_source_validation(copied)
            self.assertFalse(rejected['passed'])
            self.assertEqual(len(rejected['errors']), 1)
            self.assertEqual(rejected['errors'][0]['expected'], new)

    def test_actual_five_new_o_row_fields_are_present_and_match_unchanged_r1(self):
        bases = {entry['id']: entry for entry in subject._core_bases('stage-cues')}
        for identifier, expected in ROWS.items():
            self.assertEqual(bases[identifier]['tokens'].get('--zone-middle-live-row'), expected)
            self.assertGreaterEqual(subject.colour.ratio(expected, bases[identifier]['tokens']['--zone-middle-surface']), 3)
        self.assertEqual(sum('--zone-middle-live-row' in entry['tokens'] for entry in bases.values()), 5)


if __name__ == '__main__':
    unittest.main(verbosity=2)
