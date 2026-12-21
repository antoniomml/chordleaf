"""Private matched controls. CC BY 4.0 sources and changes in audio-temporal.es.md."""
import csv
import hashlib
import io
import json
from pathlib import Path
import sys
import zipfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

rate = 22050
root_dir = Path("artifacts/real-chords")


def normalize(x):
    rms = np.sqrt(np.mean(x*x))
    assert rms > 1e-6
    return x / rms


def envelope(n):
    t = np.arange(n)
    return np.minimum(1, np.minimum(t/200, (n-1-t)/540))


def tone(note, length):
    t = np.arange(length)/rate
    phase = 2*np.pi*440*2**((note-69)/12)*t
    # Plucked bass with a slightly inharmonic partial and short release.
    x = sum(np.sin(phase*k*(1+.00007*k*k)+.31*k)*np.exp(-t*(1+.6*k))/k
            for k in range(1, 8))
    return normalize(x*envelope(length))


def save(out, key, clips, labels, group, kind):
    audio = np.concatenate(clips)
    assert len(clips) == len(labels) and all(len(c)==len(clips[0]) for c in clips)
    with (out / (key+".f32")).open("xb") as f:
        (.9 * audio / np.max(abs(audio))).astype("<f4").tofile(f)
    return dict(key=key, samples=len(audio), length=len(clips[0]), group=group, kind=kind, labels=labels)


def guitar(out):
    folder = root_dir/"triads"
    refs = json.loads((folder/"references.json").read_text())
    assert len(refs)==144
    rng = np.random.default_rng(814)
    order = rng.permutation(len(refs)).reshape(-1, 12)
    beat = 11025
    for i, ids in enumerate(order):
        variants = {k: [] for k in ("root", "brief", "held", "ornament")}
        labels = []
        for j, index in enumerate(ids):
            row = refs[index]
            root, mask = row["reference"]
            data = np.fromfile(folder/(row["key"]+".f32"), "<f4").astype(float)
            attack = np.flatnonzero(abs(data) > .25*max(abs(data)))[0]
            start = max(0, min(attack-440, len(data)-4*beat))
            clip = normalize(data[start:start+4*beat]*envelope(4*beat))
            interval = (3 if mask==137 else 4) if j%2==0 else 7
            t = (j//2+i)%4
            gain = (.42, .78, 1.15)[(j+i)%3]
            base = tone(28+(root-4)%12, beat)
            changed = tone(28+(root+interval-4)%12, beat)
            labels.append(dict(root=root, mask=mask, interval=interval, beat=t, source=row["key"]))
            for kind, sequence in variants.items():
                notes = [changed if kind=="held" or (kind=="brief" and k==t) else base for k in range(4)]
                mix = clip+gain*np.concatenate(notes)
                if kind=="ornament":
                    mix[t*beat:(t+1)*beat] += .9*tone(60+(root+(2 if j%2 else 5))%12, beat)
                sequence.append(mix)
        for k, clips in variants.items():
            yield save(out, f"g-{i}-{k}", clips, labels, f"g-{i}", k)


def winds(out):
    # Reassemble isolated sustained notes, not the original harmonic sequence.
    # No pitch shifting, looping, time stretching or cross-work sampling.
    rng = np.random.default_rng(1002)
    archive = root_dir/"chorale.zip"
    with archive.open("rb") as f:
        assert hashlib.file_digest(f, "md5").hexdigest()=="297f56cd78be1b3277a437c7206cfb7c"
    works = sorted({r["work"] for r in json.loads((root_dir/"references.json").read_text())})
    length = int(.82*rate)
    with zipfile.ZipFile(archive) as z:
        for i, work in enumerate(works):
            pool = {}
            for path in sorted(z.namelist()):
                if not path.startswith(work+"annotations/") or not path.endswith("_notes.csv"):
                    continue
                track = Path(path).name.split("_notes")[0]
                data = z.read(path).decode("utf-8-sig")
                for row in csv.DictReader(io.StringIO(data), delimiter=";"):
                    p = int(row["pitch"])
                    if (p-int(row["pitch_written"]))%12 or abs(float(row["pitch_dev_cents"]))>25:
                        continue
                    if float(row["dur_sec"])>=.94:
                        pool.setdefault(p, []).append((track, float(row["start_sec"])+.06))
            cache = {}
            def extract(p):
                track, start = pool[p][rng.integers(len(pool[p]))]
                if track not in cache:
                    hz, pcm = wavfile.read(io.BytesIO(z.read(work+"tracks_normalized/"+track+".wav")))
                    cache[track] = resample_poly(pcm.astype(float), rate, hz)
                a = round(start*rate)
                return normalize(cache[track][a:a+length]*envelope(length))

            clips, labels = [], []
            for bass in sorted(p for p in pool if p<=52):
                root = bass%12
                upper = {d: sorted(p for p in pool if p>bass and (p-root)%12==d) for d in range(12)}
                for mask in (133,161,145,137,1169,2193,1161):
                    degrees = [d for d in range(1,12) if mask & (1<<d)]
                    if not all(upper[d] for d in degrees):
                        continue
                    keys = [bass]+[int(rng.choice(upper[d])) for d in degrees]
                    clips.append(sum(extract(n) for n in keys))
                    labels.append(dict(root=root, mask=mask, pitches=keys))
            if clips:
                ids = rng.permutation(len(clips))
                yield save(out, f"w-{i}", [clips[j] for j in ids], [labels[j] for j in ids],
                           f"w-{i}", "wind")


if __name__=="__main__":
    folder = Path(sys.argv[1])
    rows = [*guitar(folder), *winds(folder)]
    with (folder/"references.json").open("x") as f:
        json.dump(rows, f, indent=2)
    print(len(rows), sum(r["samples"] for r in rows)/rate)
