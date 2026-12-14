"""Preserve every approved core value while completing canonical A/C role maps."""
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ui29_builder', HERE / 'catalogue_builder.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
manifest = json.loads((HERE.parents[2] / 'src/shared/appearance/combination-manifest.v3-r2.json').read_text())
basis = json.loads((HERE.parents[2] / 'src/shared/appearance/core-surface-basis.v1.json').read_text())


class CatalogueBuilderTests(unittest.TestCase):
    def test_all_approved_core_tokens_are_preserved_exactly_for_a_and_c(self):
        for arrangement in ('console', 'daylight'):
            entries = subject.core_entries(arrangement)
            self.assertEqual([entry['id'] for entry in entries], [entry['id'] for entry in basis['sets']])
            for entry, source in zip(entries, basis['sets']):
                self.assertFalse(entry['default'])
                self.assertEqual(entry['name'], source['name'])
                self.assertEqual(entry['base'], source['base'])
                self.assertEqual(set(entry['tokens']), set(manifest['arrangements'][arrangement]['roles']))
                for role, value in source['tokens'].items():
                    if not role.startswith('--zone-side-'):
                        self.assertEqual(entry['tokens'][role], value, (arrangement, entry['id'], role))
                for role in ('--zone-top-line', '--zone-bar-line'):
                    self.assertEqual(entry['tokens'][role], source['barDivider'] or entry['tokens'][role.replace('-line', '-surface')])

    def test_builder_does_not_borrow_an_unowned_arrangement(self):
        try:
            subject.core_entries('big-live')
        except ValueError:
            return
        self.fail('A/C construction must reject an unowned arrangement rather than borrow its catalogue.')

    def test_supplied_derived_values_are_preserved_and_invalid_values_reach_the_common_checker(self):
        entry = subject.core_entries('console')[0]
        supplied = dict(entry['tokens'])
        for role in ('--clear-background-edge', '--group-verse-stage', '--frame-live-on-card',
                     '--tool-audio-on-chrome', '--wallpaper-chosen-edge', '--wallpaper-on-chosen'):
            supplied[role] = '#010101'
        completed = subject.complete_tokens('console', supplied)
        self.assertEqual(completed, supplied)
        entry['tokens'] = completed
        report = subject.validator._run_rules({'arrangement': 'console', 'combinations': [entry]},
                                              subject.validator.load_manifest())
        checks = [item for item in report['checks'] if item['id'] == 'clear-background-palette']
        self.assertEqual(len(checks), 1)
        self.assertEqual(checks[0]['colours'], ['#010101'])
        self.assertFalse(checks[0]['passed'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
