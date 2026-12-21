"""Diagnostic strata only. Never pass a source label to the recognizer."""
import json
from pathlib import Path
import sys
import numpy as np


def source(meta):
    if meta["group"] == "external":
        return "piano"
    if str(meta["signal"]).isdigit():
        return "aam"
    return "clean" if meta["group"] in ("test", "extra") else "variants"


def main(folder):
    with np.load("artifacts/portable/features.npz") as f:
        meta = json.loads(f["meta"].item())
    report = json.loads((folder/"report-test.json").read_text())["web"]
    rows = report["details"]
    result = {}
    for bank in ["clean", "variants", "guitar", "aam", "piano", "total"]:
        selection = [r for r in rows if bank=="total" or source(meta[r["id"]])==bank or
                     (bank=="guitar" and source(meta[r["id"]]) in ("clean","variants"))]
        groups = sorted({r["group"] for r in selection})
        grouped = [[r for r in selection if r["group"]==g] for g in groups]
        draws = np.random.default_rng(42).integers(len(groups),size=(10000,len(groups)))
        metrics = {}
        for m in ["base", *report["times"]]:
            counts = np.array([[sum(r["n"] for r in g),
                                sum(r[m+"Bass"] for r in g),
                                sum(r[m+"Bass"]-r["baseBass"] for r in g)] for g in grouped])
            n, correct, delta = map(int,counts.sum(0))
            size, _, diff = counts[draws].sum(1).T
            metrics[m] = dict(percent=100*correct/n, net=delta, wins=int((counts[:,2]>0).sum()),
                              losses=int((counts[:,2]<0).sum()),
                              interval=np.percentile(diff/size*100,[2.5,97.5]).tolist())
        result[bank] = dict(groups=len(groups), conditions=len(selection), metrics=metrics)
        print(bank, len(groups), len(selection), *(round(metrics[k]["percent"],3)
            for k in ("base","v2","aggregate","temporal","stable","strict")),metrics["temporal"]["interval"])
    with (folder/"sources.json").open("x") as f:
        json.dump(result, f, indent=2)


if __name__=="__main__":
    main(Path(sys.argv[1]))
