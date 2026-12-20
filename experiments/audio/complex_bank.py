"""One interval per uninterrupted harmony. Keep chord tone sets and bass separate."""
from collections import Counter
import csv
from functools import cache
import json
from pathlib import Path
import runpy
import sys
import zipfile

import mir_eval
import numpy as np

bb = runpy.run_path(str(Path(__file__).with_name("train-billboard.py")))
QUALITIES = ["maj","min","7","maj7","min7","sus4","sus2","sus4(b7)","sus4(b7,9)",
             "maj6","min6","9","maj9","min9","maj(9)","min(9)","dim","hdim7","dim7",
             "aug","(1,5)","(1)","11","13","min11","7(#9)"]


@cache
def parse(label, absolute=False):
    base, _, suffix = label.partition("/")
    root, tones, _ = mir_eval.chord.encode(base, reduce_extended_chords=True)
    mask = sum(1 << int(i) for i in np.flatnonzero(tones))
    if absolute and suffix:
        bass = (mir_eval.chord.pitch_class_to_semitone(suffix)-root)%12
    else:
        bass = mir_eval.chord.encode(label, reduce_extended_chords=True)[2]
    return int(root), mask, int(bass)


MASKS = [parse("C:"+q)[1] for q in QUALITIES]
assert len(MASKS) == len(set(MASKS))


def merge(intervals, absolute=False):
    blocks = []
    previous_end = 0
    for start, end, label in intervals:
        if start < previous_end-.001 or start < 0 or end < start:
            raise ValueError((previous_end,start,end,label))
        start = max(start,previous_end)
        previous_end = end
        root, mask, bass = parse(label, absolute)
        if root<0 or end<=start:
            continue
        if blocks and abs(start-blocks[-1][1])<.001 and blocks[-1][3:]==[root,mask,bass]:
            blocks[-1][1]=end
        else:
            blocks.append([start,end,label,root,mask,bass])
    return blocks


def build(bands, sources, archive, out):
    rows = json.loads((bands/"tracks.json").read_text())
    bb["partition"](rows)
    for field in ("artist","title"):
        assigned = {}
        for r in rows:
            key = bb["clean"](r[field])
            assert assigned.setdefault(key,r["split"])==r["split"]
    data = []
    for r in rows:
        # Billboard 974 contains reversed time spans. Preserve the existing
        # partition for all other tracks rather than re-hashing artist groups.
        if int(r["id"]) == 974:
            print("Excluded 974",r["split"])
            continue
        intervals = [(float(a),float(b),label) for a,b,label in
                     (line.split() for line in r["labels"] if line.strip())]
        data.append(dict(source="billboard",id=int(r["id"]),split=r["split"],
                         intervals=merge(intervals)))
    with zipfile.ZipFile(archive) as z:
        for r in json.loads(sources.read_text()):
            if r["group"] not in ("external","development","extra","test"):
                continue
            signal = Path(r["signal"])
            name = signal.name
            if r["group"]=="external":
                path = f"02_Annotations/ann_audio_chord/{name}.csv"
                labels = csv.DictReader(z.read(path).decode("utf-8-sig").splitlines(), delimiter=";")
                intervals = [(float(e["start"]),float(e["end"]),e["shorthand"]) for e in labels]
                source="winterreise"
            else:
                events = json.loads((signal/"result.json").read_text())["events"]
                intervals = [(e["time"],e["time"]+e["duration"],e["value"]) for e in events]
                source="guitarset"
            data.append(dict(source=source,id=name,split="transfer",signal=str(signal),
                             audio=str(Path(r["dir"])/"audio.f32"),
                             intervals=merge(intervals,source=="winterreise")))
    out.mkdir(exist_ok=True,parents=True)
    (out/"bank.json").write_text(json.dumps(data))
    with (out/"passages.tsv").open("w") as stream:
        writer=csv.writer(stream,delimiter="\t",lineterminator="\n")
        writer.writerow(["source","recording","split","start","end","label","root","mask","bass_interval"])
        for r in data:
            for event in r["intervals"]:
                writer.writerow([r["source"],r["id"],r["split"],*event])
    for key in ("train","dev","test","guitarset","winterreise"):
        subset=[r for r in data if key in (r["split"],r["source"])]
        spans=[e for r in subset for e in r["intervals"]]
        print(key,len(subset),len(spans),Counter("simple" if e[4] in MASKS[:2] else
              "seventh" if e[4] in MASKS[2:5] else "suspended" if e[4] in MASKS[5:9]
              else "other" for e in spans),"non-root bass",sum(e[5]!=0 for e in spans))


if __name__=="__main__":
    build(*map(Path,sys.argv[1:]))
