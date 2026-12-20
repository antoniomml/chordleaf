"""Fit chord fusion only on development material. The open excerpts are never training data."""
from collections import defaultdict
from functools import cache
import csv
import json
from pathlib import Path
import re
import sys

import mir_eval
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold

STEP = 512 / 22050
TRAIN = {"development", "mixed-development", "demucs-development",
         "separated-development", "train-aam", "train-voice"}


@cache
def chord(label, simple=False):
    root, notes, _ = mir_eval.chord.encode(label, reduce_extended_chords=True)
    if root < 0:
        return -1
    if simple:
        if notes[3] == notes[4] or not notes[7]:
            return -1
        return int(root + 12 * notes[3])
    return int(4096 * root + sum(1 << int(i) for i in np.flatnonzero(notes)))


def triad(label):
    return label[:-1]+":min" if label.endswith("m") else label+":maj"


def raw(e):
    if re.fullmatch(r"[A-G][b#]?5", e["label"]):
        return e["label"][:-1]+":(1,5)"
    return e["rawLabel"]


def read_passages(review=None):
    passages = defaultdict(list)
    with Path(__file__).with_name("open-passages.tsv").open() as stream:
        for r in csv.DictReader(stream, delimiter="\t"):
            key = r["sha256"]
            start, end = float(r["start"]), float(r["end"])
            if not (0 <= start < end and (not passages[key] or passages[key][-1][1] <= start)):
                raise ValueError(r)
            passages[key].append((start, end, triad(r["triad"])))
    if review is None:
        return passages
    allowed = {(sha, a, b) for sha, spans in passages.items() for a,b,_ in spans}
    verified = defaultdict(list)
    with Path(review).open() as stream:
        for r in csv.DictReader(stream, delimiter="\t"):
            key = r["sha256"]
            a,b = float(r["start"]),float(r["end"])
            if (key,a,b) not in allowed:
                raise ValueError(f"Unknown or duplicate interval: {r}")
            allowed.remove((key,a,b))
            label = r["triad"]
            if label in ("","X"):
                continue
            if not re.fullmatch(r"[A-G][b#]?m?",label):
                raise ValueError(r)
            verified[key].append((a,b,triad(label)))
    if not verified:
        raise ValueError("No reviewed triads")
    return verified


def examples(row, passages, basic=False):
    simple = basic or row["group"] == "open"
    if row["group"] == "open":
        intervals = passages[row["sha"]]
    else:
        events = json.loads((Path(row["signal"])/"result.json").read_text())["events"]
        intervals = [(e["time"], e["time"]+e["duration"], e["value"]) for e in events]
    truth = np.full(int(np.ceil(row["duration"]/STEP)), -1)
    for start, end, label in intervals:
        if row["group"] == "open" and end > row["duration"]:
            raise ValueError(row["sha"])
        truth[max(0,int(np.ceil(start/STEP))):int(np.ceil(end/STEP))] = chord(label, simple)
    for e, candidates in zip(row["events"], row["features"], strict=True):
        span = truth[int(np.ceil(e["start"]/STEP)):int(np.ceil(e["end"]/STEP))]
        span = span[span>=0]
        if len(span):
            hits = [int((span==chord(raw(e),simple)).sum())]
            if candidates:
                assert candidates[0]["label"] == e["label"]
                hits.extend(int((span==chord(triad(c["label"]),simple)).sum()) for c in candidates[1:])
            yield e, candidates, len(span), hits


def fit(rows, columns):
    X, y, groups, examples_by_event = [], [], [], []
    for row in rows:
        if row["group"] not in TRAIN:
            continue
        name = Path(row["signal"]).name
        group = name.split("_")[1].split("-")[0] if "_" in name else name
        for e, cs, n, hits in examples(row, {}):
            if cs:
                examples_by_event.append((len(y), e, hits))
                for c,h in zip(cs,hits,strict=True):
                    X.append(c["values"][:columns])
                    y.append(h>n/2)
                    groups.append(group)
    x, y = np.asarray(X), np.asarray(y)
    model = LogisticRegression(C=0.3,max_iter=500)
    pred = np.zeros(len(y))
    for train, held in GroupKFold(4).split(x,y,groups):
        model.fit(x[train], y[train])
        pred[held] = model.predict_proba(x[held])[:,1]
    print(columns, "inputs",len(groups),"candidates",len(set(groups)),"groups")
    for threshold in (.5,.6,.7,.8):
        diffs = []
        for off, e, hits in examples_by_event:
            scores = pred[off:off+len(hits)]
            k = scores.argmax()
            if e.get("review") and scores[k]>=threshold and scores[k]-scores[0]>.2:
                diffs.append(hits[k]-hits[0])
        print(threshold,len(diffs),sum(d>0 for d in diffs),sum(d<0 for d in diffs),sum(diffs))
    model.fit(x,y)
    return dict(bias=round(float(model.intercept_[0]),7), weights=model.coef_[0].round(7).tolist())


if __name__=="__main__":
    folder=Path(sys.argv[1])
    rows=json.loads((folder/"features.json").read_text())
    for name, columns in (("local",24), ("fusion",27)):
        model=fit(rows, columns)
        (folder/(name+".json")).write_text(json.dumps(model))
