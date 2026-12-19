"""Estimate each interval independently on clean GuitarSet, keeping compositions together."""
import json
from pathlib import Path
import runpy
import sys
from collections import Counter
import numpy as np
from sklearn.linear_model import LogisticRegression

bench = runpy.run_path(str(Path(__file__).with_name('compare-harmony.py')))
cache = Path(sys.argv[1])
rows, masks, groups, players = [], [], [], []
strict = "--strict" in sys.argv
export_quality = runpy.run_path(str(Path(__file__).with_name("fit-quality.py")))["export_model"]
prefix = 'bands-' if '--bands' in sys.argv else ''
cases = []
paths = sorted(p for split in ('test', 'development', 'extra')
               for p in (cache/split).glob('*/result.json'))
if len(paths) != 177:
    raise ValueError('Expected 177 clean tracks')
for p in paths:
    c = bench['read_case'](p, None)
    cases.append(c)
    vectors = json.loads(p.with_name(prefix+'evidence.json').read_text())
    for chord, x in zip(c['record']['chords'], vectors, strict=True):
        if x is None:
            continue
        a, b = [round(chord[k]/bench['DT']) for k in ('start', 'end')]
        target, length = Counter(c['truth'][a:b]).most_common(1)[0]
        if not target or target//4096 != bench['code'](chord['rawLabel'])//4096 or length < .6*(b-a):
            continue
        rows.append(x)
        masks.append(target % 4096)
        groups.append(c['group'])
        players.append(int(c['name'].split('_')[0]))
# Strict folds omit all takes of the performer as well as all versions of
# the held-out compositions. Refit the prior classifier on the same subset.
folds = [(g, i) for g in (1, 2, 3) for i in range(6)] if strict else [(g, None) for g in (1,2,3,0)]
for group, player in folds:
    keep = np.array(groups) != group
    suffix = str(group)
    if player is not None:
        keep &= np.array(players) != player
        suffix += f"-{player}"
        if not prefix:
            others = [c for c in cases if int(c['name'].split('_')[0]) != player]
            export_quality(others, group, cache/f"quality-{suffix}.json")
    x = np.asarray(rows)[keep]
    y = np.array(masks)[keep]
    weights = []
    for interval in ([2,7,9,10,11] if prefix else range(12)):
        t = (y >> interval) & 1
        if t.min() == t.max():
            coeff = [20 if t[0] else -20] + [0]*x.shape[1]
        else:
            model = LogisticRegression(alpha=.35, max_iter=500).fit(x, t)
            coeff = np.r_[model.intercept_, model.coef_[0]]
        weights.append([round(float(v), 6) for v in coeff])
    (cache/f'{prefix}notes-{suffix}.json').write_text(json.dumps(weights, indent=2)+'\n')
    print(group,len(y))
