"""Account for every covered or missed frame, without tuning on test references."""
from collections import Counter
import json
from pathlib import Path
import runpy
import sys

import numpy as np

contrast = runpy.run_path(str(Path(__file__).with_name("score-contrast.py")))
read = contrast["read"]


def explain(rows, truth, report):
    methods = ["base", "temporal", "matched", "harmonic", "guard"]
    counters = {method: Counter() for method in methods}
    for row in rows:
        y = truth(row["id"])
        inv = (y[:, 2] > 0) & ((y[:, 1] >> y[:, 2].clip(min=0)) & 1).astype(bool)
        triad = (y[:, 2] == 0) & np.isin(y[:, 1], [137, 145])
        sus = np.isin(y[:, 1], [133, 161, 1185, 1189])
        base, *rest = contrast["predictions"](row, len(y), methods)
        was_correct = (base == y).all(1)
        for method, pred in zip(methods, [base, *rest]):
            correct = (pred == y).all(1)
            changed = (pred != base).any(1)
            lost = triad & was_correct & changed
            same_quality = (pred[:, :2] == y[:, :2]).all(1)
            for family, target in [("inversion", inv), ("sus", sus)]:
                # The candidate cannot change root or invent a missing span.
                parts = {
                    "absent": pred[:, 0] < 0,
                    "root": (pred[:, 0] >= 0) & (pred[:, 0] != y[:, 0]),
                    "quality": (pred[:, 0] == y[:, 0]) & ~same_quality,
                    "bass": same_quality & ~correct,
                    "correct": correct,
                }
                for name, mask in parts.items():
                    counters[method][family+"_"+name] += int((mask & target).sum())
            # A different root can spell the very same suspended notes.
            same_notes, same_bass = (contrast["absolute"](pred) == contrast["absolute"](y)).T
            respelled = sus & same_notes & (pred[:, 0] != y[:, 0])
            counters[method].update(
                alternateSusRoot=int(respelled.sum()),
                alternateSusRootWithBass=int((respelled & same_bass).sum()),
                rootTriadFrames=int(triad.sum()),
                rootTriadLostBass=int((lost & same_quality).sum()),
                rootTriadLostQuality=int((lost & ~same_quality).sum()),
                rootTriadRecovered=int((triad & correct & ~was_correct).sum()),
            )
    for method, counts in counters.items():
        for family in ("sus", "inversion"):
            reference = report["families"][family]
            assert reference["frames"] == sum(n for k,n in counts.items() if k.startswith(family+"_"))
            assert reference[method+"Bass"] == counts[family+"_correct"]
            assert reference[method] == counts[family+"_correct"] + counts[family+"_bass"]
    return counters


def main(folder):
    out = folder / "eval"
    decisions = read(out/"decisions-test.json")
    reports = read(out/"report-test.json")
    refs = {r["key"]: r for r in read(folder/"test/references.json")}

    def piano(key):
        row = refs[key]
        return np.array(row["chords"])[np.arange(0, row["samples"], 512)//row["length"]]

    result = {}
    for bank in ("samples","solo","mix"):
        selected = [r for r in decisions["piano"] if bank=="samples" or refs[r["id"]]["kind"] == bank]
        result[bank] = explain(selected, piano, reports[bank])
    with np.load("artifacts/portable/features.npz") as bundle:
        for bank in ("web","clean","variants","piano","aam"):
            ids = {r["id"] for r in reports[bank]["details"]}
            selected = [r for r in decisions["web"] if r["id"] in ids]
            result[bank] = explain(selected, lambda i: bundle[f"r{i}"][:, :3].astype(int), reports[bank])
    with (out/"diagnostics.json").open("x") as f:
        json.dump(result,f,indent=2)


if __name__=="__main__":
    main(Path(sys.argv[1]))
