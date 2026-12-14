"""Final lead ruling: committed v3's two flags, strict parse and a second FULL check.

Grey schema fixtures and labelled numeric/publication doubles are control-flow
probes only. They are never candidate palettes or numeric/source acceptance.
"""
import copy
import importlib.util
from pathlib import Path
import unittest
from unittest import mock

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ui29_promotion_fixtures', HERE / 'test_validator.py')
fixtures = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixtures)
subject, MANIFEST = fixtures.subject, fixtures.MANIFEST
builder_spec = importlib.util.spec_from_file_location('ui29_promotion_builder', HERE / 'catalogue_builder.py')
builder = importlib.util.module_from_spec(builder_spec)
builder_spec.loader.exec_module(builder)


def source_pool():
    data = fixtures.pool(count=50)
    data['combinations'][:10] = builder.core_entries('console')
    return data


class FinalV3PromotionTests(unittest.TestCase):
    def test_committed_two_flag_policy_is_not_an_incompatibility_blocker(self):
        blockers = subject._promotion_blockers(MANIFEST)
        self.assertFalse(any('one Black' in blocker or 'single-anchor' in blocker for blocker in blockers))
        self.assertTrue(any('core values' in blocker for blocker in blockers))

    def test_two_flags_strict_parse_and_second_full_check_before_returning_a_catalogue(self):
        data = source_pool()
        original = copy.deepcopy(data)
        with mock.patch.object(subject, '_promotion_blockers', return_value=[]):
            with mock.patch.object(subject, '_run_rules', side_effect=[fixtures.numeric_double(), fixtures.numeric_double()]) as rules:
                with mock.patch.object(subject, 'strict_parse', wraps=subject.strict_parse) as parser:
                    result = subject.promote_catalogue(data, MANIFEST)
        self.assertEqual(rules.call_count, 2)
        self.assertEqual([call.args[1] for call in parser.call_args_list
                          if call.args[1] in ('analysis', 'promoted')], ['analysis', 'promoted'])
        self.assertTrue(result['promoted'])
        catalogue = result['catalogue']
        self.assertEqual(catalogue['defaultIds'], {'dark': 'black', 'light': 'white'})
        self.assertNotIn('intendedDefaultIds', catalogue)
        self.assertEqual([(entry['id'], entry['base']) for entry in catalogue['combinations'] if entry['default']],
                         [('black', 'dark'), ('white', 'light')])
        self.assertEqual(set(result['validation']['rulesExecuted']), set(subject.RULES))
        self.assertEqual(data, original)

    def test_second_full_check_failure_revokes_promotion_and_emits_no_catalogue(self):
        data = source_pool()
        with mock.patch.object(subject, '_promotion_blockers', return_value=[]):
            with mock.patch.object(subject, '_run_rules', side_effect=[fixtures.numeric_double(), fixtures.numeric_double(False)]) as rules:
                result = subject.promote_catalogue(data, MANIFEST)
        self.assertEqual(rules.call_count, 2)
        self.assertFalse(result['promoted'])
        self.assertNotIn('catalogue', result)
        self.assertFalse(any(entry['default'] for entry in data['combinations']))

    def test_both_default_identities_and_bases_are_required_even_with_numeric_double(self):
        for missing in ('black', 'white'):
            with self.subTest(missing=missing):
                data = fixtures.pool(count=50)
                data['combinations'] = [entry for entry in data['combinations'] if entry['id'] != missing]
                with mock.patch.object(subject, '_promotion_blockers', return_value=[]):
                    with mock.patch.object(subject, '_run_rules', return_value=fixtures.numeric_double()):
                        result = subject.promote_catalogue(data, MANIFEST)
                self.assertFalse(result['promoted'])
                self.assertFalse(result['analysis']['structure']['passed'])
                self.assertNotIn('catalogue', result)

        for identifier in ('black', 'white'):
            with self.subTest(wrong_base=identifier):
                data = fixtures.pool(count=50)
                entry = next(entry for entry in data['combinations'] if entry['id'] == identifier)
                entry['base'] = 'light' if entry['base'] == 'dark' else 'dark'
                with mock.patch.object(subject, '_promotion_blockers', return_value=[]):
                    with mock.patch.object(subject, '_run_rules', return_value=fixtures.numeric_double()):
                        result = subject.promote_catalogue(data, MANIFEST)
                self.assertFalse(result['promoted'])
                self.assertFalse(result['analysis']['structure']['passed'])
                self.assertNotIn('catalogue', result)

    def test_approved_core_values_cannot_be_changed_even_if_numeric_and_structure_would_pass(self):
        data = source_pool()
        data['combinations'][0]['tokens']['--zone-left-surface'] = '#010101'
        with mock.patch.object(subject, '_promotion_blockers', return_value=[]):
            with mock.patch.object(subject, '_run_rules', return_value=fixtures.numeric_double()):
                result = subject.promote_catalogue(data, MANIFEST)
        self.assertFalse(result['promoted'])
        self.assertNotIn('catalogue', result)
        self.assertFalse(result['analysis']['coreSource']['passed'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
