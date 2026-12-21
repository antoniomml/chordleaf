"""CC BY 4.0, severyn-k/isolated-guitar-chords, held-out triads only."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import quote

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

VERSION = "873968c2499d528e57e9909001d4329917f3d677"
BASE = "https://huggingface.co/datasets/severyn-k/isolated-guitar-chords/resolve/" + VERSION + "/"
ROOTS = "C C# D D# E F F# G G# A A# B".split()


def prepare(folder):
    meta = json.loads((folder/"guitar.json").read_text())
    assert meta["sha"] == VERSION
    files = sorted(s["rfilename"] for s in meta["siblings"]
                   if s["rfilename"].startswith("data/Test/") and "/Noise/" not in s["rfilename"])
    assert len(files) == 144
    dest = folder / "triads"
    dest.mkdir(exist_ok=True)

    def convert(item):
        i, name = item
        label = name.split("/")[2]
        root = ROOTS.index(label.rstrip("m"))
        mask = 137 if label.endswith("m") else 145
        key = f"guitar-{i}"
        path = dest / (key+".wav")
        if not path.exists():
            subprocess.run(["curl", "-fsSL", "--retry", "2", "--max-time", "50",
                            "--max-filesize", "3000000", BASE + quote(name), "-o", str(path)+".part"],
                           check=True)
            Path(str(path)+".part").rename(path)
        hz, data = wavfile.read(path)
        assert data.dtype.kind == "i"
        x = data.astype(float) / 2**(data.itemsize * 8 - 1)
        if x.ndim > 1:
            x = x.mean(axis=1)
        audio = resample_poly(x, 22050, hz).astype("<f4")
        pcm = dest / (key+".f32")
        if pcm.exists():
            assert pcm.read_bytes() == audio.tobytes()
        else:
            with pcm.open("xb") as f:
                audio.tofile(f)
        return dict(key=key, samples=len(audio), reference=[root, mask], name=name,
                    sha256=hashlib.sha256(path.read_bytes()).hexdigest())

    with ThreadPoolExecutor(4) as pool:
        rows = list(pool.map(convert, enumerate(files)))
    assert len({r["sha256"] for r in rows}) == len(files)
    with (dest/"references.json").open("x") as f:
        json.dump(rows, f, indent=2)


if __name__ == "__main__":
    prepare(Path(sys.argv[1]))
