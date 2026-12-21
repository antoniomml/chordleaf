"""Paired uncertainty by work for small chord subsets. Keep variants together."""
from collections import defaultdict
import json
from pathlib import Path
import runpy
import sys

import numpy as np

score = runpy.run_path(str(Path(__file__).with_name("score-register.py")))
read, compose = score["read"], score["compose"]
methods = ("v1", "v2", "clear", "open")


def audit(rows, truth, wind, selected=None, baseline=None):
    candidates = methods if selected is None else selected
    data = defaultdict(lambda: defaultdict(lambda: np.zeros(2+len(candidates), dtype=int)))
    for row in rows:
        y, group = truth(row["id"])
        triads = np.isin(y[:, 1], [137, 145])
        inv = (y[:, 2] > 0) & ((y[:, 1] >> y[:, 2].clip(min=0)) & 1).astype(bool)
        masks = dict(triads=triads, inversion=inv & triads if wind else inv,
                     sus=np.isin(y[:, 1], [133, 161, 1185, 1189]))
        if not wind:
            masks["seventh"] = np.isin(y[:, 1], [1169, 2193, 1161])
        if selected is not None:
            masks["all"] = y[:, 0] >= 0
            masks["rootTriads"] = triads & (y[:, 2] == 0)
            masks["invertedTriads"] = triads & inv
            masks["sus2"] = y[:, 1] == 133
            masks["sus4"] = y[:, 1] == 161
        for family, mask in masks.items():
            data[family][group][0] += mask.sum()
        for e in row["records"]:
            s = slice(e["a"], e["b"])
            predicted = [e["changes"].get(k, {}).get("chord", e["base"])
                         for k in (baseline, *candidates)]
            actual = y[s]
            if wind:
                actual, predicted = score["absolute"](actual), score["absolute"](predicted)
            correct = np.all(actual[:, None, :] == predicted, axis=2)
            for family, mask in masks.items():
                data[family][group][1:] += correct[mask[s]].sum(0)
    result = {}
    for family, groups in data.items():
        values = np.array([v for v in groups.values() if v[0]])
        if not len(values):
            continue
        counts = values.sum(0)
        draws = np.random.default_rng(42).integers(len(values), size=(10000, len(values)))
        sampled = values[draws].sum(1)
        result[family] = dict(groups=len(values), frames=int(counts[0]), base=int(counts[1]))
        for i, method in enumerate(candidates, 2):
            diff = (sampled[:, i]-sampled[:, 1])*100/sampled[:, 0]
            result[family][method] = dict(hits=int(counts[i]),
                gain=int((values[:, i]>values[:, 1]).sum()), loss=int((values[:, i]<values[:, 1]).sum()),
                interval=np.percentile(diff, [2.5, 97.5]).tolist())
    return result


def main(folder, source):
    decisions = read(folder/"decisions-test.json")
    refs = {r["key"]: r for r in read(source/"references.json")}
    result = {"wind": audit(decisions["wind"], lambda k: (score["wind_reference"](refs[k]), refs[k]["work"]), True)}
    with np.load("artifacts/portable/features.npz") as bundle:
        meta = json.loads(bundle["meta"].item())
        result["web"] = audit(decisions["web"], lambda i: (bundle[f"r{i}"][:, :3].astype(int), compose(meta[i])), False)
    report = read(folder/"report-test.json")
    for bank, families in result.items():
        for name, stats in families.items():
            expected = report[bank]["families"][name]
            assert stats["frames"] == expected["frames"] and stats["base"] == expected["baseBass"]
            for method in methods:
                assert stats[method]["hits"] == expected[method+"Bass"]
            print(bank, name, stats["groups"], stats["v2"])
    with (folder/"intervals.json").open("x") as f:
        json.dump(result, f, indent=2)


if __name__ == "__main__":
    if sys.argv[2:]==["--temporal"]:
        methods = ("v1","v2","clear","aggregate","temporal","stable","strict","isolated")
        main(Path(sys.argv[1]), Path("artifacts/real-chords"))
    else:
        main(Path(sys.argv[1]), Path(sys.argv[1]))
