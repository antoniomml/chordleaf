"""Score paired local predictions at the editor hop. See audio-window-study.es.md."""
import json
import runpy
import sys
from collections import Counter
from pathlib import Path

import numpy as np

tools = runpy.run_path(str(Path(__file__).with_name("compare-hybrid.py")))
step = tools["bench"]["DT"]
code = tools["code"]


def timeline(events, length, reference=False):
    arr = np.zeros(length, dtype=int)
    for event in events:
        if reference:
            start = event["time"]
            end = start + event["duration"]
            value = code(event["value"])
        else:
            start, end = event["start"], event["end"]
            value = code(event["rawLabel"])
            if event["label"].endswith("5") and event["label"][:-1] in tools["bench"]["BASE"]["PITCHES"]:
                value = value // 4096 * 4096 + tools["bench"]["FIFTH"]
        arr[int(np.ceil(start / step)):int(np.ceil(end / step))] = value
    return arr


def measure(ref, pred):
    valid = ref > 0
    exact = (ref == pred) & valid
    root = valid & (pred > 0) & (ref // 4096 == pred // 4096)
    return Counter(frames=int(valid.sum()), correct=int(exact.sum()),
                   root=int(root.sum()), missing=int(((pred == 0) & valid).sum()))


def read(path):
    return json.loads(path.read_text())


folder = Path(sys.argv[1])
scores = {}
agreement = Counter()
# Supply annotated recordings in the same order to each run.
for index, source in enumerate(map(Path, sys.argv[2:]), 1):
    record = read(source / "result.json")
    length = int(np.ceil(record["duration"] / step))
    ref = timeline(record["events"], length, reference=True)
    trials = read(folder / f"{index}.json")
    for other in ("cw", "cw18", "wave"):
        path = folder / other / f"{index}.json"
        if path.parent.is_dir():
            trials[other] = read(path)
    for name, result in trials.items():
        pred = timeline(result["chords"], length)
        score = measure(ref, pred)
        if name == "full":
            baseline = score["correct"]
            original = pred
        if name in ("cw18", "wave"):
            both = (pred > 0) & (original > 0)
            same = pred // 4096 == original // 4096
            for group, mask in (("agree", same), ("other", ~same)):
                mask = mask & both
                subset = measure(ref[mask], original[mask])
                for key in ("frames", "correct", "root"):
                    agreement[name + "_" + group + "_" + key] += subset[key]
        score.update(wins=int(score["correct"] > baseline),
                     losses=int(score["correct"] < baseline),
                     seconds=result["seconds"])
        scores.setdefault(name, Counter()).update(score)

for name, score in scores.items():
    print(name, dict(score), {k: round(100 * score[k] / score["frames"], 2)
                             for k in ("correct", "root", "missing")})

if agreement:
    for key, total in agreement.items():
        if key.endswith("_frames") and total:
            prefix = key.removesuffix("_frames")
            print(prefix, total, "frames", round(100 * agreement[prefix + "_correct"] / total, 2), "% correct")
