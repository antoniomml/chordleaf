"""Rebuild paired bass and treble features from the pinned CC0 Billboard archive."""
import hashlib
import io
import json
from pathlib import Path
import runpy
import sys
import tarfile

import numpy as np

source, out = map(Path, sys.argv[1:])
files = runpy.run_path(str(Path(__file__).with_name("prepare-billboard.py")))["FILES"]
archive = source/"billboard-2.0-chordino.tar.xz"
with archive.open("rb") as stream:
    if hashlib.file_digest(stream, "sha256").hexdigest() != files[archive.name]:
        raise ValueError("Unexpected Chordino archive")
tracks = {int(r["id"]):r["digest"] for r in json.loads((source/"tracks.json").read_text())}
folder = out/"paired"
folder.mkdir(parents=True, exist_ok=True)
with tarfile.open(archive, "r|xz") as tar:
    for member in tar:
        if not member.name.endswith("/bothchroma.csv"):
            continue
        idx = int(Path(member.name).parent.name)
        if idx not in tracks:
            continue
        data = tar.extractfile(member).read()
        if hashlib.sha256(data).hexdigest() != tracks.pop(idx):
            raise ValueError(idx)
        x = np.loadtxt(io.BytesIO(data), dtype="f", delimiter=",", usecols=range(1,26))
        # Two independent 12-note channels from A to G#, rotated to C to B.
        x[:,1:] = np.roll(x[:,1:].reshape(-1,2,12), -3, axis=2).reshape(-1,24)
        if not np.all(np.isfinite(x)) or np.any(np.diff(x[:,0])<=0):
            raise ValueError(idx)
        np.save(folder/f"{idx}.npy", x)
        if len(tracks)%100 == 0:
            print(len(tracks), "remaining", flush=True)
if tracks:
    raise ValueError("Missing tracks")
