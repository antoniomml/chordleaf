"""Score matched bass interventions and held-out wind voicings."""
from collections import Counter, defaultdict
from pathlib import Path
import json
import runpy
import sys
import numpy as np

register = runpy.run_path(str(Path(__file__).with_name("score-register.py")))
read, absolute = register["read"], register["absolute"]


def predictions(row, n, methods):
    out = np.full((len(methods), n, 3), -1)
    end = 0
    for e in row["records"]:
        assert e["a"]>=end
        end = e["b"]
        for i, method in enumerate(methods):
            out[i, e["a"]:end] = e["changes"].get(method, {}).get("chord", e["base"])
    return out


def evaluate(rows, refs, original, methods):
    scores = defaultdict(lambda: defaultdict(Counter))
    counts = Counter()
    paired = defaultdict(dict)
    group = {}
    seen = set()
    for row in rows:
        key = row["id"]
        assert key not in seen
        seen.add(key)
        if key in original:
            r = original[key]
            for i, method in enumerate(methods):
                options = Counter()
                for e in row["records"]:
                    c = e["changes"].get(method, {}).get("chord", e["base"])
                    options[tuple(c[:2])] += e["b"]-e["a"]
                best = options.most_common(1)
                scores["clips"][method]["hit"] += int(bool(best) and list(best[0][0])==r["reference"])
            counts["clips"] += 1
            continue
        r = refs[key]
        kind, length = r["kind"], r["length"]
        assert r["samples"] == length*len(r["labels"])
        pred = predictions(row, (r["samples"]+511)//512, methods)
        for j, label in enumerate(r["labels"]):
            s = slice((j*length+511)//512, ((j+1)*length+511)//512)
            root, mask = label["root"], label["mask"]
            bass = label["interval"] if kind=="held" else 0
            truth = np.array([root, mask, bass])
            subset = kind
            if kind=="wind":
                subset = "sevenths" if mask in (1161,1169,2193) else "sus" if mask in (133,161) else "triads"
                assert tuple(absolute(truth)) == (sum(1 << pc for pc in set(n%12 for n in label["pitches"])),
                                                  min(label["pitches"])%12)
            else:
                source = label["source"]
                assert original[source]["reference"] == [root,mask]
                assert group.setdefault(source,r["group"]) == r["group"]
                assert kind not in paired[source]
                paired[source][kind]=[]
            counts[subset] += 1
            for i, method in enumerate(methods):
                c = scores[subset][method]
                block = pred[i,s,:]
                good = np.all(block[:,:2]==truth[:2],axis=1)
                exact = good & (block[:,2]==bass)
                pitch = np.all(absolute(block)==absolute(truth),axis=1)
                c.update(frames=len(block), notes=int(good.sum()), exact=int(exact.sum()),
                         pitch=int(pitch.sum()), majority=int(2*exact.sum()>len(block)))
                if kind=="wind":
                    continue
                target = label["interval"]
                same_inversion = good & (block[:,2]==target)
                called = bool(2*same_inversion.sum()>len(block))
                paired[source][kind].append((called, bool(2*exact.sum()>len(block))))
                # A wrong root or an unrelated slash must not count as a hit.
                c.update(target=int(called), anySlash=int(2*(block[:,2]>0).sum()>len(block)))
                if kind=="brief":
                    # Also measure against the literal note per beat, without
                    # treating it as a new harmonic label for the whole chord.
                    beat = ((np.arange(s.start,s.stop)*512-j*length)*4)//length
                    local = np.where(beat==label["beat"],target,0)
                    c["literal"] += int((good & (block[:,2]==local)).sum())
    assert seen == set(refs) | set(original)
    assert len(paired)==144 and all(len(x)==4 for x in paired.values())
    result = {}
    groups = sorted(set(group.values()))
    assert len(groups) == 12
    draws = np.random.default_rng(42).integers(len(groups),size=(10000,len(groups)))
    for i, method in enumerate(methods):
        both = np.array([int(p["held"][i][0] and not p["brief"][i][0]) for p in paired.values()])
        # A stricter pair also requires a correct root-position chord
        # on the fleeting-note control.
        exact_pairs = sum(p["held"][i][1] and p["brief"][i][1] for p in paired.values())
        differences = []
        for g in groups:
            cases = [p for source,p in paired.items() if group[source]==g]
            assert len(cases)==12
            differences.append(sum(int(p["held"][i][1] and p["brief"][i][1]) -
                                   int(p["held"][0][1] and p["brief"][0][1]) for p in cases))
        deltas = np.array(differences)[draws].sum(1)*100/len(paired)
        result[method] = dict(discriminate=int(both.sum()), correctPair=exact_pairs,
                              gain=sum(x>0 for x in differences), loss=sum(x<0 for x in differences),
                              interval=np.percentile(deltas,[2.5,97.5]).tolist())
    return dict(counts=counts, scores=scores, pairs=result)


def main(folder):
    d = read(folder/"eval/decisions-test.json")
    methods = ["base", *d["web"][0]["times"]]
    result = evaluate(d["contrast"], {r["key"]: r for r in read(folder/"references.json")},
                      {r["key"]: r for r in read("artifacts/real-chords/triads/references.json")}, methods)
    for k,n in result["counts"].items():
        print(k,n)
        for m,v in result["scores"][k].items():
            if k=="clips":
                print(m,v["hit"])
                continue
            print(m, "maj", v["majority"], "notes/strict/set+bass",
                  *[round(100*v[a]/v["frames"],2) for a in ("notes","exact","pitch")],
                  "target", v.get("target"), "slash", v.get("anySlash"))
    print(result["pairs"])
    with (folder/"eval/contrast-pairs.json").open("x") as f:
        json.dump(result, f, indent=2)


if __name__=="__main__":
    main(Path(sys.argv[1]))
