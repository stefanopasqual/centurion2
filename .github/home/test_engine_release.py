import tempfile
import unittest
from pathlib import Path
from verify_engine_release import engine_release


class EngineReleaseTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.site = root / 'site'
        self.src = root / 'source'
        self.src.mkdir()
        (self.site / 'js').mkdir(parents=True)
        for name in ('aero_core.js', 'fdm6.js'):
            (self.src / name).write_bytes(name.encode())
            (self.site / 'js' / name).write_bytes(name.encode())
        (self.site / 'js' / 'volo.js').write_bytes(b'generated')
        self.page = self.site / 'index.html'
        self.page.write_text(''.join('<script src="js/'+n+'"></script>' for n in ('aero_core.js','fdm6.js','volo.js')), encoding='utf-8')

    def test_exact_release(self):
        r = engine_release(self.site, self.src)
        self.assertEqual(r['status'], 'PASS')
        self.assertFalse(r['production_aircraft_validated'])
        self.assertEqual(len(r['modules']['fdm6.js']['sha256']), 64)

    def test_different_installed_bytes_rejected(self):
        (self.site / 'js' / 'fdm6.js').write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'differs'):
            engine_release(self.site, self.src)

    def test_existing_build_transform_is_checked_exactly(self):
        patch = self.src / 'transport.py'
        patch.write_text("modify('js/aero_core.js', 'aero_core.js', 'civilian-build-fixture')", encoding='utf-8')
        installed = self.site / 'js' / 'aero_core.js'
        installed.write_bytes(b'civilian-build-fixture')
        result = engine_release(self.site, self.src, patch)
        self.assertEqual(result['modules']['aero_core.js']['source_equivalence'], 'PASS_EXPECTED_BUILD_TRANSFORM')
        installed.write_bytes(b'civilian-build-fixture altered')
        with self.assertRaisesRegex(ValueError, 'differs'):
            engine_release(self.site, self.src, patch)
        patch.write_text("modify('js/aero_core.js', 'absent', 'replacement')", encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'anchor'):
            engine_release(self.site, self.src, patch)

    def test_duplicate_or_late_module_rejected(self):
        page = self.page.read_text(encoding='utf-8')
        for bad in (page + '<script src="js/fdm6.js"></script>',
                    '<script src="js/volo.js"></script><script src="js/aero_core.js"></script><script src="js/fdm6.js"></script>'):
            with self.subTest(page=bad):
                self.page.write_text(bad, encoding='utf-8')
                with self.assertRaisesRegex(ValueError, 'load order'):
                    engine_release(self.site, self.src)


if __name__ == '__main__':
    unittest.main()
