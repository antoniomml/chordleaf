"""Measure full chords and separate, like-for-like simplified references."""
from collections import Counter
import json
from pathlib import Path
import runpy
import sys
import re
import numpy as np

bench = runpy.run_path(str(Path(__file__).with_name('compare-harmony.py')))
code, measure = bench['code'], bench['measure']
cache = Path(sys.argv[1])
vocabulary = {code(s["rawLabel"]) for s in bench['BASE']['MANIFEST']['dictionary']}
vocabulary.update(i*4096 + bench['FIFTH'] for i in range(12))
suffixes = {'': 'maj', 'm': 'min', '5': '(1,5)', 'dim': 'dim', 'aug': 'aug',
            'sus2': 'sus2', 'sus4': 'sus4'}


def simplify(c):
    if not c:
        return 0
    notes = {i for i in range(12) if c & (1 << i)}
    if 4 in notes:
        kind = 'aug' if 8 in notes and 7 not in notes else ''
    elif 3 in notes:
        kind = 'dim' if 6 in notes and 7 not in notes else 'm'
    elif 5 in notes:
        kind = 'sus4'
    elif 2 in notes:
        kind = 'sus2'
    else:
        kind = '5'
    return c//4096*4096 + code("C:"+suffixes[kind])


def guitar_value(label):
    if label == "N":
        return 0
    name, suffix = re.fullmatch(r'([A-G][b#]?)(.*)', label).groups()
    return code(name+":"+suffixes[suffix])


def predict(chords, simple, n):
    times = np.arange(n)*bench['BASE']['HOP']/bench['BASE']['RATE']
    exact, guitar = np.zeros(n, dtype=int), np.zeros(n, dtype=int)
    for c, label in zip(chords, simple, strict=True):
        a,b = np.searchsorted(times, [c['start'],c['end']])
        value = code(c['rawLabel'])
        if re.fullmatch(r'[A-G][b#]?5',c['label']):
            value = value//4096*4096 + bench['FIFTH']
        exact[a:b] = value
        guitar[a:b] = guitar_value(label)
    return exact, guitar


def evaluate(prefix, clusters):
    totals = {k:Counter() for k in ('before','hybrid','oldGuitar','guitar','paired')}
    paths = sorted(p for split in ('test','development','extra')
                   for p in (cache/(prefix+split)).glob('*/result.json'))
    if '--dev' in sys.argv:
        paths = [p for p in paths if p.parent.parent.name.endswith('development')]
    elif len(paths)!=177:
        raise ValueError(f'Expected 177 tracks, found {len(paths)}')
    for path in paths:
        case = bench['read_case'](path, None)
        truth = case['truth']
        basic = np.array([simplify(v) for v in truth])
        name = 'strict.json' if '--strict' in sys.argv else 'hybrid.json'
        if '--bands' in sys.argv:
            name = 'bands-strict.json' if '--strict' in sys.argv else 'bands.json'
        trial = json.loads(path.with_name(name).read_text())
        previous = trial['previous']
        old, old_guitar = predict(previous, trial['oldGuitar'],len(truth))
        new, guitar = predict(trial['hybrid'],trial['guitar'],len(truth))
        for name, result in [('before',old),('hybrid',new),('oldGuitar',old_guitar),('guitar',guitar)]:
            totals[name].update(measure(basic if 'guitar' in name.lower() else truth,result))
        diff = int(((truth==new)&(truth!=0)).sum())-int(((truth==old)&(truth!=0)).sum())
        if '--bands' in sys.argv:
            if not np.array_equal(old_guitar, guitar) or trial['oldGuitar'] != trial['guitar']:
                raise ValueError(f'Guitar mode changed for {path}')
            # Keep all players, takes and processing variants of a progression together.
            progression = path.parent.name.split('_')[1].split('-')[0]
            cluster = clusters.setdefault(progression, Counter())
            cluster.update(delta=diff, frames=int((truth>0).sum()))
        paired = totals['paired']
        paired['better' if diff>0 else 'worse' if diff<0 else 'tie']+=1
        paired['outsideCorrect']+=int(((truth==new)&~np.isin(truth,list(vocabulary))).sum())
        paired['changed']+=sum(a['label']!=b['label'] for a,b in zip(previous,trial['hybrid'],strict=True))
    return totals


if __name__ == "__main__":
    clusters = {}
    report={k:evaluate(p, clusters) for k,p in [('clean',''),('mixed','mixed-'),('spleeter','separated-'),('demucs','demucs-')]}
    if clusters:
        data = np.array([[c['delta'],c['frames']] for c in clusters.values()])
        samples = np.random.default_rng(42).choice(data, size=(10000,len(data))).sum(axis=1)
        bounds = np.percentile(100*samples[:,0]/samples[:,1],[2.5,97.5])
        print(len(data), 'progressions, bootstrap interval (pp)', bounds, file=sys.stderr)
    print(json.dumps(report,indent=2))
