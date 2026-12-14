"""Preserve every approved core value while completing canonical A/C role maps."""
import importlib.util
import hashlib
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ui29_builder', HERE / 'catalogue_builder.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
manifest = subject.validator.load_manifest()
basis = json.loads((HERE.parents[2] / 'src/shared/appearance/core-surface-basis.v1.json').read_text())
derived = json.loads((HERE.parents[2] / 'src/shared/appearance/core-derived-roles.v3.json').read_text())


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
                        corrected = derived['overrides'][arrangement][entry['id']].get(role, value)
                        self.assertEqual(entry['tokens'][role], corrected, (arrangement, entry['id'], role))
                        # Only the literal source-owned C surface overrides may alter approved grounds.
                        if role.endswith(('-surface', '-band')) and not (
                                arrangement == 'daylight' and role.endswith('-surface')
                                and role in derived['overrides'][arrangement][entry['id']]):
                            self.assertEqual(entry['tokens'][role], value, (arrangement, entry['id'], role))
                for role, value in derived['overrides'][arrangement][entry['id']].items():
                    self.assertEqual(entry['tokens'][role], value, (arrangement, entry['id'], role))
                for role in ('--zone-top-line', '--zone-bar-line'):
                    self.assertEqual(entry['tokens'][role], source['barDivider'] or entry['tokens'][role.replace('-line', '-surface')])
        for name, expected in [('core-surface-basis.v1.json', 'efab7558ef358d9e1376542403d5860f9c1a6732a01c7e7eda67114416457c51'),
                               ('core-derived-roles.v2.json', 'd890f4dc05f5728212ea11362dd8c6cb109a1de74c8608b27082bf31d494a051'),
                               ('core-derived-roles.v3.json', '059c6fc33cf1031efcd6450d8177bbc3847144bbcf17e4858616da8d8412c8f5')]:
            self.assertEqual(hashlib.sha256((HERE.parents[2] / 'src/shared/appearance' / name).read_bytes()).hexdigest(), expected)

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
