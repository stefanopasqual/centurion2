#!/usr/bin/env python3
"""Verify release integrity only; no change to flight equations or parameters."""
import hashlib
import json
import sys
from pathlib import Path


def engine_release(site, source):
    page = (site / 'index.html').read_text(encoding='utf-8')
    anchor = '<script src="js/volo.js"></script>'
    if page.count(anchor) != 1:
        raise ValueError('Ambiguous flight module loader')
    modules = {}
    for name in ('aero_core.js', 'fdm6.js'):
        path = site / 'js' / name
        raw = path.read_bytes()
        if raw != (source / name).read_bytes():
            raise ValueError('Installed engine differs from repository: ' + name)
        tag = '<script src="js/' + name + '"></script>'
        if page.count(tag) != 1 or page.index(tag) >= page.index(anchor):
            raise ValueError('Invalid engine module load order: ' + name)
        modules[name] = {'sha256': hashlib.sha256(raw).hexdigest(),
                         'source_equivalence': 'PASS'}
    modules['volo.js'] = {
        'sha256': hashlib.sha256((site / 'js' / 'volo.js').read_bytes()).hexdigest(),
        'source_equivalence': 'NOT_APPLICABLE_GENERATED'
    }
    return {'status': 'PASS', 'scope': 'byte integrity and script load order before packaging',
            'modules': modules, 'aircraft_coefficients': 'gameplay estimates; not flight-test validated',
            'production_aircraft_validated': False}


def main():
    site = Path(sys.argv[1])
    path = site / 'ai-academy' / 'science-reference.json'
    report = json.loads(path.read_text(encoding='utf-8'))
    if report.get('production_aircraft_validated') is not False:
        raise ValueError('Invalid science report scope')
    report['engine_release'] = engine_release(site, Path(__file__).parent.parent / 'aero')
    path.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print('PASS installed engine source equivalence, load order and release fingerprints')


if __name__ == '__main__':
    main()
