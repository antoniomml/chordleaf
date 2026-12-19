"""Fit independent pitch and harmonic heads, plus a transposition-invariant change prior."""
import json
from pathlib import Path
import runpy
import sys
import numpy as np
from sklearn.neural_network import MLPClassifier
from threadpoolctl import threadpool_limits

def changes(folder):
    bb = runpy.run_path(str(Path(__file__).with_name('train-billboard.py')))
    rows = json.loads((folder/'tracks.json').read_text())
    bb['partition'](rows)
    counts = np.ones((2,24))
    for row in rows:
        if row['split'] != 'train':
            continue
        prev = -1
        for line in row['labels']:
            if not line.strip():
                continue
            current = bb['target'](line.split()[-1])
            if min(prev,current)>=0 and current!=prev:
                counts[prev//12,12*(current//12)+(current-prev)%12] += 1
            prev = current
    return np.log(counts/counts.sum(axis=1,keepdims=True)*23).round(5).tolist()

def fit(data):
    # Three random transpositions of each frame. Share the same weights
    # across all pitches so the key is never a class identifier.
    rng = np.random.default_rng(42)
    rows = np.repeat(data[:196608],3,axis=0)
    pitch = rng.integers(12,size=len(rows))
    indices = (pitch[:,None]+np.arange(12))%12
    x = np.take_along_axis(rows[:,14:],indices,axis=1)
    root = rows[:,0]==pitch
    target = np.c_[rows[np.arange(len(rows)),pitch+2],root,
                   root & np.isin(rows[:,1],[0,3,5,9,10,12,15]),
                   root & np.isin(rows[:,1],[1,4,8,11,13,14])]
    net = MLPClassifier(hidden_layer_sizes=(32,16),batch_size=1024,random_state=42,
                        max_iter=40,tol=.0005,n_iter_no_change=4)
    net.fit(x,target)
    print('iterations',net.n_iter_)
    return [dict(w=w.T.astype(float).round(6).tolist(),b=b.astype(float).round(6).tolist())
            for w,b in zip(net.coefs_,net.intercepts_,strict=True)]

if __name__=='__main__':
    folder = Path(sys.argv[1])
    data = np.fromfile(folder/'examples.f32',dtype='<f4').reshape(204800,26)
    with threadpool_limits(limits=1):
        layers = fit(data)
    model = dict(layers=layers,changes=changes(Path(sys.argv[2])))
    (Path(__file__).parents[2]/'src/browser-audio/wave.json').write_text(json.dumps(model)+'\n')
