"""Measure word error after real browser imports on a local Jam-ALT manifest."""
import argparse
from collections import defaultdict
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import unicodedata
from urllib.parse import urlparse


def words(text):
    text = unicodedata.normalize("NFKC", text).lower().replace("i'm", "i am").replace("i’m", "i am")
    return re.findall(r"\w+", text)


def distance(reference, prediction):
    row = list(range(len(prediction) + 1))
    for i, original in enumerate(reference, 1):
        next_row = [i]
        for j, observed in enumerate(prediction, 1):
            next_row.append(min(row[j] + 1, next_row[-1] + 1, row[j-1] + (original != observed)))
        row = next_row
    return row[-1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--stems", choices=["original", "spleeter", "demucs"],
                        help="Compare direct vocals with the same resampled control (no retries)")
    args = parser.parse_args()
    if args.stems and os.environ.get("CHORDLEAF_SEPARATE") in ("1", "demucs"):
        parser.error("Use CHORDLEAF_SEPARATE=0 for direct stem comparison")
    if args.stems:
        import numpy as np
        import onnxruntime as ort
        import soundfile as sf
        from scipy.signal import resample_poly
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        if args.stems == "demucs":
            from demucs_eval import Demucs
            trial = Demucs(args.manifest.parent / "htdemucs.onnx", options)
        elif args.stems == "spleeter":
            from separation_eval import SeparationTrial
            trial = SeparationTrial(None, options)
    if urlparse(os.environ.get("CHORDLEAF_URL", "")).hostname not in ("localhost", "127.0.0.1"):
        parser.error("Set CHORDLEAF_URL to the local build")
    model = os.environ.get("CHORDLEAF_VOICE_MODEL", "whisper")
    rows = json.loads(args.manifest.read_text())
    with tempfile.TemporaryDirectory() as folder:
        paths = []
        for i, item in enumerate(rows):
            audio = Path(item["audio"])
            if hashlib.sha256(audio.read_bytes()).hexdigest() != item["audioSha256"]:
                raise ValueError(f"Audio checksum mismatch for clip {i}")
            target = Path(folder) / f"clip-{i}.wav"
            subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(item["start"]),
                            "-t", str(item["end"] - item["start"]), "-i", audio,
                            "-ar", "16000", "-ac", "1", "-c:a", "pcm_f32le", target], check=True)
            if args.stems:
                pcm, rate = sf.read(target, dtype="float32")
                assert rate == 16000
                mix = resample_poly(pcm, 441, 320)
                voice = mix if args.stems == "original" else mix - trial.instrumental(mix)
                result = resample_poly(voice, 320, 441)[:len(pcm)]
                assert np.isfinite(result).all()
                sf.write(target, result, rate, subtype="FLOAT")
                print("Prepared", args.stems, i, flush=True)
            paths.append(target)
        subprocess.run(["node", "experiments/audio/verify-browser-whisper.mjs", *paths],
                       env=dict(os.environ, CHORDLEAF_BROWSER="chromium", CHORDLEAF_TRIAL=args.stems or "", CHORDLEAF_VOICE_LANGUAGE="auto"),
                       check=True)
    suffix = "-separated" if os.environ.get("CHORDLEAF_SEPARATE") == "1" else ""
    if os.environ.get("CHORDLEAF_SEPARATE") == "demucs":
        suffix = "-demucs"
    if args.stems:
        suffix = "-trial-" + args.stems
    results = Path("artifacts/browser-audio") / f"{model}-chromium-cpu-auto{suffix}-results.json"
    results = Path(os.environ.get("CHORDLEAF_RESULT_PATH", results))
    totals = defaultdict(lambda: dict(clips=0, languages=0, errors=0, words=0, seconds=0))
    for item, result in zip(rows, json.loads(results.read_text()), strict=True):
        reference = words(item["reference"])
        predicted = words(" ".join(w["text"] for w in result["words"]))
        group = totals[item["split"]]
        group["clips"] += 1
        group["languages"] += result["detectedLanguage"] == item["language"]
        group["errors"] += distance(reference, predicted)
        group["words"] += len(reference)
        group["seconds"] += result["metrics"]["seconds"]
    for name, group in totals.items():
        print(model, name, group, "WER", round(group["errors"]/group["words"], 4))


if __name__ == "__main__":
    main()
