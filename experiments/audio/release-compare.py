"""Paired release audit. Count one choice for the whole editor occurrence."""
import json
from pathlib import Path
import runpy
import sys

import numpy as np
from calibrate_groups import composition

score = runpy.run_path(str(Path(__file__).with_name("score-voicing.py")))
source = runpy.run_path(str(Path(__file__).with_name("temporal-sources.py")))["source"]


def measure(row, reference):
    y = reference[:, :3]
    valid = y[:, 0] >= 0
    inversion = (y[:, 2] > 0) & ((y[:, 1] >> y[:, 2].clip(min=0)) & 1).astype(bool)
    families = dict(all=valid, inversion=inversion, sus=np.isin(y[:, 1], [133,161,1185,1189]),
                    triads=np.isin(y[:, 1], [137,145]), seventh=np.isin(y[:, 1], [1169,2193,1161]))
    columns = []
    for version, data in enumerate(row["data"]):
        base = np.full_like(y, -1)
        for a,b,chord,_,_ in data["events"]:
            base[a:b] = chord
        if version:
            np.testing.assert_array_equal(base, reference[:, 3:])
        hits = score["matches"](y, base)
        menu = hits.copy()
        more = hits.copy()
        for a,b,chord,choices,manual in data["choices"]:
            assert np.all(base[a:b] == chord)
            for label in choices:
                score["better_choice"](menu[a:b], score["matches"](y[a:b],label))
            more[a:b] = menu[a:b]
            for label in manual:
                score["better_choice"](more[a:b], score["matches"](y[a:b],label))
        columns.extend([hits, menu])
        if version:
            columns.append(more)
    return {k:[int(mask.sum()), *np.column_stack(columns)[mask].sum(0).tolist()]
            for k,mask in families.items()}


def main(folder):
    rows = json.loads((folder/"comparison.json").read_text())
    with np.load("artifacts/portable/features.npz") as bank:
        meta = json.loads(bank["meta"].item())
        dev = {i for i,m in enumerate(meta) if "development" in m["group"] or m["group"].startswith("train-")}
        assert [r["id"] for r in rows] == sorted(set(range(len(meta))) - dev)
        groups = [composition(meta[r["id"]]) for r in rows]
        assert set(groups).isdisjoint(composition(meta[i]) for i in dev)
        sources = [source(meta[r["id"]]) for r in rows]
        stats = [measure(r,bank[f'r{r["id"]}'].astype(int)) for r in rows]
    print("frames, previous (notes, bass, menu notes, menu bass), current (same), expanded (notes, bass)")
    result = {}
    for name in ["total", *sorted(set(sources))]:
        idx = [i for i,s in enumerate(sources) if name=="total" or name==s]
        works = sorted({groups[i] for i in idx})
        draws = np.random.default_rng(42).integers(len(works),size=(10000,len(works)))
        result[name] = {}
        for family in stats[0]:
            tracks = np.array([stats[i][family] for i in idx])
            totals = tracks.sum(0)
            if not totals[0]:
                continue
            percent = (100*totals[1:]/totals[0]).round(4).tolist()
            entry = dict(frames=int(totals[0]), percent=percent)
            if family=="all":
                combined = np.array([tracks[[groups[i]==g for i in idx]].sum(0) for g in works])
                sample = combined[draws].sum(1)
                for key,a,b in [("notes",5,1),("exact",6,2),("manual",10,8)]:
                    diff = tracks[:,a]-tracks[:,b]
                    change = (sample[:,a]-sample[:,b])*100/sample[:,0]
                    entry[key] = dict(wins=int((diff>0).sum()),losses=int((diff<0).sum()),
                                      interval=np.percentile(change,[2.5,97.5]).tolist())
            result[name][family] = entry
            if name=="total" or family=="all":
                print(name,family,entry)
    with (folder/"scores.json").open("x") as f:
        json.dump(result,f,indent=2)


if __name__=="__main__":
    main(Path(sys.argv[1]))
