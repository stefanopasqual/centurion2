"""ASK 21 civil-only descriptive table; not a flight dynamics model or flight planning tool."""
import csv
import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).parent
SOURCE_BLOB = '9fb43e584fc4412a54ae533bd8b42e7d381ee24c'


def screen(path=ROOT / 'polar-source.csv'):
    raw = path.read_bytes().replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
    blob = hashlib.sha1(f'blob {len(raw)}\0'.encode() + raw).hexdigest()
    if blob != SOURCE_BLOB:
        raise ValueError('Unexpected reference data')
    groups = {470: [], 570: []}
    for r in csv.DictReader(raw.decode().splitlines()):
        groups[int(r['mass_kg'])].append((float(r['speed_kmh']), float(r['sink_m_s'])))
    result = []
    for mass, rows in groups.items():
        assert len(rows) == 18
        assert all(a[0] < b[0] for a, b in zip(rows, rows[1:]))
        # Same fixed alternating-row split for each group, including both endpoints.
        anchors = [r for i, r in enumerate(rows) if i % 2 == 0 or i == len(rows) - 1]
        holdout = [r for i, r in enumerate(rows) if i % 2 and i != len(rows) - 1]
        def estimate(v):
            if not math.isfinite(v) or not anchors[0][0] <= v <= anchors[-1][0]:
                return None
            for (x0, y0), (x1, y1) in zip(anchors, anchors[1:]):
                if x0 <= v <= x1:
                    return y0 + (y1 - y0) * (v - x0) / (x1 - x0)
        assert estimate(anchors[0][0] - 1) is None
        assert estimate(anchors[-1][0] + 1) is None
        assert estimate(float('nan')) is None
        assert all(math.isclose(estimate(v), y, abs_tol=1e-12) for v, y in anchors)
        errors = [abs(estimate(v) - y) for v, y in holdout]
        passed = sum(e <= max(.05, .05*y) + 1e-12 for e, (_, y) in zip(errors, holdout))
        result.append({'mass_kg': mass, 'calibration_rows': len(anchors), 'holdout_rows': len(holdout),
                       'holdout_pass': passed, 'holdout_fail': len(holdout)-passed,
                       'rms_m_s': math.sqrt(sum(e*e for e in errors)/len(errors)),
                       'max_abs_error_m_s': max(errors)})
    return {'version': 'v06', 'source_git_blob_sha1': blob,
            'scope': 'civil ASK 21 static within-group interpolation; no dynamics, controls or propulsion',
            'split': 'retrospective, same source, not blind or independent; previous v05 holdout was different',
            'groups': result, 'independent_validation': False,
            'production_aircraft_validated': False, 'verdict': 'HOLD_INDEPENDENT_VALIDATION'}


if __name__ == '__main__':
    print(json.dumps(screen(), indent=2))
