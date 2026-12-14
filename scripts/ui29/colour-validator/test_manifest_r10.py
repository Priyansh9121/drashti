"""Latest canonical source pin (r10): the approved S/T core consumer bindings on top of r9, nothing else."""
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / 'src/shared/appearance'
spec = importlib.util.spec_from_file_location('ui29_r10_validator', HERE / 'validator.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
PIN = '759169aa3696f66ed8f9c2b2b21f7965de9d3adcc299e4ab2585db807e7af942'


class ManifestRevision10Tests(unittest.TestCase):
    def test_latest_pin_adds_only_the_st_consumer_bindings_to_revision9(self):
        current = subject.load_manifest()
        self.assertEqual((current['version'], current['revision']), (3, 10))
        self.assertEqual(subject.MANIFEST_SHA256, PIN)
        self.assertEqual(subject.CHECKER_VERSION, '3.0.10')
        self.assertEqual(hashlib.sha256((SOURCE / 'combination-manifest.v3-r10.json').read_bytes()).hexdigest(), PIN)
        previous = json.loads((SOURCE / 'combination-manifest.v3-r9.json').read_text())
        self.assertEqual(tuple(current['arrangements']), tuple(previous['arrangements']))
        self.assertEqual(len(current['arrangements']), 20)
        self.assertEqual(current['sharedPalette'], previous['sharedPalette'])
        self.assertEqual({k: v for k, v in current['metadata'].items() if k != 'coreStConsumerBindings'},
                         previous['metadata'])
        self.assertEqual({k: v for k, v in current['source'].items() if k != 'coreStConsumerBindingRuling'},
                         previous['source'])
        for arrangement, old in previous['arrangements'].items():
            config = current['arrangements'][arrangement]
            self.assertEqual((config['revision'], config['roleInventoryRevision']), (10, 5))
            self.assertEqual({k: v for k, v in config.items() if k != 'revision'},
                             {k: v for k, v in old.items() if k != 'revision'})
        self.assertEqual(hashlib.sha256((SOURCE / 'st-core-consumer-bindings.v1.json').read_bytes()).hexdigest(),
                         '6383910f824f0e858266ead9855ae28393c575e854c817e97e2bed801f07c83b')
        with self.assertRaises(ValueError):
            subject.load_manifest(SOURCE / 'combination-manifest.v3-r9.json')


if __name__ == '__main__':
    unittest.main(verbosity=2)
