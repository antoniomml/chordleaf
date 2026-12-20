"""Separate experiment on root and mode. Never infer extensions from triad labels."""
from collections import Counter
import csv
import json
from pathlib import Path
import runpy
import sys

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold

tools = runpy.run_path(str(Path(__file__).with_name("train-fusion.py")))
folder = Path(sys.argv[1])
rows = json.loads((folder/"features.json").read_text())
review = sys.argv[2] if len(sys.argv)>2 else None
passages = tools["read_passages"](review)
with Path(__file__).with_name("open-passages.tsv").open() as f:
    artists = {r["sha256"]:r["artist"].strip().casefold() for r in csv.DictReader(f, delimiter="\t")}


def collect(row):
    # A seventh and its underlying triad are the same target here.
    for e, candidates, n, hits in tools["examples"](row, passages, basic=True):
        if not candidates:
            yield None, n, hits[:1], False
            continue
        labels = [tools["chord"](tools["raw"](e), True)]
        indices = [0]
        for j,c in enumerate(candidates[1:], 1):
            t = tools["chord"](tools["triad"](c["label"]), True)
            if t not in labels:
                labels.append(t)
                indices.append(j)
        x = np.array([candidates[i]["values"] for i in indices])
        # Only allow changes to plain major/minor chords.
        yield x, n, [hits[i] for i in indices], bool(e.get("review")) and not x[0,4]


def fit(tracks):
    x, y = [], []
    for track in tracks:
        for cs,n,hits,_ in track:
            if cs is not None:
                x.extend(cs)
                y.extend(h>n/2 for h in hits)
    model = LogisticRegression(C=.3, max_iter=500).fit(x,y)
    return dict(bias=round(float(model.intercept_[0]),7), weights=model.coef_[0].round(7).tolist())


def evaluate(model, tracks):
    totals = Counter()
    for track in tracks:
        for cs, n, hits, allow in track:
            top = 0
            if allow:
                scores = 1/(1+np.exp(-cs@model["weights"]-model["bias"]))
                best = scores.argmax()
                if scores[best] >= .50 and scores[best]-scores[0]>.20:
                    top = int(best)
            totals.update(frames=n,base=hits[0],after=hits[top],edits=int(top!=0),
                          better=int(hits[top]>hits[0]),worse=int(hits[top]<hits[0]))
    return totals


def report(key, c):
    print(key, dict(c), *(round(100*c[k]/c["frames"],3) for k in ("base","after")))


development, songs, groups, other = [], [], [], []
for row in rows:
    key = row["group"]
    if key=="open":
        if row["sha"] in passages:
            songs.append(list(collect(row)))
            groups.append(artists[row["sha"]])
    elif key in tools["TRAIN"]:
        development.append(list(collect(row)))
    else:
        other.append(list(collect(row)))
if len(songs)!=len(passages) or len(set(groups))<5:
    raise ValueError("Provide recordings for all passages and at least five reviewed artists")
print("tracks",len(development),len(songs),len(other))
held = Counter()
for train,test in GroupKFold(5).split(songs,groups=groups):
    assert set(groups[i] for i in train).isdisjoint(groups[i] for i in test)
    model = fit(development+[songs[i] for i in train])
    held.update(evaluate(model,[songs[i] for i in test]))
report("open, artist held out",held)
final = fit(development+songs)
report("other, simplified", evaluate(final,other))
(folder/("reviewed-triad-fusion.json" if review else "triad-fusion.json")).write_text(json.dumps(final))
