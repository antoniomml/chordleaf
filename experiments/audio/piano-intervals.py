"""Paired changes with a common reference per composition, including all variants."""
import json
from pathlib import Path
import runpy
import sys

import numpy as np

def script(stem):
    return runpy.run_path(str(Path(__file__).with_name(stem + ".py")))

audit = script("register-intervals")["audit"]
read = script("score-register")["read"]


def main(folder):
    out = folder / "eval"
    decisions = read(out / "decisions-test.json")
    report = read(out / "report-test.json")
    refs = {r["key"]: r for r in read(folder / "test/references.json")}
    dev = read(folder / "dev/references.json")
    for field in ("group", "piano", "voice"):
        assert {r[field] for r in dev if r[field]}.isdisjoint(r[field] for r in refs.values())
    assert len({tuple(map(tuple, r["chords"])) for r in [*dev, *refs.values()]}) == 22
    methods = tuple(decisions["piano"][0]["times"])
    results = {}

    def piano(key):
        row = refs[key]
        return np.array(row["chords"])[np.arange(0, row["samples"], 512)//row["length"]], row["group"]

    def compare(bank, rows, truth):
        stats = {}
        for baseline in (None, "temporal"):
            stats[baseline or "base"] = data = audit(rows, truth, False, methods, baseline)
            for family, counts in report[bank]["families"].items():
                if not counts["frames"]:
                    continue
                assert counts["frames"] == data[family]["frames"]
                assert counts[(baseline or "base")+"Bass"] == data[family]["base"]
                for key in methods:
                    assert counts[key+"Bass"] == data[family][key]["hits"]
        results[bank] = stats

    for bank in ("samples", "solo", "mix"):
        compare(bank, [r for r in decisions["piano"]
                       if bank=="samples" or refs[r["id"]]["kind"] == bank], piano)
    with np.load("artifacts/portable/features.npz") as bundle:
        for bank in ("web", "clean", "piano", "aam", "variants"):
            groups = {r["id"]: r["group"] for r in report[bank]["details"]}
            compare(bank, [r for r in decisions["web"] if r["id"] in groups],
                    lambda i: (bundle[f"r{i}"][:, :3].astype(int), groups[i]))

    old = read("artifacts/voicing/report-test.json")["web"]["details"]
    failures = {r["id"] for r in old if r["adapter"] < r["base"]}
    assert len(failures) == 33
    results["regressions"] = {}
    for key in methods:
        for suffix in ("", "Bass"):
            for subset in (True, False):
                diffs = np.array([r[key+suffix]-r["base"+suffix] for r in report["web"]["details"]
                                  if (r["id"] in failures) == subset])
                results["regressions"][key+suffix+("33" if subset else "other")] = [
                    int((diffs > 0).sum()), int((diffs == 0).sum()), int((diffs < 0).sum())]
    with (out / "paired.json").open("x") as f:
        json.dump(results, f, indent=2)


if __name__=="__main__":
    main(Path(sys.argv[1]))
