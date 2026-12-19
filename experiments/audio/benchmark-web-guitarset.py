"""Frame accuracy on performed GuitarSet chords using the shipped web weights."""
import argparse
import statistics
import time
from collections import Counter, defaultdict
from functools import lru_cache
import io
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import zipfile

import mir_eval
import numpy as np
import onnxruntime as ort
from scipy.signal import resample_poly
import soundfile as sf

ROOT = Path("public/models/lv-chordia-web-v1")
MANIFEST = json.loads((ROOT / "manifest.json").read_text())
RATE = MANIFEST["sampleRate"]
HOP = MANIFEST["hop"]
BRIDGE = Path(__file__).with_name("guitarset-decode.mjs")
EXCLUDE = {"04_BN3-154-E_comp", "04_Jazz1-200-B_comp", "02_Funk2-119-G_comp"}


@lru_cache(None)
def encode(label):
    root, notes, bass = mir_eval.chord.encode(label, reduce_extended_chords=True)
    return root, tuple(np.flatnonzero(notes)), bass


def score(events, chords, duration):
    counts = Counter(recordings=1)
    index = 0
    for event in events:
        root, notes, bass = encode(event["value"])
        if root < 0:
            continue
        start = event["time"]
        end = min(duration, start + event["duration"])
        for frame in range(int(np.ceil(start * RATE / HOP)), int(np.ceil(end * RATE / HOP))):
            while index + 1 < len(chords) and chords[index]["end"] <= frame * HOP / RATE:
                index += 1
            chord = chords[index]
            r, n, b = encode(chord["rawLabel"])
            if chord["label"].endswith("5") and chord["label"][:-1] in PITCHES:
                n = (0, 7)
            if chord.get("review"):
                counts["reviewFrames"] += 1
                counts["reviewErrors"] += int((r, n) != (root, notes))
            counts["frames"] += 1
            counts["root"] += int(r == root)
            counts["correct"] += int((r, n) == (root, notes))
            counts["withBass"] += int((r, n, b) == (root, notes, bass))
    # Match each change at most once, excluding transitions to/from silence.
    changes = [b["start"] for a, b in zip(chords, chords[1:])
               if "N" not in (a["label"], b["label"]) and a["label"] != b["label"]]
    boundaries = [b["time"] for a, b in zip(events, events[1:])
                  if encode(a["value"])[0] >= 0 and encode(b["value"])[0] >= 0
                  and encode(a["value"]) != encode(b["value"])]
    counts["boundaries"] = len(boundaries)
    counts["detected"] = len(changes)
    j = 0
    for change in changes:
        while j < len(boundaries) and boundaries[j] < change - .1:
            j += 1
        if j < len(boundaries) and boundaries[j] <= change + .1:
            counts["within100ms"] += 1
            j += 1
    return counts


PITCHES = {letter + accidental for letter in "ABCDEFG" for accidental in ("", "b", "#")}


def recognize(audio, folder, bank, front, nets, baseline=False, *, wave_only=False):
    audio.tofile(folder / "audio.f32")
    tuning = float(subprocess.check_output(["node", BRIDGE, "tune", folder]))
    kernel = bank[int(np.clip(np.floor((tuning + .5) / .05 + .5), 0, 20))]
    shape = MANIFEST["kernelShape"]
    size = int(np.prod(shape))
    cqt = front.run(None, dict(audio=audio[None, :], real=kernel[:size].reshape(shape),
                               imag=kernel[size:2*size].reshape(shape), lengths=kernel[2*size:]))[0]
    outputs = [net.run(MANIFEST["heads"], {"cqt": cqt}) for net in nets]
    heads = [sum(values / len(nets) for values in head) for head in zip(*outputs)]
    np.concatenate([head.flatten() for head in heads]).tofile(folder / "heads.f32")
    return json.loads(subprocess.check_output(["node", BRIDGE, "decode", folder, str(len(audio)/RATE), "baseline" if baseline else "wave" if wave_only else "web"]))


def run(root, folder, limit, vocals, offset, instrumental, demucs=None, cache=None, stride=1, pitch=None, host=None):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    if pitch:
        from pitch_eval import BasicPitch
        estimator = BasicPitch(pitch, options)
    if not (pitch or host):
        bank = np.fromfile(ROOT/"tuning-kernels.f32", dtype="<f4").reshape((21, -1))
        front, *nets = [ort.InferenceSession(str(ROOT/(name+".onnx")), options)
                    for name in ["cqt"] + [f"net-{i}" for i in range(5)]]
    scores = defaultdict(Counter)
    quality = []
    if vocals or instrumental:
        from separation_eval import SeparationTrial, separation_quality
        trial = SeparationTrial(vocals, options, load_models=not (pitch or host or demucs))
    if demucs:
        from demucs_eval import Demucs
        separator = Demucs(demucs, options)
    with zipfile.ZipFile(root/"annotation.zip") as annotations, zipfile.ZipFile(root/"audio_mono-mic.zip") as wavs:
        paths = {Path(p).name: p for p in wavs.namelist() if "__MACOSX" not in p}
        names = sorted(p for p in annotations.namelist() if p.endswith("_comp.jams")
                       and "__MACOSX" not in p and Path(p).stem not in EXCLUDE)
        for index, name in enumerate(names[:limit]):
            if index < offset or (index-offset) % stride: continue
            stem = Path(name).stem
            group = stem.split("_")[1].split("-")[0]
            split = "test" if group.endswith("3") else "development" if group in ("BN2", "Jazz2") else "extra"
            jam = json.loads(annotations.read(name))
            events = next(a["data"] for a in jam["annotations"] if a["namespace"] == "chord" and
                          a["annotation_metadata"].get("data_source") == "Semi-automatic chord transcription with manual verification")
            data, sr = sf.read(io.BytesIO(wavs.read(paths[stem+"_mic.wav"])), dtype="float32")
            audio = resample_poly(data, RATE, sr).astype("<f4")
            cases = {split: audio}
            if pitch or host:
                mixed, _ = trial.mix(audio, index)
                for source, samples in (("clean", audio), ("mixed", mixed)):
                    directory = cache / ("pitch" if pitch else "chordino") / source
                    directory.mkdir(parents=True, exist_ok=True)
                    if pitch:
                        np.save(directory / stem, estimator.notes(samples))
                    else:
                        from chordino_eval import chordino
                        labels = chordino(host, samples)
                        for _, label in labels:
                            encode(label)
                        (directory / (stem+".json")).write_text(json.dumps(labels))
                print(index, stem, flush=True)
                continue
            if demucs:
                mixed, guitar = trial.mix(audio, index)
                start = time.perf_counter()
                cases = {"demucs-"+split: separator.instrumental(mixed)}
                quality.append(separation_quality(guitar, mixed, cases["demucs-"+split]))
            elif instrumental:
                cases = {"filtered-"+split: trial.instrumental(audio)}
            elif vocals:
                mixed, guitar = trial.mix(audio, index)
                cases["mixed-"+split] = mixed
                start = time.perf_counter()
                cases["separated-"+split] = trial.instrumental(mixed)
                quality.append(separation_quality(guitar, mixed, cases["separated-"+split]))
            elapsed = time.perf_counter()-start if vocals else None
            for key, signal in cases.items():
                chords = recognize(signal, folder, bank, front, nets, baseline=bool(cache))
                result = score(events, chords, len(signal)/RATE)
                scores[key].update(result)
                if cache:
                    target = cache/key/stem
                    target.mkdir(parents=True, exist_ok=True)
                    for file in ("chroma.f32", "heads.f32"):
                        (target/file).write_bytes((folder/file).read_bytes())
                    record = dict(chords=chords, events=events, score=result, duration=len(signal)/RATE)
                    if key.startswith(("demucs-", "separated-")):
                        record.update(quality=quality[-1], seconds=elapsed)
                    (target/"result.json").write_text(json.dumps(record))
                    print(index, key, result["correct"], record.get("quality", {}).get("voiceAfter"), flush=True)
    if quality:
        scores["separationMedian"] = {
            k: {m: statistics.median(q[k][m] for q in quality) for m in quality[0][k]}
            for k in quality[0]
        }
    print(json.dumps(scores, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--limit", type=int)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--vocals", type=Path)
    mode.add_argument("--instrumental", action="store_true", help="Separate the clean guitars without adding any singing")
    parser.add_argument("--offset", type=int, default=0)
    parser.add_argument("--demucs", type=Path, help="HTDemucs ONNX instead of Spleeter, mixed case only")
    parser.add_argument("--cache", type=Path, help="Save baseline predictions without GuitarSet quality correction for cross-validation")
    parser.add_argument("--stride", type=int, default=1)
    parser.add_argument("--pitch-only", type=Path, help="Spotify Basic Pitch wheel for note extraction")
    parser.add_argument("--chordino-only", type=Path, help="Local Chordino comparison executable")
    args = parser.parse_args()
    if args.chordino_only and (not args.cache or not args.vocals or args.demucs or args.pitch_only):
        parser.error("--chordino-only requires --cache and --vocals without --demucs or --pitch-only")
    if args.pitch_only and (not args.cache or not args.vocals or args.demucs):
        parser.error("--pitch-only requires --cache and --vocals without --demucs")
    if args.demucs and not args.vocals:
        parser.error("--demucs requires --vocals")
    if args.stride < 1:
        parser.error("--stride must be positive")
    with TemporaryDirectory() as tmp:
        run(args.directory, Path(tmp), args.limit, args.vocals, args.offset, args.instrumental, args.demucs, args.cache, args.stride, args.pitch_only, args.chordino_only)
