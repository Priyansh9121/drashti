"""Latest canonical source pin (r11): the approved Q/R core consumer bindings on top of r10, nothing else."""
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / 'src/shared/appearance'
spec = importlib.util.spec_from_file_location('ui29_r11_validator', HERE / 'validator.py')
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)
PIN = '454e0914ae9fc96a9de68686b2d6117e07b52046914d354f2e5ed8d8815311b6'


class ManifestRevision11Tests(unittest.TestCase):
    def test_latest_pin_adds_only_the_qr_consumer_bindings_to_revision10(self):
        current = subject.load_manifest()
        self.assertEqual((current['version'], current['revision']), (3, 11))
        self.assertEqual(subject.MANIFEST_SHA256, PIN)
        self.assertEqual(subject.CHECKER_VERSION, '3.0.11')
        self.assertEqual(hashlib.sha256((SOURCE / 'combination-manifest.v3-r11.json').read_bytes()).hexdigest(), PIN)
        previous = json.loads((SOURCE / 'combination-manifest.v3-r10.json').read_text())
        self.assertEqual(tuple(current['arrangements']), tuple(previous['arrangements']))
        self.assertEqual(len(current['arrangements']), 20)
        self.assertEqual(current['sharedPalette'], previous['sharedPalette'])
        self.assertEqual({k: v for k, v in current['metadata'].items() if k != 'coreQrConsumerBindings'},
                         previous['metadata'])
        self.assertEqual({k: v for k, v in current['source'].items() if k != 'coreQrConsumerBindingRuling'},
                         previous['source'])
        for arrangement, old in previous['arrangements'].items():
            config = current['arrangements'][arrangement]
            self.assertEqual((config['revision'], config['roleInventoryRevision']), (11, 5))
            self.assertEqual({k: v for k, v in config.items() if k != 'revision'},
                             {k: v for k, v in old.items() if k != 'revision'})
        self.assertEqual(hashlib.sha256((SOURCE / 'qr-core-consumer-bindings.v1.json').read_bytes()).hexdigest(),
                         '53e26c2b7f6bef9be0b90957c4b77b449daf7823f7cc198e560b04656c7358a4')
        with self.assertRaises(ValueError):
            subject.load_manifest(SOURCE / 'combination-manifest.v3-r10.json')


if __name__ == '__main__':
    unittest.main(verbosity=2)
