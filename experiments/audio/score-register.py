"""Duration-weighted replay. Derived wind pitch sets have no annotated root."""
from collections import Counter, defaultdict
import json
from pathlib import Path
import runpy
import sys

import numpy as np

old = runpy.run_path(str(Path(__file__).with_name("score-voicing.py")))
read, compose = old["read"], old["compose"]
choices = ["v1", "filter", "v2", "clear", "open"]


def absolute(c):
    root, mask, bass = np.asarray(c, dtype=int).T
    return np.stack((np.where(root >= 0, (mask << root | mask >> (12-root)) & 4095, -1),
                     (root+bass) % 12), axis=-1)


def wind_reference(row):
    y = np.full(((row["samples"]+511)//512, 3), -1)
    for a, b, labels, notes in row["spans"]:
        assert (y[a:b] == -1).all()
        for label in labels:
            assert tuple(absolute(label)) == (sum(1 << p for p in set(n % 12 for n in notes)),
                                              min(notes) % 12)
        y[a:b] = labels[0]
    return y


def compare(rows, truth, wind=False, methods=None):
    if methods is None:
        methods = choices
    totals = defaultdict(Counter)
    offers = defaultdict(Counter)
    tracks = []
    for row in rows:
        key = row["id"]
        y, group, expected = truth(key)
        valid = y[:, 0] >= 0
        base = np.full_like(y, -1)
        for e in row["records"]:
            base[e["a"]:e["b"]] = e["base"]
        if expected is not None:
            np.testing.assert_array_equal(base, expected)
        if wind:
            target = absolute(y)

        def hits(c, s=slice(None)):
            if not wind:
                return old["matches"](y[s], c)
            same, bass = (target[s] == absolute(c)).T
            return np.column_stack((same & valid[s], same & bass & valid[s]))

        scores = {"base": hits(base)}
        current = scores["base"].copy()
        for a, b, chord, alternatives in row["choices"]:
            s = slice(a, b)
            assert np.all(base[s] == chord)
            for alt in alternatives:
                old["better_choice"](current[s], hits(alt, s))
        scores["current"] = current
        for method in methods:
            forced = scores["base"].copy()
            review = current.copy()
            for e in row["records"]:
                p = e["changes"].get(method)
                if not p:
                    continue
                s = slice(e["a"], e["b"])
                forced[s] = hits(p["chord"], s)
                if not p["extra"]:
                    continue
                old["better_choice"](review[s], forced[s])
                for kind in (p["kind"], "all"):
                    count = offers[method+"-"+kind]
                    count["count"] += 1
                    for j, suffix in enumerate(["Notes", "Bass"]):
                        change = forced[s, j].sum() - scores["base"][s, j].sum()
                        count[("win" if change > 0 else "loss" if change < 0 else "tie")+suffix] += 1
                        count["unique"+suffix] += int(review[s, j].sum() > current[s, j].sum())
            scores[method] = forced
            scores[method+"Review"] = review

        triads = np.isin(y[:, 1], [137, 145])
        seventh = np.isin(y[:, 1], [1169, 2193] if wind else [1169, 2193, 1161])
        sus = np.isin(y[:, 1], [133, 161, 1185, 1189])
        inv = (y[:, 2] > 0) & ((y[:, 1] >> y[:, 2].clip(min=0)) & 1).astype(bool)
        if wind:
            inv &= triads | seventh
        masks = dict(all=valid, triads=triads, seventh=seventh, sus=sus, inversion=inv)
        if wind:
            masks["minor7or6"] = np.isin(y[:, 1], [1161, 657])
        stats = dict(id=key, group=group, n=int(valid.sum()))
        for label, h in scores.items():
            for j, suffix in enumerate(["", "Bass"]):
                name = label + suffix
                for m, mask in masks.items():
                    totals[m][name] += int((h[:, j] & mask).sum())
                stats[name] = int(h[:, j].sum())
                stats[name+"Lost"] = int((scores["base"][:, j] & ~h[:, j]).sum())
        for m, mask in masks.items():
            totals[m]["frames"] += int(mask.sum())
        tracks.append(stats)

    groups = sorted(set(r["group"] for r in tracks))
    draws = np.random.default_rng(42).integers(len(groups), size=(10000, len(groups)))
    comparisons = {}
    for method in scores:
        if method in ("base", "current"):
            continue
        reference = "current" if method.endswith("Review") else "base"
        for suffix in ("", "Bass"):
            name = method+suffix
            diff = [r[name]-r[reference+suffix] for r in tracks]
            grouped = np.array([[sum(r["n"] for r in tracks if r["group"] == g),
                                 sum(d for d, r in zip(diff, tracks) if r["group"] == g)]
                                for g in groups])
            n, delta = grouped[draws].sum(1).T
            comparisons[name] = dict(net=sum(diff), wins=sum(d>0 for d in diff),
                                      losses=sum(d<0 for d in diff),
                                      lost=sum(r[name+"Lost"] for r in tracks),
                                      interval=np.percentile(delta/n*100, [2.5,97.5]).tolist())
    times = {key:float(np.mean([r["times"][key] for r in rows])) for key in methods}
    print(len(groups), len(rows), {k:round(v,3) for k,v in times.items()})
    for key, counts in totals.items():
        n = counts["frames"]
        if n:
            print(key, n, *(f'{k} {100*counts[k]/n:.3f}/{100*counts[k+"Bass"]/n:.3f}'
                            for k in scores))
    return dict(times=times, families=totals, deltas=comparisons, options=offers, details=tracks)


def main(folder, split, source):
    rows = read(folder / f"decisions-{split}.json")
    synth = read(Path("artifacts/voicing") / f"{split}.json")

    def rendered(i):
        item = synth[i]
        t = np.arange(0, item["length"]*len(item["chords"]), 512)
        return np.array(item["chords"])[t//item["length"]], i, None

    def web(i):
        data = bundle[f"r{i}"].astype(int)
        return data[:, :3], compose(meta[i]), data[:, 3:]

    with np.load("artifacts/portable/features.npz") as bundle:
        meta = json.loads(bundle["meta"].item())
        dev = {i for i, r in enumerate(meta) if "development" in r["group"] or r["group"].startswith("train-")}
        test = set(range(len(meta))) - dev
        assert {compose(meta[i]) for i in dev}.isdisjoint(compose(meta[i]) for i in test)
        assert [r["id"] for r in rows["web"]] == sorted(dev if split == "dev" else test)
        assert [r["id"] for r in rows["rendered"]] == list(range(len(synth)))
        results = dict(web=compare(rows["web"], web), rendered=compare(rows["rendered"], rendered))
    previous = read(Path("artifacts/voicing") / f"report-{split}.json")
    for bank, result in results.items():
        for family, counts in result["families"].items():
            before = previous[bank]["families"][family]
            for new, old_key in [("base","base"), ("current","current"),
                                 ("v1","context"), ("v1Review","extra")]:
                for suffix in ("","Bass"):
                    assert counts[new+suffix] == before[old_key+suffix]
    if split == "test":
        refs = {r["key"]: r for r in read(source/"references.json")}
        assert len(refs) == 30 and [r["id"] for r in rows["wind"]] == list(refs)
        results["wind"] = compare(rows["wind"], lambda k: (wind_reference(refs[k]), refs[k]["work"], None), True)
    with (folder / f"report-{split}.json").open("x") as f:
        json.dump(results, f, indent=2)


if __name__ == "__main__":
    if sys.argv[3:]==["--temporal"]:
        choices = ["v1","v2","clear","aggregate","temporal","stable","strict","isolated"]
        main(Path(sys.argv[1]),sys.argv[2],Path("artifacts/real-chords"))
        sys.exit(0)
    if len(sys.argv) > 3:
        choices.extend(["motion1", "motion2"])
    main(Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3] if len(sys.argv) > 3 else sys.argv[1]))
