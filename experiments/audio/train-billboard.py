"""Train a root-relative chord verifier offline. No reference boundaries at inference."""
import hashlib
import json
from functools import cache
from pathlib import Path
import runpy
import sys

import mir_eval
import numpy as np
from sklearn.neural_network import MLPClassifier
from threadpoolctl import threadpool_limits

clean = runpy.run_path(str(Path(__file__).with_name('prepare-billboard.py')))['clean']
rotations = (np.arange(12)[:, None] + np.arange(12)) % 12


def partition(rows):
    # Connected components prevent covers and repeated artists crossing partitions.
    parents = {}

    def find(k):
        if parents.setdefault(k, k) != k:
            parents[k] = find(parents[k])
        return parents[k]

    for r in rows:
        a, t = find('a'+clean(r['artist'])), find('t'+clean(r['title']))
        parents[max(a,t)] = min(a,t)
    for r in rows:
        group = find('a'+clean(r['artist']))
        bucket = int(hashlib.sha256(group.encode()).hexdigest(), 16) % 100
        r['split'] = 'train' if bucket < 75 else 'dev' if bucket < 85 else 'test'


@cache
def target(label):
    if label in ('N','X'):
        return -1
    root, notes, _ = mir_eval.chord.encode(label, reduce_extended_chords=True)
    if root < 0 or notes[3] == notes[4] or not notes[7]:
        return -2
    return int(root + 12 * notes[3])


def normalize(x):
    return x / np.maximum(1e-8, np.linalg.norm(x, axis=-1, keepdims=True))


def examples(folder, r):
    raw = np.load(folder/'tracks'/f"{int(r['id'])}.npy")
    times = raw[::5,0]
    truth = np.full(len(times), -1)
    for line in r['labels']:
        if not line.strip(): continue
        start, end, label = line.split()
        a,b = np.searchsorted(times,[float(start),float(end)])
        truth[a:b] = target(label)
    chroma = normalize(raw[:,1:].astype(float))
    sums = np.vstack([np.zeros(12),chroma.cumsum(axis=0)])
    centers = np.arange(0,len(raw),5)
    local = normalize(sums[np.minimum(centers+8,len(raw))]-sums[np.maximum(centers-7,0)])
    song = normalize(chroma.sum(axis=0))
    return np.c_[local,np.broadcast_to(song,local.shape)], truth


def rotated(x):
    return np.concatenate([x[:, :12][:,rotations],x[:,12:][:,rotations]],axis=2)


def fit(folder, rows):
    xs, ys = [], []
    for r in rows:
        x,y = examples(folder,r)
        idx = np.flatnonzero(y>=0)[::6]
        xs.append(rotated(x[idx]).reshape(-1,24))
        ys.append(np.where(y[idx,None]%12==np.arange(12),1+y[idx,None]//12,0).ravel())
    model = MLPClassifier(hidden_layer_sizes=(32,),random_state=42,batch_size=1024,
                          max_iter=40, n_iter_no_change=5, tol=.0003)
    model.fit(np.vstack(xs),np.concatenate(ys))
    print('training windows',sum(map(len,ys))//12,model.n_iter_)
    return [{'weights':w.T.round(7).tolist(),'bias':b.round(7).tolist()}
            for w,b in zip(model.coefs_,model.intercepts_,strict=True)]


def evaluate(folder, rows, layers):
    scores = np.zeros(7,dtype=int)
    wins = 0
    for r in rows:
        x,y = examples(folder,r)
        valid = y>=0
        z = rotated(x[valid])
        tones = z[:,:,:12]
        baseline = (tones[:,:,[4,3]] + (tones[:,:,0]+tones[:,:,7])[:,:,None]).transpose(0,2,1)
        for i,layer in enumerate(layers):
            z = z @ np.array(layer['weights']).T + layer['bias']
            if i==0:
                z = np.maximum(0,z)
        logits = (z[:,:,1:] - z[:,:,:1]).transpose(0,2,1)
        truth = y[valid]
        before,after = [v.reshape(-1,24).argmax(axis=1) for v in (baseline,logits)]
        wins += int((after==truth).sum()>(before==truth).sum())
        scores += [len(y),sum(y==-2),len(truth),sum(before%12==truth%12),
                   sum(after%12==truth%12),sum(before==truth),sum(after==truth)]
    print('total,excluded chord,valid,roots before/after,majmin before/after',scores,
          'wins',wins,'percent',scores[3:]*100/scores[2])


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    rows = json.loads((folder/'tracks.json').read_text())
    partition(rows)
    groups = {s:[r for r in rows if r['split']==s] for s in ('train','dev','test')}
    for s,rs in groups.items():
        print(s,len(rs),len({clean(r['artist']) for r in rs}),flush=True)
    path = Path(__file__).resolve().parents[2]/'src/browser-audio/billboard.json'
    with threadpool_limits(limits=1):
        if '--fit' in sys.argv:
            path.write_text(json.dumps(fit(folder,groups['train']),separators=(',',':'))+'\n')
        evaluate(folder, groups['test' if '--test' in sys.argv else 'dev'], json.loads(path.read_text()))
