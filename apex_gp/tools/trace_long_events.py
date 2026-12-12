"""List long complete events in a Chrome trace (one JSON event per line, as Playwright writes them).
usage: python tools/trace_long_events.py perf/trace-x.json [min_ms=30]
Prints process/thread names and events with dur >= min_ms, sorted by time, relative to the 'race-start-call' mark."""
import sys, json, re
path = sys.argv[1]; min_us = float(sys.argv[2] if len(sys.argv) > 2 else 30) * 1000
procs, threads, longs, marks = {}, {}, [], {}
dur_re = re.compile(r'"dur":(\d+)')
with open(path, encoding='utf8') as f:
    for line in f:
        if '"ph":"M"' in line and ('process_name' in line or 'thread_name' in line):
            try:
                e = json.loads(line.strip().rstrip(','))
            except Exception:
                continue
            if e['name'] == 'process_name': procs[e['pid']] = e['args']['name']
            else: threads[(e['pid'], e['tid'])] = e['args']['name']
            continue
        if '"race-start-call"' in line or '"phase-racing"' in line:
            try:
                e = json.loads(line.strip().rstrip(','))
                if e['name'] in ('race-start-call', 'phase-racing'): marks.setdefault(e['name'], e['ts'])
            except Exception:
                pass
            continue
        m = dur_re.search(line)
        if m and int(m.group(1)) >= min_us and '"ph":"X"' in line:
            try:
                e = json.loads(line.strip().rstrip(','))
            except Exception:
                continue
            longs.append(e)
t0 = marks.get('race-start-call', 0)
print('marks', {k: round((v - t0) / 1000) for k, v in marks.items()})
for e in sorted(longs, key=lambda e: e['ts']):
    print(f"{(e['ts'] - t0) / 1000:9.0f} ms  dur {e['dur'] / 1000:7.1f}  {procs.get(e['pid'], e['pid'])}/{threads.get((e['pid'], e['tid']), e['tid'])}  {e['name']}  {json.dumps(e.get('args', {}))[:120]}")
