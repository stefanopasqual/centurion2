#!/usr/bin/env python3
"""Independent educational reference benches; no production flight-engine imports."""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path

ATM_SOURCE = 'https://www.pdas.com/bigtables.html'
CIVIL_SOURCE = 'https://github.com/captainkw/captain-dataset/tree/fbc8303d6ce15a0006b87be1928a59f6b1e376a7'
CIVIL_BLOB = 'd2e96f9da2a95af5abaf38a1b30c6234e200ad18'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def atmosphere_reference():
    # U.S. Standard Atmosphere 1976, PDAS table 1, geometric altitude, SI.
    rows = [(0, 288.150, 101320, 1.2250), (5000, 255.676, 54048, .73643),
            (10000, 223.252, 26500, .41351), (15000, 216.650, 12112, .19476),
            (20000, 216.650, 5529.3, .088910)]
    errors = [abs(p / (287.05287 * t) / rho - 1) for _, t, p, rho in rows]
    require(max(errors) < .0002, 'reference gas-law consistency')
    require(all(a[2] > b[2] and a[3] > b[3] for a, b in zip(rows, rows[1:])), 'reference ordering')
    return {'status': 'PASS', 'source': ATM_SOURCE,
            'scope': 'published atmosphere table, not a simulator atmosphere upgrade',
            'rows': [{'height_m': h, 'temperature_K': t, 'pressure_Pa': p, 'density_kg_m3': rho}
                     for h, t, p, rho in rows], 'max_relative_consistency_error': max(errors)}


def inertia_bench():
    # Known homogeneous educational block, not aircraft mass properties.
    m, x, y, z = 12., 1., 2., 3.
    tensor = [m * (y*y + z*z)/12, m * (x*x + z*z)/12, m * (x*x + y*y)/12]
    require(tensor == [13., 10., 5.], 'analytical block benchmark')
    require(all(2*v <= sum(tensor) for v in tensor), 'physical inertia inequality')
    return {'status': 'PASS', 'scope': 'analytical homogeneous block only', 'principal_kg_m2': tensor}


def component_bench():
    # Illustrative stationary apparatus; not measurements of any aircraft or engine.
    plate = .5 * 1.225 * 2**2 * .04 * 1.28
    require(math.isclose(plate, .12544), 'flat plate bench')
    mechanical = 2 * 60 * math.tau / 60
    electrical = 24 * 1
    require(0 < mechanical < electrical, 'illustrative power balance')
    return {'aerodynamics': {'status': 'PASS', 'scope': 'stationary flat plate calculation, illustrative input',
                             'force_N': plate},
            'propulsion': {'status': 'PASS', 'scope': 'illustrative stationary electric shaft, not an engine or thrust model',
                           'mechanical_W': mechanical, 'input_W': electrical}}


def civil_log(file):
    raw = file.read_bytes()
    blob = hashlib.sha1(f'blob {len(raw)}\0'.encode() + raw).hexdigest()
    require(blob == CIVIL_BLOB, 'civil source bytes do not match pinned reference')
    reader = csv.reader(raw.decode('utf-8-sig').splitlines())
    next(reader)
    units = [v.strip() for v in next(reader)]
    names = [v.strip() for v in next(reader)]
    channels = {'OAT': 'deg C', 'IAS': 'kt', 'Pitch': 'deg', 'Roll': 'deg', 'E1 RPM': 'rpm', 'E1 %Pwr': '%'}
    index = {name: names.index(name) for name in channels}
    require(len(names) == len(set(names)) == len(units) == 71, 'civil header')
    require(all(units[index[k]] == u for k, u in channels.items()), 'civil units')
    good, bad = 0, 0
    complete = dict.fromkeys(channels, 0)
    for row in reader:
        if not any(v.strip() for v in row):
            continue
        if len(row) != len(names):
            bad += 1
            continue
        good += 1
        for k, i in index.items():
            try:
                complete[k] += int(math.isfinite(float(row[i])))
            except ValueError:
                pass
    require((good, bad) == (4064, 1), 'civil record counts changed')
    require(complete == {'OAT': 4064, 'IAS': 4064, 'Pitch': 4031, 'Roll': 4031,
                         'E1 RPM': 4064, 'E1 %Pwr': 4064}, 'civil completeness changed')
    return {'status': 'PASS_WITH_DATA_WARNING', 'scope': 'read-only civil telemetry integrity, not model validation',
            'source': CIVIL_SOURCE, 'source_git_blob_sha1': CIVIL_BLOB, 'attribution': 'Captain Flight Dataset, Kuangwei Hwang, MIT',
            'complete_rows': good, 'malformed_rows_excluded': bad, 'finite_samples': complete,
            'aircraft_dynamics_validated': False}


def build_report(telemetry=None):
    return {'schema_version': 1,
            'scope': 'isolated non-flight educational reference; no integration with aircraft engine',
            'rigid_body': {'scope': 'separate pinned 6DOF and quaternion CI', 'run_in_this_script': False},
            'atmosphere': atmosphere_reference(), 'inertia': inertia_bench(), **component_bench(),
            'civil_data': civil_log(telemetry) if telemetry else {'status': 'NOT_RUN', 'source': CIVIL_SOURCE},
            'production_aircraft_validated': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--telemetry', type=Path)
    args = parser.parse_args()
    report = build_report(args.telemetry)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print('PASS isolated reference benches; civil data:', report['civil_data']['status'])


if __name__ == '__main__':
    main()
