"""Decode the two published performances per song in SWD 2.0, locally."""
import csv
import hashlib
import io
import json
from pathlib import Path
import runpy
import sys
import zipfile

import numpy as np
import onnxruntime as ort
from scipy.signal import resample_poly
import soundfile as sf

base = runpy.run_path(str(Path(__file__).with_name("benchmark-web-guitarset.py")))
root = base["ROOT"]
options = ort.SessionOptions()
options.intra_op_num_threads = 2
front, *nets = [ort.InferenceSession(str(root/(name+".onnx")), options)
                for name in ["cqt"]+[f"net-{i}" for i in range(5)]]
bank = np.fromfile(root/"tuning-kernels.f32", dtype="<f4").reshape((21,-1))
archive, out = map(Path, sys.argv[1:3])
with archive.open("rb") as f:
    if hashlib.file_digest(f, "md5").hexdigest() != "d3a48422a90bf177ef89349725042978":
        raise ValueError("Check SWD archive against Zenodo 5139893")
with zipfile.ZipFile(archive) as z:
    for song in range(1,25):
        for take in ["HU33","SC06"]:
            name = f"Schubert_D911-{song:02d}_{take}"
            folder = out/name
            folder.mkdir(parents=True, exist_ok=True)
            if (folder/"fine.json").exists():
                continue
            pcm, sr = sf.read(io.BytesIO(z.read(f"01_RawData/audio_wav/{name}.wav")),
                              dtype="float32", always_2d=True)
            audio = resample_poly(pcm.mean(axis=1), 22050, sr).astype("<f4")
            labels = z.read(f"02_Annotations/ann_audio_chord/{name}.csv").decode("utf-8-sig")
            events = []
            for row in csv.DictReader(io.StringIO(labels), delimiter=";"):
                start = float(row["start"])
                label = row["shorthand"].split("/")[0]
                events.append(dict(time=start, duration=float(row["end"])-start,
                                   value=label, majmin=row["majmin"]))
            chords = base["recognize"](audio, folder, bank, front, nets)
            (folder/"result.json").write_text(json.dumps(dict(events=events,duration=len(audio)/22050)))
            (folder/"fine.json").write_text(json.dumps(dict(hybrid=chords)))
            print(name,len(chords),flush=True)
