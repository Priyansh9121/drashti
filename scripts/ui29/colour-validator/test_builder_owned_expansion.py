"""Complete only the assigned I-L catalogues from their actual canonical adapters."""
import importlib.util
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ui29_owned_expansion_builder', HERE / 'catalogue_builder.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
OWN = ('companion-desk', 'reading-desk', 'media-workbench', 'laptop-deck')


class OwnedExpansionBuilderTests(unittest.TestCase):
    def test_owned_i_to_l_complete_every_real_role_without_changing_a_supplied_core_value(self):
        manifest = subject.validator.load_manifest()
        for arrangement in OWN:
            with self.subTest(arrangement=arrangement):
                try:
                    entries = subject.core_entries(arrangement)
                except ValueError as error:
                    self.fail('The assigned real I-L source must be completed without a borrowed catalogue: ' + str(error))
                self.assertEqual(len(entries), 10)
                bases = subject.validator.strict_parse({'arrangement': arrangement}, 'core-bases')
                for entry, basis in zip(entries, bases):
                    self.assertEqual(entry['id'], basis['id'])
                    self.assertFalse(entry['default'])
                    self.assertEqual(set(entry['tokens']), set(manifest['arrangements'][arrangement]['roles']))
                    self.assertEqual({role: entry['tokens'][role] for role in basis['tokens']}, basis['tokens'])
                    self.assertNotEqual(entry['family'].casefold(), 'default')

    def test_peer_expansion_catalogues_are_not_constructed_by_this_builder(self):
        for arrangement in ('lyrics-desk', 'video-watch', 'stage-cues', 'room-to-read'):
            with self.subTest(arrangement=arrangement):
                with self.assertRaises(ValueError):
                    subject.core_entries(arrangement)

    def test_missing_bar_lines_complete_the_existing_declared_two_sided_escape(self):
        entries = subject.core_entries('companion-desk')
        report = subject.validator._run_rules({'arrangement': 'companion-desk', 'combinations': entries},
                                              subject.validator.load_manifest())
        bar_failures = [item for item in report['checks'] if item['rule'] == 'R2'
                        and item.get('kind') == 'bar' and not item['passed']]
        self.assertEqual(bar_failures, [], 'Unsupplied bar-line roles must meet the actual unchanged two-sided divider rule.')
        self.assertTrue(subject.validator._core_source_validation({'arrangement': 'companion-desk', 'combinations': entries})['passed'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
