"""Fit on development partitions only. Score the exported weights separately with score-second.py."""
from pathlib import Path
import json
import runpy
import sys
import re
import numpy as np
from sklearn.linear_model import LogisticRegression

tools=runpy.run_path(str(Path(__file__).with_name("compare-hybrid.py")))
code=tools["code"]
step=512/22050
root=Path(sys.argv[1])
def read(path):
    return json.loads(Path(path).read_text())

def chord(label,raw=None):
    if re.fullmatch(r"[A-G][b#]?5",label):
        return code(label[:-1]+":(1,5)")
    return code(raw or (label[:-1]+":min" if label.endswith("m") else label+":maj"))

def load(item):
    record=read(Path(item["signal"])/"result.json")
    truth=np.zeros(int(np.ceil(record["duration"]/step)),dtype=int)
    for e in record["events"]:
        a,b=e["time"],e["time"]+e["duration"]
        truth[max(0,int(np.ceil(a/step))):int(np.ceil(b/step))]=code(e["value"])
    events=read(Path(item["dir"])/"fine.json")["hybrid"]
    trial=read(item["out"])
    points=[]
    for e,row in zip(events,trial["rows"],strict=True):
        span=truth[int(np.ceil(e["start"]/step)):int(np.ceil(e["end"]/step))]
        span=span[span>0]
        if not len(span):continue
        original=chord(e["label"],e["rawLabel"])
        hits=[int((span==original).sum())]
        if row:
            hits.extend(int((span==chord(c["label"])).sum()) for c in row[1:])
        points.append((len(span),hits,row))
    return points,trial["ms"]

X,y=[],[]
for item in read(root/"sources.json"):
    group=item["group"]
    if group.endswith("development") or group.startswith("train-"):
        for n,hits,row in load(item)[0]:
            if row:
                for c,h in zip(row,hits,strict=True):
                    X.append(c["values"])
                    y.append(h>n/2)
fit=LogisticRegression(C=.25,max_iter=500).fit(X,y)
weights=[float(x) for x in np.round(fit.coef_[0],6)]
model=dict(bias=round(float(fit.intercept_[0]),6),weights=weights)
(root/"model.json").write_text(json.dumps(model))
print("training candidates",len(y))
