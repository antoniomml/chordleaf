"""Shared pitch-class detector fitted only on clean, performed GuitarSet labels."""
from pathlib import Path
import json
import runpy
import sys
import numpy as np
from sklearn.neural_network import MLPClassifier
from threadpoolctl import threadpool_limits

bench = runpy.run_path(str(Path(__file__).with_name('compare-harmony.py')))
base, cache = map(Path, sys.argv[1:3])
rows, targets, groups, players = [], [], [], []
paths = sorted(p for split in ('test','development','extra')
               for p in (cache/split).glob('*/result.json'))
if len(paths)!=177:
    raise ValueError('Missing GuitarSet takes')
for path in paths:
    case = bench['read_case'](path,None)
    track = path.parent
    features = json.loads((base/track.parent.name/track.name/'partials.json').read_text())
    chords = json.loads((track/'wave.json').read_text())['hybrid']
    for e,x in zip(chords, features, strict=True):
        if x is None:
            continue
        a,b = [round(e[k]/bench['DT']) for k in ('start','end')]
        y = case['truth'][a:b]
        if not len(y) or (y>0).mean()<.85:
            continue
        # The model sees only the spectrum, never a chord label or a root.
        for pitch,row in enumerate(x):
            fraction = np.mean(((y%4096)>>((pitch-y//4096)%12))&1)
            if .2<fraction<.8:
                continue
            rows.append(row)
            targets.append(fraction>=.8)
            groups.append(case['group'])
            players.append(int(track.name.split('_')[0]))
x,y = np.array(rows),np.array(targets)
with threadpool_limits(limits=1):
    for group in range(4):
        for player in ([None,*range(6)] if group else [None]):
            keep = np.array(groups)!=group
            suffix = str(group)
            if player is not None:
                keep &= np.array(players)!=player
                suffix += f'-{player}'
            model = MLPClassifier(hidden_layer_sizes=(12,), batch_size=256,
                                  random_state=42, max_iter=100, tol=.0005,
                                  n_iter_no_change=5).fit(x[keep],y[keep])
            w = [dict(w=a.T.round(6).tolist(), b=b.round(6).tolist())
                 for a,b in zip(model.coefs_,model.intercepts_,strict=True)]
            (base/f'net-{suffix}.json').write_text(json.dumps(w)+'\n')
            print(suffix,int(keep.sum()),model.n_iter_,flush=True)
