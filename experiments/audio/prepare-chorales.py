"""Private evaluation only. Balke, Berndt & Müller, ChoraleBricks v1.1.0,
CC BY 4.0, https://doi.org/10.5281/zenodo.20849469. Mix four normalized
performances, resample and derive pitch-class sets from aligned score notes.
"""
import csv
from functools import cache
import hashlib
import io
import json
from pathlib import Path
import sys
import zipfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

RATE = 22050
QUARTETS = [
    ("01_tp", "02_fh", "03_bar", "04_tba"),
    ("01_fl", "02_cl", "03_bar", "04_bcl"),
    ("01_ob", "02_as", "03_bar", "04_bs"),
]


@cache
def harmony(notes):
    low = min(notes) % 12
    pcs = {m % 12 for m in notes}
    matches = []
    for root in sorted(pcs):
        mask = sum(1 << ((p - root) % 12) for p in pcs)
        if mask in (145, 137, 1169, 2193, 1161, 657, 133, 161):
            matches.append((root, mask, (low - root) % 12))
    # Store dual readings explicitly. Neither one is a root annotation.
    return matches


def voice(z, prefix, name):
    hz, samples = wavfile.read(io.BytesIO(z.read(prefix + "tracks_normalized/" + name + ".wav")))
    assert samples.ndim == 1 and samples.dtype.kind == "i"
    pcm = resample_poly(samples.astype(float) / 2**(samples.itemsize * 8 - 1), RATE, hz)
    data = z.read(prefix + "annotations/" + name + "_notes.csv").decode("utf-8-sig")
    notes = []
    for row in csv.DictReader(io.StringIO(data), delimiter=";"):
        pitch = int(row["pitch"])
        if (pitch - int(row["pitch_written"])) % 12 or abs(float(row["pitch_dev_cents"])) > 45:
            continue
        a, b = float(row["start_sec"]), float(row["end_sec"])
        assert 0 <= a < b <= len(pcm)/RATE + .02
        notes.append((a, b, pitch))
    return pcm, notes


def stable(voices, n):
    t = np.arange(0, n, 512) / RATE
    active = np.full((len(t), 4), -1)
    for i, (_, notes) in enumerate(voices):
        for a, b, pitch in notes:
            mask = (t >= a + .06) & (t < b - .06)
            assert np.all(active[mask, i] == -1)
            active[mask, i] = pitch
    spans = []
    edges = np.r_[0, np.flatnonzero(np.any(np.diff(active, axis=0), axis=1)) + 1, len(t)]
    for a, b in zip(edges, edges[1:]):
        if b - a < 6 or min(active[a]) < 0:
            continue
        notes = tuple(map(int, active[a]))
        labels = harmony(notes)
        if labels:
            spans.append((int(a), int(b), labels, notes))
    return spans


def prepare(folder):
    archive = folder / "chorale.zip"
    with archive.open("rb") as f:
        assert hashlib.file_digest(f, "md5").hexdigest() == "297f56cd78be1b3277a437c7206cfb7c"
    rows = []
    with zipfile.ZipFile(archive) as z:
        works = sorted(n.removesuffix("tracks_normalized/") for n in z.namelist()
                       if n.endswith("/tracks_normalized/"))
        assert len(works) == 10
        for work, prefix in enumerate(works):
            for mix, names in enumerate(QUARTETS):
                voices = [voice(z, prefix, name) for name in names]
                n = max(len(pcm) for pcm, _ in voices)
                audio = sum(np.pad(pcm, (0, n-len(pcm))) for pcm, _ in voices)
                audio *= .9 / max(abs(audio))
                spans = stable(voices, n)
                assert spans
                key = f"work-{work}-{mix}"
                with (folder / (key + ".f32")).open("xb") as f:
                    audio.astype("<f4").tofile(f)
                rows.append(dict(key=key, work=prefix, names=names, spans=spans, samples=n))
    with (folder / "references.json").open("x") as f:
        json.dump(rows, f)


if __name__ == "__main__":
    prepare(Path(sys.argv[1]))
