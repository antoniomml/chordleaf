"""Measure fixed JS decisions on annotated time, keeping provisional labels separate."""
from collections import Counter, defaultdict
from pathlib import Path
import json
import runpy
import sys

tools = runpy.run_path(str(Path(__file__).with_name("train-fusion.py")))
folder = Path(sys.argv[1])
rows = json.loads((folder/"features.json").read_text())
choices = json.loads((folder/"decisions.json").read_text())
review = sys.argv[2] if len(sys.argv)>2 else None
passages = tools["read_passages"](review)
assert passages.keys() <= {row.get("sha") for row in rows}
scores = defaultdict(Counter)
by_track = []
for row, outputs in zip(rows, choices, strict=True):
    key = row["group"]
    if key in tools["TRAIN"] or (key=="open" and row["sha"] not in passages):
        continue
    trial = Counter(tracks=1, ms=row["ms"])
    pairs = {e["start"]:i for i,e in enumerate(row["events"])}
    for e, cs, n, hits in tools["examples"](row,passages):
        idx = pairs[e["start"]]
        local, fused = outputs[idx]
        trial.update(frames=n, base=hits[0], local=hits[local], fused=hits[fused])
        if fused:
            assert cs and e["review"]
            trial.update(edits=1, better=int(hits[fused]>hits[0]), worse=int(hits[fused]<hits[0]))
    trial.update(wins=int(trial["fused"]>trial["base"]),losses=int(trial["fused"]<trial["base"]))
    by_track.append(dict(group=key, track=Path(row["signal"]).name, **trial))
    scores[key].update(trial)
    if key!="open":
        scores["all"].update(trial)
    if key in ("test-voice","test-validation"):
        scores["backing+voice"].update(trial)
    if key in ("test-aam","test-control"):
        scores["backing"].update(trial)
    if key in ("test","extra","mixed-test","mixed-extra"):
        scores["guitar+voice" if key.startswith("mixed") else "guitar"].update(trial)

print("group tracks base local fused edits better worse wins losses ms")
for key,c in scores.items():
    print(key,c["tracks"],*(round(c[k]*100/c["frames"],3) for k in ("base","local","fused")),
          *(c[k] for k in ("edits","better","worse","wins","losses")),round(c["ms"]/c["tracks"],1))
(folder/("reviewed-report.json" if review else "report.json")).write_text(json.dumps(dict(scores=scores, tracks=by_track),indent=2))
