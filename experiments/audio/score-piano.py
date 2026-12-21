"""Duration-weighted absolute and paired metrics. Never fit on these results."""
import contextlib
import json
from pathlib import Path
import runpy
import sys
import numpy as np

def script(name):
    return runpy.run_path(str(Path(__file__).with_name(name+".py")))

metric = script("score-register")
read, compose = metric["read"], metric["compose"]
source = script("temporal-sources")["source"]


def main(folder, split, output):
    decisions = read(output/f"decisions-{split}.json")
    methods = list(decisions["piano"][0]["times"])
    refs = {r["key"]: r for r in read(folder/split/"references.json")}
    assert [r["id"] for r in decisions["piano"]]==list(refs)
    previous = read(Path("artifacts/temporal/eval") / f"report-{split}.json")
    synth = read(Path("artifacts/voicing") / f"{split}.json")
    result = {}

    def compare(bank, rows, truth, wind=False):
        with contextlib.redirect_stdout(None):
            r = metric["compare"](rows,truth,wind,methods)
        result[bank] = r
        for label in ["all","inversion","sus","triads","seventh"]:
            c = r["families"][label]
            if not c["frames"]:
                continue
            print(bank,label,c["frames"],*(round(c[m+"Bass"]*100/c["frames"],3) for m in ["base",*methods]))
        if bank in previous:
            for family, counts in r["families"].items():
                orig = previous[bank]["families"][family]
                for k in ["base","current","temporal","stable","temporalReview","stableReview"]:
                    for suffix in ("","Bass"):
                        assert counts[k+suffix]==orig[k+suffix],(bank,family,k)

    def piano(key):
        item=refs[key]
        a=np.arange(0,item["samples"],512)
        y=np.array(item["chords"])[a//item["length"]]
        return y,item["group"],None

    def rendered(i):
        item = synth[i]
        t = np.arange(0, item["length"]*len(item["chords"]),512)
        return np.array(item["chords"])[t//item["length"]],i,None

    def web(i):
        data = bundle[f"r{i}"].astype(int)
        return data[:,:3],compose(meta[i]),data[:,3:]

    print("bank family frames base",*methods)
    for field in ("kind","piano"):
        for k in sorted({r[field] for r in refs.values()}):
            compare(k,[r for r in decisions["piano"] if refs[r["id"]][field]==k],piano)
    compare("samples",decisions["piano"],piano)
    compare("rendered",decisions["rendered"],rendered)
    with np.load("artifacts/portable/features.npz") as bundle:
        meta=json.loads(bundle["meta"].item())
        dev = {i for i,r in enumerate(meta) if "development" in r["group"] or r["group"].startswith("train-")}
        test = set(range(len(meta))) - dev
        assert {compose(meta[i]) for i in dev}.isdisjoint(compose(meta[i]) for i in test)
        assert [r["id"] for r in decisions["web"]] == sorted(dev if split=="dev" else test)
        compare("web",decisions["web"],web)
        if split=="test":
            for k in ("clean","variants","piano","aam"):
                compare(k,[r for r in decisions["web"] if source(meta[r["id"]])==k],web)
            wind = {r["key"]: r for r in read("artifacts/real-chords/references.json")}
            compare("wind",decisions["wind"],lambda k:(metric["wind_reference"](wind[k]),wind[k]["work"],None),True)
            contrast = script("score-contrast")["evaluate"](
                decisions["contrast"],{r["key"]:r for r in read("artifacts/temporal/references.json")},
                {r["key"]:r for r in read("artifacts/real-chords/triads/references.json")},["base",*methods])
            with (output/"contrast.json").open("x") as f:
                json.dump(contrast,f,indent=2)
    with (output/f"report-{split}.json").open("x") as f:
        json.dump(result,f,indent=2)


if __name__=="__main__":
    main(Path(sys.argv[1]),sys.argv[2],Path(sys.argv[3] if len(sys.argv)>3 else sys.argv[1]))
