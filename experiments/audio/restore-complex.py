"""Rebuild the McGill-only training index from portable intervals, without audio caches."""
import csv
import json
from pathlib import Path
import sys
from collections import Counter

source, out = map(Path, sys.argv[1:])
rows = {}
with source.open() as stream:
    for r in csv.DictReader(stream, delimiter="\t"):
        if r["source"] != "billboard":
            continue
        key = int(r["recording"])
        item = rows.setdefault(key, dict(source="billboard", id=key, split=r["split"], intervals=[]))
        if item["split"] != r["split"]:
            raise ValueError(f"Split mismatch for {key}")
        item["intervals"].append([float(r["start"]), float(r["end"]), r["label"],
                                  int(r["root"]), int(r["mask"]), int(r["bass_interval"])])
if Counter(r["split"] for r in rows.values()) != {"train":604,"dev":62,"test":72}:
    raise ValueError("Incomplete bank")
out.mkdir(parents=True,exist_ok=True)
with (out/"bank.json").open("x") as stream:
    json.dump(list(rows.values()),stream)
