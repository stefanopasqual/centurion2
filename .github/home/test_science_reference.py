import tempfile
import unittest
from pathlib import Path
from science_reference import build_report, civil_log


class ScienceReferenceTest(unittest.TestCase):
    def test_build_without_data_never_claims_validation(self):
        report = build_report()
        self.assertEqual(report['schema_version'], 1)
        self.assertEqual(report['civil_data']['status'], 'NOT_RUN')
        self.assertFalse(report['production_aircraft_validated'])
        self.assertFalse(report['rigid_body']['run_in_this_script'])
        for key in ('atmosphere', 'inertia', 'aerodynamics', 'propulsion'):
            self.assertEqual(report[key]['status'], 'PASS')
            self.assertTrue(report[key]['scope'])

    def test_corrupted_source_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / 'corrupted.csv'
            file.write_bytes(b'altered data')
            with self.assertRaisesRegex(ValueError, 'pinned reference'):
                civil_log(file)


if __name__ == '__main__':
    unittest.main()
