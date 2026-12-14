"""Assertion-first numeric anchors and parity; run only in the allocated heavy slot.

python3 -I -B /absolute/path/test_colour_math.py

Representative Sharma/Wu/Dalal published CIEDE2000 cases (source rows 1-3 and 7-15):
https://www.hajim.rochester.edu/ece/sites/gsharma/ciede2000/dataNprograms/ciede2000testdata.txt
The decimal data are reference measurements, not an implementation copied from that source.
"""

import importlib.util
import math
from pathlib import Path
import unittest


HERE = Path(__file__).resolve().parent
REFERENCE = Path(
    "/Users/priyanshranpura/Desktop/Drashti/assister/s59-notes/reports/ui29/design-zones/distinction.py"
)


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


subject = load_module("ui29_colour_math", HERE / "colour_math.py")

SHARMA_CASES = (
    ((50, 2.6772, -79.7751), (50, 0, -82.7485), 2.0425),
    ((50, 3.1571, -77.2803), (50, 0, -82.7485), 2.8615),
    ((50, 2.8361, -74.0200), (50, 0, -82.7485), 3.4412),
    ((50, 0, 0), (50, -1, 2), 2.3669),
    ((50, -1, 2), (50, 0, 0), 2.3669),
    ((50, 2.4900, -0.0010), (50, -2.4900, 0.0009), 7.1792),
    ((50, 2.4900, -0.0010), (50, -2.4900, 0.0010), 7.1792),
    ((50, 2.4900, -0.0010), (50, -2.4900, 0.0011), 7.2195),
    ((50, 2.4900, -0.0010), (50, -2.4900, 0.0012), 7.2195),
    ((50, -0.0010, 2.4900), (50, 0.0009, -2.4900), 4.8045),
    ((50, -0.0010, 2.4900), (50, 0.0010, -2.4900), 4.8045),
    ((50, -0.0010, 2.4900), (50, 0.0011, -2.4900), 4.7461),
)


class ColourMathTests(unittest.TestCase):
    def test_wcag_anchors(self):
        self.assertEqual(subject.ratio("#000000", "#ffffff"), 21.0)
        self.assertEqual(subject.ratio("#333333", "#333333"), 1.0)
        self.assertAlmostEqual(subject.lum("#ffffff"), 1.0, places=12)
        self.assertAlmostEqual(subject.lin(0.04045), 0.04045 / 12.92, places=14)

    def test_opaque_hex_input_only(self):
        self.assertEqual(subject.rgb("#Ff0080"), (1.0, 0.0, 128 / 255))
        for value in ("red", "#fff", "#ffffff00", "#gg0000", "000000", "#12345", None):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    subject.rgb(value)

    def test_published_ciede2000_vectors_and_symmetry(self):
        for first, second, expected in SHARMA_CASES:
            with self.subTest(first=first, second=second):
                actual = subject.ciede2000(first, second)
                self.assertAlmostEqual(actual, expected, delta=0.00005)
                self.assertAlmostEqual(actual, subject.ciede2000(second, first), places=12)
                self.assertEqual(subject.ciede2000(first, first), 0.0)

    def test_reference_math_parity_and_fixed_cvd_models(self):
        reference = load_module("ui29_distinction_reference", REFERENCE)
        self.assertEqual(set(subject.CVD), {"protan", "deutan", "tritan"})
        self.assertEqual(subject.CVD, reference.CVD)
        values = (
            "#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff", "#808080",
            "#ff5c5c", "#f29a3a", "#a826ac", "#057e83", "#4270b2", "#d4eacb",
        )
        for index, first in enumerate(values):
            second = values[(index * 5 + 3) % len(values)]
            with self.subTest(first=first, second=second):
                self.assertAlmostEqual(subject.ratio(first, second), reference.ratio(first, second), places=12)
                for model in (None, "protan", "deutan", "tritan"):
                    matrix = subject.CVD.get(model)
                    self.assertAlmostEqual(
                        subject.dE(first, second, matrix),
                        reference.dE(first, second, reference.CVD.get(model)),
                        places=10,
                    )

    def test_cvd_is_linear_and_clipped_before_lab(self):
        for model in ("protan", "deutan", "tritan"):
            matrix = subject.CVD.get(model)
            self.assertIsNotNone(matrix)
            colour = "#fe007f"
            linear = [subject.lin(value) for value in subject.rgb(colour)]
            transformed = [max(0.0, min(1.0, sum(a * b for a, b in zip(row, linear)))) for row in matrix]
            self.assertEqual(subject.lab(colour, matrix), subject.lab_lin(*transformed))

    def test_lch_conversion_and_out_of_gamut_are_explicit(self):
        reference = load_module("ui29_distinction_reference_lch", REFERENCE)
        for colour in ("#a826ac", "#057e83", "#4270b2", "#bcbcbc"):
            lightness, aa, bb = reference.lab(colour)
            expected = (lightness, math.hypot(aa, bb), math.degrees(math.atan2(bb, aa)) % 360)
            actual = subject.lch(colour)
            for got, want in zip(actual, expected):
                self.assertAlmostEqual(got, want, places=10)
            self.assertEqual(subject.lch_hex(*actual), colour)
        self.assertIsNone(subject.lch_hex(50, 200, 0))
        self.assertEqual(subject.lch_hex(0, 0, 90), "#000000")
        for bad in ((float("nan"), 30, 300), (101, 0, 0), (50, -1, 0)):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    subject.lch_hex(*bad)


if __name__ == "__main__":
    unittest.main(verbosity=2)
