"""Measure actual JS decisions, ignoring bass inversions and unlabelled time."""
from collections import Counter, defaultdict
from pathlib import Path
import json
import runpy
import sys
import re
import numpy as np

tools = runpy.run_path(str(Path(__file__).with_name("compare-hybrid.py")))
code = tools["code"]
step = 512 / 22050
root = Path(sys.argv[1])


def read(path):
    return json.loads(Path(path).read_text())


def chord(event):
    if re.fullmatch(r"[A-G][b#]?5", event["label"]):
        return code(event["label"][:-1] + ":(1,5)")
    return code(event["rawLabel"])


def measure(item):
    record = read(Path(item["signal"]) / "result.json")
    truth = np.zeros(int(np.ceil(record["duration"] / step)), dtype=int)
    for e in record["events"]:
        a, b = e["time"], e["time"] + e["duration"]
        truth[max(0, int(np.ceil(a / step))):int(np.ceil(b / step))] = code(e["value"])
    events = read(Path(item["dir"]) / "fine.json")["hybrid"]
    trial = read(item["out"])
    counts = Counter(tracks=1, ms=trial["ms"], frames=int((truth > 0).sum()))
    for old, new in zip(events, trial["revised"], strict=True):
        assert old["start"] == new["start"] and old["end"] == new["end"]
        span = truth[int(np.ceil(old["start"]/step)):int(np.ceil(old["end"]/step))]
        span = span[span > 0]
        before = int((span == chord(old)).sum())
        after = int((span == chord(new)).sum())
        counts.update(before=before, after=after)
        if old["label"] != new["label"]:
            assert old["review"] and new["review"] and old["label"] in new["alternatives"]
            counts.update(edits=1, better=int(after > before), worse=int(after < before))
    counts.update(wins=int(counts["after"] > counts["before"]),
                  losses=int(counts["after"] < counts["before"]))
    return counts

groups = defaultdict(Counter)
for item in read(root / "sources.json"):
    group = item["group"]
    if "development" in group or group.startswith("train-"):
        continue
    counts = measure(item)
    groups[group].update(counts)
    groups["overall"].update(counts)
    if group in ("test-voice", "test-validation"):
        groups["combined-vocals"].update(counts)
    elif group in ("test-control", "test-aam"):
        groups["combined-backing"].update(counts)
    elif group in ("test", "extra", "mixed-extra", "mixed-test"):
        groups["guitar-vocals" if group.startswith("mixed-") else "guitar"].update(counts)
    if group == "external":
        groups[item["dir"].split("_")[-1]].update(counts)
if not groups:
    raise SystemExit("No evaluation tracks found. Prepare the recordings first.")
print("group tracks before% after% edits better worse wins losses mean_ms")
for group, c in groups.items():
    print(group, c["tracks"], *(round(c[k] * 100 / c["frames"], 3)
                               for k in ("before", "after")),
          *(c[k] for k in ("edits", "better", "worse", "wins", "losses")),
          round(c["ms"]/c["tracks"], 1))
(root/"scores.json").write_text(json.dumps(groups, indent=2))
