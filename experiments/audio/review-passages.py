"""Generate a private, standalone listening sheet without embedding predicted labels."""
import base64
import csv
import hashlib
import io
import json
from pathlib import Path
import random
import sys
import wave

import numpy as np

source = Path(__file__).with_name("open-passages.tsv")
out, bands, jam = map(Path, sys.argv[1:])
metadata = {}
for r in json.loads(bands.read_text()):
    metadata[r["sha256"]] = (bands.parent/f"{r['id']}.mp3", r["attribution"])
for r in json.loads(jam.read_text()):
    metadata[r["audioSha256"]] = (Path(r["audio"]), f"{r['artist']} · {r['id']} · {r['license']} · Jam-ALT")
with source.open() as stream:
    samples = list(csv.DictReader(stream, delimiter="\t"))
random.Random(42).shuffle(samples)
checked = set()
for r in samples:
    del r["triad"]
    sha = r["sha256"]
    path, r["credit"] = metadata[sha]
    if sha not in checked:
        if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            raise ValueError(f"Audio mismatch for {path.name}")
        checked.add(sha)
    pcm = np.memmap(out/"clips"/sha/"audio.f32", dtype="<f4", mode="r")
    a,b = (round(22050*float(r[k])) for k in ("start","end"))
    if not 0 <= a < b <= len(pcm):
        raise ValueError(r["id"])
    clip = pcm[a:b].copy()
    clip *= .75/max(1e-5, np.max(np.abs(clip)))
    fade = np.linspace(0, 1, min(220,len(clip)//2))
    clip[:len(fade)] *= fade
    clip[-len(fade):] *= fade[::-1]
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setparams((1,2,22050,0,"NONE","NONE"))
        w.writeframes((32767*clip).astype("<i2").tobytes())
    r["audio"] = base64.b64encode(buf.getvalue()).decode()
template = Path(__file__).with_name("review-passages.html").read_text()
payload = json.dumps(samples).replace("<",r"\u003c")
(out/"review.html").write_text(template.replace("/*PASSAGES*/[]",payload))
