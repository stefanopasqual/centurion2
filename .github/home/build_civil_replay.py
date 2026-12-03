#!/usr/bin/env python3
"""Read-only recorded civil data summary, not a simulator or controller."""
import argparse
import csv
from datetime import datetime
import json
import math
from pathlib import Path
from statistics import mean
from science_reference import civil_log

CHANNELS = {'IAS': 'kt', 'OAT': 'deg C', 'Pitch': 'deg', 'Roll': 'deg'}


def summarize(path):
    verified = civil_log(path)
    reader = csv.reader(path.read_text(encoding='utf-8-sig').splitlines())
    next(reader)
    next(reader)
    names = [x.strip() for x in next(reader)]
    idx = {k: names.index(k) for k in ('Lcl Date', 'Lcl Time', *CHANNELS)}
    start, last, duplicates, rows = None, -1, 0, 0
    bins = {}
    for row in reader:
        if len(row) != len(names):
            continue
        stamp = datetime.fromisoformat(row[idx['Lcl Date']].strip()+'T'+row[idx['Lcl Time']].strip())
        if start is None:
            start = stamp
        t = int((stamp-start).total_seconds())
        if t < last:
            raise ValueError('Non-monotonic timestamps')
        duplicates += int(t == last)
        last = t
        rows += 1
        b = bins.setdefault(t//10, {'count': 0, 'values': {k: [] for k in CHANNELS}})
        b['count'] += 1
        for k in CHANNELS:
            try:
                v = float(row[idx[k]])
            except ValueError:
                continue
            if math.isfinite(v):
                b['values'][k].append(v)
    output = []
    for i in range(last//10+1):
        b = bins.get(i, {'count': 0, 'values': {k: [] for k in CHANNELS}})
        output.append({'t': i*10, 'count': b['count'],
                       'values': {k: round(mean(v), 4) if v else None for k,v in b['values'].items()},
                       'valid': {k: len(v) for k,v in b['values'].items()}})
    if rows != verified['complete_rows'] or sum(b['count'] for b in output) != rows:
        raise ValueError('Civil row count mismatch')
    for k in CHANNELS:
        if sum(b['valid'][k] for b in output) != verified['finite_samples'][k]:
            raise ValueError('Civil channel count mismatch: '+k)
    if (last, duplicates, len(output)) != (4219, 1, 422):
        raise ValueError('Pinned source timeline mismatch')
    return {'scope':'civil recorded data; ten-second means; no location or flight controls',
            'durationSeconds': last, 'duplicateTimestamps': duplicates,
            'malformedRowsExcluded': verified['malformed_rows_excluded'],
            'channels':CHANNELS,'rows':rows,'bins':output,'source':verified['source'],
            'sourceBlob':verified['source_git_blob_sha1'],'production_aircraft_validated':False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--telemetry', type=Path)
    args = parser.parse_args()
    data = summarize(args.telemetry) if args.telemetry else None
    template = (Path(__file__).parent/'civil_replay.html').read_text(encoding='utf-8')
    marker = '__CIVIL_DATA_JSON__'
    if template.count(marker) != 1:
        raise ValueError('Civil template marker')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(template.replace(marker,json.dumps(data,ensure_ascii=True).replace('<','\\u003c')),encoding='utf-8')
    if args.telemetry:
        license_file = args.telemetry.parent.parent/'LICENSE'
        (args.output.parent/'civil-data-LICENSE.txt').write_bytes(license_file.read_bytes())
        print('PASS civil replay:',data['rows'], 'records,',len(data['bins']),'bins')
    else:
        print('Civil replay: source not supplied')


if __name__ == '__main__':
    main()
