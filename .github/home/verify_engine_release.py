#!/usr/bin/env python3
"""Verify release integrity only; no change to flight equations or parameters."""
import ast
import hashlib
import json
import sys
from pathlib import Path


def expected_transport_transform(source_file, patch_file):
    # Reconstruct the one existing civilian build transformation without executing its script.
    calls = [node for node in ast.walk(ast.parse(patch_file.read_text(encoding='utf-8')))
             if isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
             and node.func.id == 'modify' and len(node.args) == 3
             and isinstance(node.args[0], ast.Constant)
             and node.args[0].value == 'js/aero_core.js']
    if len(calls) != 1:
        raise ValueError('Unexpected civilian build transformation count')
    old, new = (ast.literal_eval(arg) for arg in calls[0].args[1:])
    if not isinstance(old, str) or not old or not isinstance(new, str):
        raise ValueError('Invalid civilian transformation literals')
    text = source_file.read_text(encoding='utf-8')
    if text.count(old) != 1:
        raise ValueError('Unexpected civilian transformation anchor')
    return text.replace(old, new, 1).encode('utf-8')


def engine_release(site, source, transport_patch=None):
    page = (site / 'index.html').read_text(encoding='utf-8')
    anchor = '<script src="js/volo.js"></script>'
    if page.count(anchor) != 1:
        raise ValueError('Ambiguous flight module loader')
    modules = {}
    for name in ('aero_core.js', 'fdm6.js'):
        path = site / 'js' / name
        raw = path.read_bytes()
        original = (source / name).read_bytes()
        expected = original
        transformation = name == 'aero_core.js' and transport_patch is not None
        if transformation:
            expected = expected_transport_transform(source / name, transport_patch)
        if raw != expected:
            raise ValueError('Installed engine differs from expected build: ' + name)
        tag = '<script src="js/' + name + '"></script>'
        if page.count(tag) != 1 or page.index(tag) >= page.index(anchor):
            raise ValueError('Invalid engine module load order: ' + name)
        modules[name] = {'sha256': hashlib.sha256(raw).hexdigest(),
                         'source_sha256': hashlib.sha256(original).hexdigest(),
                         'source_equivalence': 'PASS_EXPECTED_BUILD_TRANSFORM' if transformation else 'PASS'}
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
    root = Path(__file__).parent.parent
    report['engine_release'] = engine_release(site, root / 'aero', root / 'airbus' / 'patch_a380.py')
    path.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print('PASS installed engine source equivalence, load order and release fingerprints')


if __name__ == '__main__':
    main()
