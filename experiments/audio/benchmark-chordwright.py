"""Run with the reviewed Chordwright src directory on PYTHONPATH. Local files only."""
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
from scipy.signal import resample_poly
from chordwright.audio import Audio
from chordwright.detect import Config, analyze


def chord_event(segment):
    name = segment.label
    if name == "N":
        raw = "N"
    elif name.endswith("m"):
        raw = name[:-1] + ":min"
    else:
        raw = name + ":maj"
    return dict(start=segment.start, end=segment.end, label=name, rawLabel=raw)


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    config = Config(no_chord_level=float(os.environ.get("CHORD_THRESHOLD", "0.29")))
    for i, path in enumerate(map(Path, sys.argv[2:]), 1):
        source = path / "audio.f32" if path.is_dir() else path
        audio = np.fromfile(source, dtype="<f4")
        start = time.perf_counter()
        result = analyze(Audio(resample_poly(audio, 1, 2), 11025), config)
        elapsed = time.perf_counter() - start
        chords = [chord_event(e) for e in result.segments]
        (out / f"{i}.json").write_text(json.dumps(dict(seconds=elapsed, chords=chords)))
        print(i, len(chords), round(elapsed, 2), flush=True)
