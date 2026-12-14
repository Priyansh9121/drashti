"""Constraint fixtures and real schema/promotion boundary checks. Run under the allocated heavy queue."""
import copy
import importlib.util
import json
from pathlib import Path
import unittest
from unittest import mock

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("ui29_validator", HERE / "validator.py")
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
MANIFEST = subject.load_manifest()
RULES = {f"R{number}" for number in range(1, 9)}


def pool(arrangement="console", count=2):
    manifest = MANIFEST["arrangements"][arrangement]
    entries = []
    cores = MANIFEST["metadata"]["core"]["entries"]
    for index in range(count):
        core = cores[index] if index < len(cores) else None
        entries.append({
            "id": core["id"] if core else f"probe-{index}",
            "name": core["name"] if core else f"Probe {index}",
            "family": "Default" if core else f"family-{index % 8}",
            "arrangement": arrangement,
            "base": ("light" if core["id"] in ("white", "ash", "saffron", "indigo") else "dark")
                    if core else ("dark" if index % 2 == 0 else "light"),
            "default": False,
            "tokens": {role: "#808080" for role in manifest["roles"]},
        })
    return {"version": 3, "status": "draft", "arrangement": arrangement,
            "intendedDefaultIds": {"dark": "black", "light": "white"}, "combinations": entries}


def numeric_double(passed=True):
    # Control-flow probe only. This never certifies the grey synthetic schema fixture as a palette.
    return {"checks": [{"rule": rule, "id": "control-flow-only", "passed": passed,
                         "value": 0, "floor": 1} for rule in sorted(RULES)],
            "numericPassed": passed}


class ValidatorTests(unittest.TestCase):
    def check(self, report, rule, identifier, candidate="black"):
        matches = [item for item in report["checks"] if item["rule"] == rule
                   and item["id"] == identifier and item.get("candidateId") == candidate]
        self.assertEqual(len(matches), 1, (rule, identifier, candidate))
        return matches[0]

    def test_unpromoted_small_pool_still_runs_all_numeric_and_spread_rules(self):
        data = pool()
        report = subject.analyze_catalogue(data, MANIFEST)
        self.assertEqual(set(report["rulesExecuted"]), RULES)
        self.assertFalse(report["numericPassed"])
        self.assertFalse(report["promoted"])
        self.assertFalse(self.check(report, "R8", "entry-count", None)["passed"])
        self.assertFalse(any(entry["default"] for entry in data["combinations"]))

    def test_all_aa_pairs_enumerated_with_exact_unrounded_floor(self):
        data = pool()
        tokens = data["combinations"][0]["tokens"]
        tokens.update({"--zone-top-text": "#777777", "--zone-top-surface": "#ffffff",
                       "--zone-bar-blackout": "#000000", "--zone-bar-on-blackout": "#ffffff"})
        report = subject.analyze_catalogue(data, MANIFEST)
        checks = [item for item in report["checks"] if item["rule"] == "R1"]
        self.assertEqual(len(checks), 135 * 2)
        grey = self.check(report, "R1", "top-text")
        self.assertFalse(grey["passed"])
        self.assertLess(grey["value"], 4.5)
        self.assertEqual(grey["floor"], 4.5)
        self.assertTrue(self.check(report, "R1", "blackout-words")["passed"])

    def test_missing_role_is_failed_and_never_hidden_as_old_fallback(self):
        data = pool()
        del data["combinations"][0]["tokens"]["--zone-top-text"]
        report = subject.analyze_catalogue(data, MANIFEST)
        self.assertFalse(report["structure"]["passed"])
        self.assertFalse(self.check(report, "R1", "top-text")["passed"])

    def test_amber_anchor_is_compared_for_every_tool_hue_context(self):
        report = subject.analyze_catalogue(pool(), MANIFEST)
        checks = [item for item in report["checks"] if item["rule"] == "R4"
                  and item.get("subrule") == "reserved" and "--zone-desk-meter-hot" in item.get("roles", [])]
        self.assertEqual(len(checks), 2 * 4 * 8)
        self.assertTrue(all(not item["passed"] and item["floor"] == 15 for item in checks))

    def test_b_rail_pairs_are_strict_while_declared_bar_divider_can_pass(self):
        data = pool("night")
        tokens = data["combinations"][0]["tokens"]
        for role in tokens:
            tokens[role] = "#000000"
        tokens.update({"--zone-top-line": "#ffffff", "--zone-bar-line": "#ffffff"})
        report = subject.analyze_catalogue(data, MANIFEST)
        for identifier in ("right-top", "desk-top", "left-middle"):
            self.assertFalse(self.check(report, "R2", identifier)["passed"])
        self.assertTrue(self.check(report, "R2", "top-left")["passed"])
        self.assertTrue(self.check(report, "R2", "bar-left")["passed"])

    def test_top_bottom_exact_pairs_and_all_arrangement_card_frames(self):
        for arrangement in ("console", "night", "daylight"):
            report = subject.analyze_catalogue(pool(arrangement), MANIFEST)
            bars = {item["id"]: item for item in report["checks"]
                    if item["rule"] == "R2" and item.get("kind") == "bar" and item.get("candidateId") == "black"}
            self.assertEqual(set(bars), {"top-left", "top-middle", "top-right", "bar-left", "bar-middle", "bar-desk"})
            self.assertEqual(bars["top-left"]["roles"][:2], ["--zone-top-surface", "--zone-left-band"])
            frames = [item for item in report["checks"] if item["rule"] == "R6" and item.get("metric") == "deltaE2000"]
            self.assertEqual(len(frames), 8)
            self.assertTrue(all("--frame-next-on-card" in item["roles"] for item in frames))
            self.assertFalse(any("--zone-right-next-edge" in item.get("roles", []) for item in report["checks"]))

    def test_cvd_neighbors_and_all_pairs_are_reported_in_fixed_order(self):
        report = subject.analyze_catalogue(pool(), MANIFEST)
        any_pairs = [item for item in report["checks"] if item["rule"] == "R4" and item.get("subrule") == "cvd-any"]
        adjacent = [item for item in report["checks"] if item["rule"] == "R4" and item.get("subrule") == "cvd-adjacent"]
        self.assertEqual(len(any_pairs), 2 * 4 * 3 * 36)
        self.assertEqual(len(adjacent), 2 * 4 * 3 * 8)
        self.assertEqual({item["floor"] for item in any_pairs}, {3})
        self.assertEqual({item["floor"] for item in adjacent}, {8})

    def test_hue_chroma_slate_groups_and_blank_are_checked(self):
        report = subject.analyze_catalogue(pool(), MANIFEST)
        self.assertFalse(self.check(report, "R4", "chrome-audio-chroma")["passed"])
        self.assertTrue(self.check(report, "R4", "chrome-slate-chroma")["passed"])
        self.assertFalse(self.check(report, "R5", "stage-verse-chorus")["passed"])
        self.assertTrue(self.check(report, "R5", "stage-blank-chroma")["passed"])

    def test_known_frame_pair_and_bad_shape_evidence_are_independent(self):
        data = pool()
        data["combinations"][0]["tokens"].update({"--frame-live-on-card": "#ff5c5c", "--frame-next-on-card": "#f29a3a"})
        report = subject.analyze_catalogue(data, MANIFEST)
        for model in ("normal", "protan", "deutan", "tritan"):
            self.assertTrue(self.check(report, "R6", f"card-live-next-{model}")["passed"])
        evidence = {"frames": {"card-live-next": {"liveStyle": "solid", "nextStyle": "solid", "widthPx": 2}}}
        bad = subject.analyze_catalogue(data, MANIFEST, evidence)
        self.assertFalse(self.check(bad, "R6", "card-live-next-shape")["passed"])

    def test_near_copy_needs_two_main_surfaces(self):
        data = pool(count=2)
        for entry in data["combinations"]:
            for role in entry["tokens"]:
                entry["tokens"][role] = "#000000"
        data["combinations"][1]["tokens"]["--zone-top-surface"] = "#ffffff"
        report = subject.analyze_catalogue(data, MANIFEST)
        pairs = [item for item in report["checks"] if item["rule"] == "R7"]
        self.assertEqual(len(pairs), 1)
        self.assertEqual(pairs[0]["value"], 1)
        self.assertFalse(pairs[0]["passed"])

    def test_family_casefold_and_maximum_are_not_bypassed(self):
        data = pool(count=11)
        for index, entry in enumerate(data["combinations"]):
            entry["family"] = "Night" if index % 2 else "night"
        report = subject.analyze_catalogue(data, MANIFEST)
        self.assertEqual(self.check(report, "R8", "family-count", None)["value"], 1)
        self.assertFalse(self.check(report, "R8", "family-night", None)["passed"])
        self.assertEqual(len([item for item in report["checks"] if item["rule"] == "R7"]), 55)

    def test_invalid_intended_default_and_unknown_id_never_promote(self):
        data = pool()
        self.assertFalse(subject.promote_catalogue(data, MANIFEST)["promoted"])
        data["intendedDefaultIds"]["dark"] = "missing"
        report = subject.analyze_catalogue(data, MANIFEST)
        self.assertFalse(report["structure"]["passed"])
        self.assertEqual(set(report["rulesExecuted"]), RULES)
        self.assertFalse(subject.promote_catalogue(data, MANIFEST)["promoted"])

    def test_real_piece4_strict_parser_rejects_extra_marked_entries(self):
        data = pool(count=50)
        data["defaultIds"] = data.pop("intendedDefaultIds")
        data["combinations"][0]["default"] = True
        data["combinations"][1]["default"] = True
        data["combinations"][2]["default"] = True
        with self.assertRaises(ValueError):
            subject.strict_parse(data, "promoted")

    def test_unmatched_core_source_cannot_promote_even_after_real_parser_and_all_numeric_rules(self):
        data = pool(count=50)
        original = copy.deepcopy(data)
        with mock.patch.object(subject, "_run_rules", return_value=numeric_double()) as rules:
            with mock.patch.object(subject, "strict_parse", wraps=subject.strict_parse) as parser:
                result = subject.promote_catalogue(data, MANIFEST)
        self.assertEqual(rules.call_count, 1)
        self.assertEqual([call.args[1] for call in parser.call_args_list
                          if call.args[1] in ("analysis", "promoted")], ["analysis"])
        self.assertFalse(result["promoted"])
        self.assertNotIn("catalogue", result)
        self.assertTrue(result["analysis"]["structure"]["passed"])
        self.assertEqual(set(result["analysis"]["rulesExecuted"]), RULES)
        self.assertFalse(result["analysis"]["coreSource"]["passed"])
        self.assertEqual(data, original)

    def test_single_flag_promoted_input_still_runs_all_rules_when_v3_rejects_it(self):
        data = pool(count=50)
        data["defaultIds"] = data.pop("intendedDefaultIds")
        data["combinations"][0]["default"] = True
        with mock.patch.object(subject, "_run_rules", return_value=numeric_double(False)) as rules:
            result = subject.validate_catalogue(data, MANIFEST)
        self.assertEqual(rules.call_count, 1)
        self.assertFalse(result["promoted"])
        self.assertFalse(result["structure"]["passed"])
        self.assertEqual(set(result["rulesExecuted"]), RULES)
        self.assertFalse(result["coreSource"]["passed"])

    def test_changed_manifest_cannot_weaken_a_floor(self):
        changed = copy.deepcopy(MANIFEST)
        changed["arrangements"]["console"]["rules"]["R4"]["normalDeltaE"] = 1
        with self.assertRaises(ValueError):
            subject.analyze_catalogue(pool(), changed)

    def test_incomplete_numeric_category_cannot_report_pass(self):
        incomplete = {"checks": [{"rule": "R1", "id": "incomplete-control-flow-probe", "passed": True}],
                      "numericPassed": True}
        with mock.patch.object(subject, "_run_rules", return_value=incomplete):
            report = subject.analyze_catalogue(pool(), MANIFEST)
        self.assertFalse(report["numericPassed"])
        self.assertFalse(report["eligibleForPromotion"])

    def test_zone_worst_pairs_and_rejected_candidates_are_in_summary(self):
        report = subject.analyze_catalogue(pool(), MANIFEST)
        self.assertTrue(report["summary"]["worst"]["R2"])
        self.assertEqual(report["summary"].get("rejectedCandidates"), ["black", "white"])

    def test_cli_success_exit_follows_the_selected_stage(self):
        self.assertEqual(subject.exit_code("analyze", {"eligibleForPromotion": True, "passed": False}), 0)
        self.assertEqual(subject.exit_code("validate", {"eligibleForPromotion": False, "passed": True}), 0)
        self.assertEqual(subject.exit_code("promote", {"promoted": True}), 0)
        for operation in ("analyze", "validate", "promote"):
            self.assertEqual(subject.exit_code(operation, {}), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
