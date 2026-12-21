"""Paired duration scores, complete-span review coverage and regression audit."""
from collections import Counter, defaultdict
import json
from pathlib import Path
import runpy
import sys

import numpy as np

from calibrate_groups import composition as compose


def read(path):
    return json.loads(Path(path).read_text())


def matches(y, p):
    root, mask, bass = (y == p).T
    good = (y[:, 0] >= 0) & root & mask
    return np.column_stack((good, good & bass))


def better_choice(current, candidate):
    better = candidate.sum(axis=0) > current.sum(axis=0)
    current[:, better] = candidate[:, better]


def compare(rows, reference):
    from complex_bank import MASKS
    families = defaultdict(Counter)
    options = defaultdict(Counter)
    details = []
    for row in rows:
        key = row["id"]
        y, expected, group, source = reference(key)
        valid = y[:, 0] >= 0
        base = np.full_like(y, -1)
        for e in row["results"]:
            base[e["a"]:e["b"]] = e["base"]
        preds = {"base": base}
        if expected is not None:
            assert np.array_equal(expected, base), key
        ends = {e["a"]: e["b"] for e in row["results"]}
        for k in ("adapter", "strict", "veto"):
            adapter = base.copy()
            for a, r, m, d in row[k]:
                assert base[a, 0] == r
                adapter[a:ends[a]] = r, m, d
            preds[k] = adapter
        for variant in ["acoustic", "context", "guarded"]:
            pred = base.copy()
            for e in row["results"]:
                change = e["changes"].get(variant)
                if change:
                    pred[e["a"]:e["b"]] = change["chord"]
            preds[variant] = pred
        hits = {k: matches(y, p) for k, p in preds.items()}
        # Select exactly one label for the whole editor entry. Separate
        # oracles maximize duration with and without the bass constraint.
        current = hits["base"].copy()
        for a, b, label, choices in row["choices"]:
            assert (base[a:b] == label).all()
            for c in choices:
                better_choice(current[a:b], matches(y[a:b], c))
        extra = current.copy()
        reviewed = current.copy()
        order = 0
        for e in row["results"]:
            p = e["changes"].get("context")
            if not p:
                continue
            if not p["whole"] or p["duplicate"]:
                options["skipped"]["duplicate" if p["duplicate"] else "partial"] += 1
                continue
            order += 1
            s = slice(e["a"], e["b"])
            better_choice(extra[s], hits["context"][s])
            subsets = [p["kind"], "all"]
            if order <= 5:
                subsets.append("firstFive")
            if e["review"]:
                subsets.append("review")
                reviewed[s] = extra[s]
            for label in subsets:
                c = options[label]
                c["count"] += 1
                for j, suffix in enumerate(["Notes", "Bass"]):
                    d = int(hits["context"][s, j].sum() - hits["base"][s, j].sum())
                    c[("win" if d > 0 else "loss" if d < 0 else "tie") + suffix] += 1
                    gain = int(extra[s, j].sum() - current[s, j].sum())
                    c["unique" + suffix] += int(gain > 0)
                    c["frames" + suffix] += gain
        hits.update(current=current, extra=extra, reviewed=reviewed)
        inversion = (y[:, 2] > 0) & ((y[:, 1] >> y[:, 2].clip(min=0)) & 1).astype(bool)
        masks = {"all": valid, "triads": np.isin(y[:, 1], MASKS[:2]),
                 "seventh": np.isin(y[:, 1], MASKS[2:5]), "sus": np.isin(y[:, 1], MASKS[5:9]),
                 "inversion": inversion, "foreign": (y[:, 2] > 0) & ~inversion, source: valid}
        for name, mask in masks.items():
            c = families[name]
            c["frames"] += int(mask.sum())
            for k, h in hits.items():
                for j, suffix in enumerate(["", "Bass"]):
                    c[k + suffix] += int((h[:, j] & mask).sum())
        detail = dict(id=key, group=group, n=int(valid.sum()))
        for k, h in hits.items():
            for j, suffix in enumerate(["", "Bass"]):
                detail[k + suffix] = int(h[:, j].sum())
                detail[k + suffix + "Lost"] = int((hits["base"][:, j] & ~h[:, j]).sum())
        details.append(detail)
    deltas = {}
    groups = sorted({r["group"] for r in details})
    draws = np.random.default_rng(42).integers(len(groups), size=(10000, len(groups)))
    for k in preds:
        if k == "base":
            continue
        for suffix in ("", "Bass"):
            name = k + suffix
            d = np.array([r[name] - r["base"+suffix] for r in details])
            grouped = np.array([[sum(row["n"] for row in details if row["group"] == g),
                                 sum(value for value, row in zip(d, details) if row["group"] == g)]
                                for g in groups])
            n, diff = grouped[draws].sum(1).T
            deltas[name] = dict(wins=int((d > 0).sum()), losses=int((d < 0).sum()),
                                lost=sum(r[name+"Lost"] for r in details),
                                delta=int(d.sum()), interval=np.percentile(diff/n*100, [2.5, 97.5]).tolist())
    print(len(rows), len(groups), "ms", np.mean([r["times"] for r in rows], axis=0).round(3))
    for label, c in families.items():
        print(label, c["frames"], *(k+" %.3f/%.3f" % (100*c[k]/max(c["frames"], 1),
              100*c[k+"Bass"]/max(c["frames"], 1)) for k in hits))
    print(dict(options))
    print(deltas)
    return dict(families=families, deltas=deltas, options=options, details=details)


def main(folder, split):
    replay = read(folder / f"decisions-{split}.json")
    rendered = read(folder / f"{split}.json")

    assert len(rendered) == (62 if split == "dev" else 72)
    assert [r["id"] for r in replay["rendered"]] == [f"s{i}" for i in range(len(rendered))]

    def synth(key):
        row = rendered[int(key[1:])]
        total = len(row["chords"]) * row["length"]
        y = np.array(row["chords"])[np.arange(0, total, 512) // row["length"]]
        return y, None, key, "synthetic"

    def web(i):
        row = meta[i]
        source = "piano" if row["group"] == "external" else "aam" if row["signal"].isdigit() else "guitar"
        data = bundle[f"r{i}"].astype(int)
        return data[:, :3], data[:, 3:], compose(row), source

    with np.load("artifacts/portable/features.npz", allow_pickle=False) as bundle:
        meta = json.loads(bundle["meta"].item())
        dev = {i for i, r in enumerate(meta) if "development" in r["group"] or r["group"].startswith("train-")}
        test = set(range(len(meta))) - dev
        assert {compose(meta[i]) for i in dev}.isdisjoint(compose(meta[i]) for i in test)
        assert [r["id"] for r in replay["web"]] == sorted(dev if split == "dev" else test)
        results = dict(web=compare(replay["web"], web),
                       rendered=compare(replay["rendered"], synth))
    if split == "test":
        c = results["web"]["families"]["all"]
        assert [c[k] for k in ["frames","base","baseBass","adapter","adapterBass"]] == [
            1564663, 1031974, 900496, 1062071, 930868]
        old = [r for r in results["web"]["details"] if r["adapter"] < r["base"]]
        assert len(old) == 33 and sum(r["adapter"] - r["base"] for r in old) == -2927
        for k in ("strict", "veto", "context", "guarded"):
            print(k, "old 33", Counter(int(np.sign(r[k]-r["base"])) for r in old),
                  sum(r[k]-r["base"] for r in old))
    with (folder / f"report-{split}.json").open("x") as f:
        json.dump(results, f, indent=2)


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2])
