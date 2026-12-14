"""Actual-value regressions for piece 4's committed all-eight shared palette.

These synthetic pools deliberately fail R8 and never represent accepted colours.
"""
import copy
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ui29_validator_v3', HERE / 'validator.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
MANIFEST = json.loads((HERE.parents[2] / 'src/shared/appearance/combination-manifest.v3-r2.json').read_text())


def pool(arrangement='console'):
    config = MANIFEST['arrangements'][arrangement]
    entries = []
    for identifier, name, base in [('black', 'Black', 'dark'), ('white', 'White', 'light')]:
        entries.append({'id': identifier, 'name': name, 'base': base, 'family': 'Default',
                        'default': False, 'arrangement': arrangement,
                        'tokens': {role: '#000000' for role in config['roles']}})
    return {'version': 3, 'status': 'draft', 'arrangement': arrangement,
            'intendedDefaultIds': {'dark': 'black', 'light': 'white'}, 'combinations': entries}


class SharedPaletteV3Tests(unittest.TestCase):
    def run_rules(self, data):
        try:
            return subject._run_rules(data, MANIFEST)
        except (KeyError, TypeError, ValueError) as error:
            self.fail('The committed v3 numerical contract must be consumed: ' + str(error))

    def check(self, report, rule, identifier, candidate='black'):
        matches = [item for item in report['checks'] if item['rule'] == rule
                   and item['id'] == identifier and item.get('candidateId') == candidate]
        self.assertEqual(len(matches), 1, (rule, identifier, candidate))
        return matches[0]

    def test_public_manifest_is_the_exact_committed_v3_input(self):
        self.assertEqual(subject.load_manifest()['version'], 3)
        self.assertEqual(subject.load_manifest().get('revision'), 2)
        self.assertEqual(subject.load_manifest(), MANIFEST)

    def test_every_arrangement_runs_every_actual_aa_pair_and_all_rules(self):
        expected = {'console': 131, 'night': 137, 'daylight': 131, 'mirror': 131,
                    'slides-first': 131, 'studio': 137, 'big-live': 135, 'cue-list': 135}
        for arrangement, count in expected.items():
            with self.subTest(arrangement=arrangement):
                report = self.run_rules(pool(arrangement))
                self.assertEqual(set(report['rulesExecuted']), set(subject.RULES))
                self.assertEqual(sum(item['rule'] == 'R1' for item in report['checks']), count * 2)
                previews = [item for item in report['checks'] if item['rule'] == 'R6'
                            and item['id'] == 'preview-live-next-normal']
                self.assertEqual(len(previews), 2 if arrangement == 'studio' else 0)
                self.assertEqual(len([item for item in report['checks'] if item['rule'] == 'R6'
                                      and item['id'] == 'card-live-next-normal']), 2)

    def test_deep_chroma_uses_actual_variant_even_in_a_dark_combination(self):
        data = pool()
        tokens = data['combinations'][0]['tokens']
        tokens.update({'--zone-top-surface': '#ffffff', '--tool-picture-in-picture-chrome': '#2e3352'})
        report = self.run_rules(data)
        check = self.check(report, 'R4', 'chrome-picture-in-picture-chroma')
        self.assertEqual(check['floor'], 20)
        self.assertGreaterEqual(check['value'], 20)
        self.assertLess(check['value'], 30)
        self.assertTrue(check['passed'])
        self.assertEqual(check['shade'], 'deep')

    def test_light_chroma_does_not_take_the_deep_floor_in_a_light_combination(self):
        data = pool()
        data['combinations'][0]['base'] = 'light'
        data['combinations'][0]['tokens']['--tool-audio-chrome'] = '#d095f6'
        check = self.check(self.run_rules(data), 'R4', 'chrome-audio-chroma')
        self.assertEqual((check['floor'], check['shade']), (30, 'light'))

    def test_noncanonical_colour_is_not_substituted_with_a_passing_shade(self):
        data = pool()
        data['combinations'][0]['tokens']['--tool-audio-chrome'] = '#d196f7'
        report = self.run_rules(data)
        check = self.check(report, 'R4', 'chrome-audio-palette')
        self.assertFalse(check['passed'])
        self.assertEqual(check['colours'], ['#d196f7'])
        self.assertIsNone(self.check(report, 'R4', 'chrome-audio-chroma')['shade'])
        self.assertFalse(self.check(report, 'R4', 'chrome-audio-chroma')['passed'])

    def test_shade_selection_checks_both_list_grounds_on_the_actual_supplied_value(self):
        data = pool()
        data['combinations'][0]['tokens'].update({'--tool-audio-list': '#d095f6',
            '--zone-left-surface': '#000000', '--zone-left-selected': '#ffffff'})
        report = self.run_rules(data)
        first = self.check(report, 'R4', 'list-audio-shared-shade---zone-left-surface')
        second = self.check(report, 'R4', 'list-audio-shared-shade---zone-left-selected')
        self.assertTrue(first['passed'])
        self.assertFalse(second['passed'])
        self.assertEqual(second['colours'], ['#d095f6', '#ffffff'])
        self.assertEqual(second['value']['expectedColour'], '#715693')

    def test_all_three_slate_roles_use_the_palette_and_actual_grounds(self):
        report = self.run_rules(pool())
        for tool in ['qr-code', 'midi', 'osc']:
            check = self.check(report, 'R4', 'list-' + tool + '-palette')
            self.assertFalse(check['passed'])
            self.assertEqual(check['roles'], ['--tool-' + tool + '-list'])

    def test_group_shade_is_checked_on_stage_and_card_without_replacing_tokens(self):
        data = pool()
        data['combinations'][0]['tokens'].update({'--zone-middle-surface': '#ffffff',
            '--group-verse-stage': '#17b6f4', '--group-verse-card': '#005485'})
        report = self.run_rules(data)
        for context in ['stage', 'card']:
            check = self.check(report, 'R5', context + '-verse-shared-shade')
            self.assertFalse(check['passed'])
            self.assertEqual(check['colours'][0], data['combinations'][0]['tokens']['--group-verse-' + context])

    def test_clear_deep_shade_keeps_its_canonical_identity_and_floor(self):
        data = pool()
        data['combinations'][0]['tokens'].update({'--zone-bar-surface': '#ffffff',
                                                 '--clear-audio-edge': '#715693'})
        report = self.run_rules(data)
        check = self.check(report, 'R4', 'clear-audio-chroma')
        self.assertEqual((check['floor'], check['shade']), (20, 'deep'))
        self.assertTrue(check['passed'])
        self.assertTrue(self.check(report, 'R4', 'clear-audio-shared-shade')['passed'])

    def test_current_source_cannot_promote_under_the_approved_single_anchor_policy(self):
        data = pool()
        # The numeric double tests the gate only, never these synthetic colours.
        from unittest import mock
        numeric = {'checks': [{'rule': rule, 'id': 'control-flow-only', 'passed': True}
                              for rule in subject.RULES], 'numericPassed': True}
        with mock.patch.object(subject, '_run_rules', return_value=numeric):
            try:
                result = subject.promote_catalogue(copy.deepcopy(data))
                blockers = result['analysis']['promotionBlockers']
            except (KeyError, TypeError, ValueError) as error:
                self.fail('The required single-anchor promotion gate is absent: ' + str(error))
        self.assertFalse(result['promoted'])
        self.assertNotIn('catalogue', result)
        self.assertTrue(blockers)
        self.assertFalse(result['analysis']['eligibleForPromotion'])

    def test_r5_named_group_pairs_match_the_sanctioned_reference_and_blank_stays_neutral(self):
        # BUILD-SPEC8.3 R5 / rules.py: named groups exclude Blank from pairwise distances.
        report = self.run_rules(pool())
        distances = [item for item in report['checks'] if item['rule'] == 'R5' and item['metric'] == 'deltaE2000']
        self.assertEqual(len(distances), 2 * 2 * 21)
        self.assertFalse(any('--group-blank-' in role for item in distances for role in item['roles']))
        self.assertEqual(len([item for item in report['checks'] if item['rule'] == 'R5'
                              and item['id'].endswith('-blank-chroma')]), 2 * 2)


if __name__ == '__main__':
    unittest.main(verbosity=2)
