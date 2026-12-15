"""Default is a display group; every core retains a genuine counted family."""
import importlib.util
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ui29_r4_fixtures', HERE / 'test_validator.py')
fixtures = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixtures)
subject = fixtures.subject
builder_spec = importlib.util.spec_from_file_location('ui29_r4_builder', HERE / 'catalogue_builder.py')
builder = importlib.util.module_from_spec(builder_spec)
builder_spec.loader.exec_module(builder)


class ManifestRevision4Tests(unittest.TestCase):
    def test_display_group_rule_is_preserved_under_the_current_revision11_pin(self):
        manifest = subject.load_manifest()
        self.assertEqual(manifest['revision'], 11)
        self.assertEqual(subject.MANIFEST_SHA256,
                         '454e0914ae9fc96a9de68686b2d6117e07b52046914d354f2e5ed8d8815311b6')
        self.assertEqual(manifest['metadata']['familyReservedDisplayGroups'], ['Default'])
        with self.assertRaises(ValueError):
            subject.load_manifest(HERE.parents[2] / 'src/shared/appearance/combination-manifest.v3-r3.json')
        with self.assertRaises(ValueError):
            subject.load_manifest(HERE.parents[2] / 'src/shared/appearance/combination-manifest.v3-r4.json')

    def test_default_never_supplies_an_eighth_family(self):
        data = fixtures.pool(count=50)
        for index, entry in enumerate(data['combinations']):
            entry['family'] = ' DEFAULT ' if index < 10 else 'Genuine ' + str(index % 7)
        report = subject._run_rules(data, subject.load_manifest())
        count = next(item for item in report['checks'] if item['id'] == 'family-count')
        self.assertEqual(count['value'], 7)
        self.assertFalse(count['passed'])
        reserved = next(item for item in report['checks'] if item['id'] == 'reserved-display-group-family')
        self.assertEqual(reserved['value'], 10)
        self.assertFalse(reserved['passed'])
        total = next(item for item in report['checks'] if item['id'] == 'entry-count')
        self.assertEqual(total['value'], 50)

    def test_actual_entry_parser_rejects_default_family_variants(self):
        entry = fixtures.pool(count=50)['combinations'][0]
        for family in ('Default', 'default', ' DEFAULT '):
            with self.subTest(family=family):
                with self.assertRaises(ValueError):
                    subject.strict_parse({**entry, 'family': family}, 'candidate')

    def test_core_builder_assigns_real_families_without_altering_source_values(self):
        for arrangement in ('console', 'daylight'):
            with self.subTest(arrangement=arrangement):
                entries = builder.core_entries(arrangement)
                self.assertEqual(len(entries), 10)
                self.assertFalse(any(entry['family'].strip().lower() == 'default' for entry in entries))
                self.assertEqual([entry['id'] for entry in entries],
                                 [core['id'] for core in subject.load_manifest()['metadata']['core']['entries']])
                for entry in entries:
                    source = subject.strict_parse({'arrangement': arrangement, 'id': entry['id']}, 'core-basis')
                    self.assertEqual({role: entry['tokens'][role] for role in source['tokens']}, source['tokens'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
