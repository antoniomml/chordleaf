"""Measure coverage of optional chord alternatives, separate from automatic accuracy."""
from collections import Counter, defaultdict
from pathlib import Path
import json
import runpy
import sys
import re
import numpy as np
from sklearn.linear_model import LogisticRegression

code = runpy.run_path(str(Path(__file__).with_name("compare-harmony.py")))["code"]
def encode(label):
    root, quality = re.fullmatch(r"([A-G][b#]?)(.*)",label.split("/")[0]).groups()
    no5 = quality.endswith("no5")
    quality = quality.removesuffix("no5")
    quality = {"":"maj", "5":"(1,5)", "6":"maj6", "m":"min", "m7":"min7",
               "m9":"min9","m6":"min6","add9":"maj(9)", "madd9":"min(9)"}.get(quality,quality)
    return code(root+":"+quality+("(*5)" if no5 else ""))




target = runpy.run_path(str(Path(__file__).with_name("train-billboard.py")))["target"]
step = 512 / 22050
totals = defaultdict(Counter)
data = []
sources = {r["signal"]:r["out"] for r in json.loads(Path(sys.argv[2]).read_text())} if len(sys.argv)>2 else {}
for row in json.loads(Path(sys.argv[1]).read_text()):
    key = row["group"]
    if key=="open":
        totals[key].update(tracks=1, ms=row["ms"], seconds=row["duration"],
                           proposals=len(row["suggestions"]), events=row["events"])
        assert len(row["temporal"]) and len(row["temporal"])==len(row["local"])

        continue
    train = key.endswith("development") or key.startswith("train-")
    group = "guitar" if key.endswith(("extra","test")) else key
    record = json.loads((Path(row["signal"])/"result.json").read_text())
    truth = np.zeros(int(np.ceil(record["duration"]/step)), dtype=int)
    triads = np.full(len(row["local"]), -1)
    for e in record["events"]:
        a = e["time"]
        truth[max(0,int(np.ceil(a/step))):int(np.ceil((a+e["duration"])/step))] = code(e["value"])
        triads[max(0,int(np.ceil(a/(10*step)))):int(np.ceil((a+e["duration"])/(10*step)))] = target(e["value"])
    if not train:
        valid=triads>=0
        current = np.full(len(triads), -1)
        if sources:
            for chord in json.loads(Path(sources[row["signal"]]).read_text())["revised"]:
                a,b=(int(np.ceil(chord[k]/(10*step))) for k in ("start","end"))
                if not re.fullmatch(r"[A-G][b#]?5",chord["label"]):
                    current[a:b]=target(chord["rawLabel"])
        totals[key].update(hybrid=int(((current==triads)&valid).sum()),tracks=1, frames=int(valid.sum()), ms=row["ms"],
                           local=int(((row["local"]==triads)&valid).sum()),
                           temporal=int(((row["temporal"]==triads)&valid).sum()))
    for case in row["cases"]:
        e = case["event"]
        y = truth[int(np.ceil(e["start"]/step)):int(np.ceil(e["end"]/step))]
        y = y[y>0]
        if not len(y):
            continue
        hits = [int((y==encode(label)).mean()>.5) for label in e["alternatives"]]
        data.append((train,group,np.subtract(*case["features"]),hits))
for keys in (("test","extra"), ("mixed-test","mixed-extra"), ("test-voice","test-validation"), ("test-aam","test-control")):
    if all(k in totals for k in keys):
        totals["+".join(keys)] = totals[keys[0]] + totals[keys[1]]
for key, c in totals.items():
    if c["frames"]:
        print(key, c["tracks"], c["frames"], *(round(100*c[k]/c["frames"],2) for k in (("local","temporal","hybrid") if sources else ("local","temporal"))))
    else:
        print(key, c)
for columns in (6,7):
    points=[(x[:columns],hits[0]) for train,_,x,hits in data if train and sum(hits)==1]
    if not points:
        break
    model=LogisticRegression(C=1,fit_intercept=False).fit(*zip(*points))
    print("training",len(points),model.coef_)
    counts=defaultdict(Counter)
    for train,group,x,hits in data:
        if train:
            continue
        flip=int(x[:columns]@model.coef_[0]<0)
        for k in (group,"total"):
            counts[k].update(valid=1,before=hits[0],after=hits[flip],flipped=flip)
    print(dict(counts))
