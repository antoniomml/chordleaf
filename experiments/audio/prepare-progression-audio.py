"""Decode the selected open recordings. There are no reference chords for these."""
from pathlib import Path
import hashlib
import json
import runpy
import sys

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
out = Path(sys.argv[1])
for manifest in map(Path, sys.argv[2:]):
    for item in json.loads(manifest.read_text()):
        path = Path(item["audio"]) if "audio" in item else manifest.parent/f"{item['id']}.mp3"
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        assert digest == item.get("audioSha256", item.get("sha256"))
        folder = out/digest
        folder.mkdir(parents=True, exist_ok=True)
        if (folder/"fine.json").exists():
            continue
        pcm, sr = sf.read(path, dtype="float32", always_2d=True)
        audio = resample_poly(pcm.mean(axis=1), 22050, sr).astype("<f4")
        chords = base["recognize"](audio, folder, bank, front, nets)
        (folder/"fine.json").write_text(json.dumps(dict(hybrid=chords, id=item["id"],
                                                       duration=len(audio)/22050)))
        print(item["id"], len(chords), flush=True)
