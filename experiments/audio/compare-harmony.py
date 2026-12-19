"""Reproducible, offline comparison on --cache from benchmark-web-guitarset.py."""
import argparse
from collections import Counter
from itertools import groupby
import json
from pathlib import Path
import runpy
import statistics

import numpy as np
from scipy.ndimage import uniform_filter1d
from sklearn.linear_model import LogisticRegression

BASE = runpy.run_path(str(Path(__file__).with_name("benchmark-web-guitarset.py")))
encode = BASE["encode"]
distance = runpy.run_path(str(Path(__file__).with_name("benchmark-web-lyrics.py")))["distance"]
DT = BASE["HOP"] / BASE["RATE"]
SIZES = BASE["MANIFEST"]["sizes"]
# One bit per semitone above root. Ignore inversions throughout.
QUALITIES = ["maj", "min", "7", "maj7", "min7", "(1,5)", "sus2", "sus4",
             "dim", "hdim7", "maj6", "min6", "9", "min9", "maj9", "aug"]


def mask(notes):
    return sum(1 << int(n) for n in notes)


def code(label):
    root, notes, _ = encode(label)
    return 0 if root < 0 else int(root) * 4096 + mask(notes)


QUALITY = [code("C:" + name) for name in QUALITIES]
FIFTH = QUALITY[5]


def sequence(frames):
    return [int(k) for k, _ in groupby(frames) if k]


def measure(truth, predicted):
    valid = truth > 0
    t, p = truth[valid], predicted[valid]
    root = (t//4096 == p//4096) & (p > 0)
    basic = np.isin(t % 4096, QUALITY[:2])
    major_minor = np.isin(t & 24, [8, 16])
    ref, hyp = sequence(truth), sequence(predicted)
    return Counter(frames=len(t), root=int(root.sum()), exact=int((t == p).sum()),
                   simple=int(basic.sum()), simpleExact=int(((t == p) & basic).sum()),
                   thirds=int(major_minor.sum()),
                   thirdCorrect=int((major_minor & root & ((t & 24) == (p & 24))).sum()),
                   events=len(ref), output=len(hyp), edits=distance(ref, hyp))


def templates():
    labels, rows = [], []
    for root in range(12):
        for quality in QUALITY:
            chord = np.roll([(quality >> i) & 1 for i in range(12)], root)
            labels.append(root*4096 + quality)
            rows.append(chord / np.linalg.norm(chord))
    return np.array(labels), np.array(rows, dtype='f')


LABELS, TEMPLATES = templates()


def pitch_chords(pitch):
    # Independent decoder. No LV-Chordia boundaries or labels.
    energy = uniform_filter1d(pitch, 13, axis=0)
    normalized = energy / np.maximum(np.linalg.norm(energy, axis=1, keepdims=True), .01)
    scores = normalized @ TEMPLATES.T + .12*normalized[:, LABELS//4096]
    scores = np.c_[scores, np.where(energy.max(axis=1) < .07, 1.15, 0)]
    labels = np.r_[LABELS, 0]
    best = scores[0]
    back = np.empty_like(scores, dtype=np.int16)
    states = np.arange(len(labels))
    for i in range(1, len(scores)):
        j = best.argmax()
        change = best[j] - 1.8
        back[i] = np.where(best >= change, states, j)
        best = scores[i] + np.maximum(best, change)
    j = best.argmax()
    path = np.empty(len(scores), dtype=int)
    for i in range(len(scores)-1, -1, -1):
        path[i] = labels[j]
        if i:
            j = back[i, j]
    return path


def read_case(path, pitch_path):
    record = json.loads(path.read_text())
    folder = path.parent
    group = int(folder.name.split('_')[1].split('-')[0][-1])
    chroma = np.fromfile(folder/'chroma.f32', dtype='f').reshape(-1, 12)
    heads = np.fromfile(folder/'heads.f32', dtype='f')
    frames = len(heads)//sum(SIZES)
    heads = [x.reshape(frames, size) for x, size in
             zip(np.split(heads, np.cumsum(SIZES)[:-1]*frames), SIZES)]
    n = int(np.ceil(record["duration"]/DT))
    truth = np.zeros(n, dtype=int)
    for e in record["events"]:
        a, b = [int(np.ceil(t*BASE['RATE']/BASE['HOP'])) for t in (e['time'], e['time']+e['duration'])]
        truth[a:b] = code(e["value"])
    pitch = np.zeros((n, 12), dtype='f')
    if pitch_path:
        bp = np.maximum(0, np.load(pitch_path) - .14)
        pitches = (np.arange(88)+21) % 12
        pitch = np.stack([bp[:, pitches == j].max(axis=1) for j in range(12)], axis=1)[:n]
    prediction = np.zeros(n, dtype=int)
    events = []
    times = np.arange(n) * BASE["HOP"] / BASE["RATE"]
    for chord in record["chords"]:
        a, b = [np.searchsorted(times, chord[k]) for k in ("start", "end")]
        if chord["end"] == record["duration"]:
            b = n
        value = code(chord["rawLabel"])
        if not value or b <= a:
            continue
        root = value//4096
        if chord["label"].endswith("5") and chord["label"][:-1] in BASE["PITCHES"]:
            value = root*4096 + FIFTH
        prediction[a:b] = value
        rel = (np.arange(12) + root) % 12
        triad, bass, *ext = [h[a:b].mean(axis=0) for h in heads]
        energy = chroma[a:b, rel].mean(axis=0)
        x = np.concatenate([energy, energy/max(energy.max(), .01),
                            triad[1:].reshape(-1, 12)[:, root], bass[1:][rel], *ext])
        y = pitch[a:b, rel]
        extra = np.r_[y.mean(axis=0), y.max(axis=0)]
        events.append((a, b, x, extra))
    counts = measure(truth, prediction)
    for key, original in [("exact", "correct"), ("frames", "frames"), ("root", "root")]:
        if counts[key] != record["score"][original]:
            raise ValueError(f"{folder} failed to reproduce the original {key} count")
    return dict(name=folder.name, group=group, truth=truth, lv=prediction,
                pitch=pitch, events=events, record=record)


def fit(cases, group, hybrid):
    features, targets = [], []
    for c in cases:
        if c['group'] == group:
            continue
        for a, b, x, extra in c["events"]:
            target = Counter(c["truth"][a:b]).most_common(1)[0][0]
            if target and target//4096 == c["lv"][a]//4096 and target % 4096 in QUALITY:
                features.append(np.r_[x, extra] if hybrid else x)
                targets.append(target % 4096)
    return LogisticRegression(alpha=.25, max_iter=500).fit(features, targets)


def refine(c, model, hybrid):
    out = c["lv"].copy()
    if not c["events"]:
        return out
    features = [np.r_[x, extra] if hybrid else x for _, _, x, extra in c["events"]]
    proba = model.predict_proba(features)
    for (a, b, _, _), probs in zip(c["events"], proba):
        if probs.max() >= .5:
            out[a:b] = out[a]//4096*4096 + model.classes_[probs.argmax()]
    return out


def guarded_prediction(path, n):
    times = np.arange(n) * BASE["HOP"] / BASE["RATE"]
    out = np.zeros(n, dtype=int)
    for c in json.loads(path.read_text()):
        value = code(c["rawLabel"])
        if c["label"].endswith("5") and c["label"][:-1] in BASE["PITCHES"]:
            value = value//4096*4096 + FIFTH
        out[np.searchsorted(times,c["start"]):np.searchsorted(times,c["end"])] = value
    return out


def chordino_prediction(path, n):
    changes = json.loads(path.read_text())
    starts, labels = zip(*changes)
    indices = np.searchsorted(starts, np.arange(n)*DT, side="right")-1
    return np.where(indices >= 0, np.array([code(x) for x in labels])[indices], 0)


def evaluate(directory, expected):
    groups = {}
    for mode, prefix in [('clean', ''), ('mixed', 'mixed-'), ('spleeter', 'separated-'), ('demucs', 'demucs-')]:
        paths = sorted(p for split in ('test', 'development', 'extra')
                       for p in (directory/(prefix+split)).glob('*/result.json'))
        source = 'clean' if mode == 'clean' else 'mixed'
        groups[mode] = {p.parent.name: (p, directory/'pitch'/source/(p.parent.name+'.npy')) for p in paths}
    names = sorted(set.intersection(*[{k for k, (_, bp) in d.items() if bp.exists()} for d in groups.values()]))
    if len(names) != expected:
        raise ValueError(f'Expected {expected} matched tracks, found {len(names)}')
    report = {}
    tracks = {}
    reference = {}
    for mode, data in groups.items():
        cases = [read_case(*data[k]) for k in names]
        if mode == "clean":
            models = {(g, h): fit(cases, g, h) for g in (1, 2, 3) for h in (False, True)}
            labels, freq = np.unique(np.concatenate([c["truth"] for c in cases]), return_counts=True)
            vocabulary = {code(s["rawLabel"]) for s in BASE["MANIFEST"]["dictionary"]}
            vocabulary.update(i*4096 + FIFTH for i in range(12))
            report["unreachableFrames"] = int(freq[~np.isin(labels, list(vocabulary))].sum())
            report["distinctChords"] = int((labels>0).sum())
            freq = freq[labels > 0]
            report["chance"] = float(np.sum((freq/freq.sum())**2))
            report["alwaysMostCommon"] = float(freq.max()/freq.sum())
        totals = {}
        tracks[mode] = {}
        by_style = {}
        for case in cases:
            stem = case["name"]
            if mode == "clean":
                reference[stem] = case["truth"]
            elif not np.array_equal(reference[stem], case["truth"]):
                raise ValueError(f"Different annotation for {stem}")
            predictions = {"lv": case["lv"]}
            predictions["guarded"] = guarded_prediction(data[stem][0].with_name("guarded.json"), len(case["truth"]))
            tracks[mode][stem] = case["record"]["score"]["correct"]
            for method in ("lv","guarded"):
                if not set(np.unique(predictions[method])).issubset(vocabulary):
                    raise ValueError(f"{method} returned an out-of-vocabulary label for {stem}")
            if mode in ("mixed", "clean"):
                predictions["basicPitch"] = pitch_chords(case["pitch"])
                host = directory/"chordino"/mode/(stem+".json")
                predictions["chordino"] = chordino_prediction(host, len(case["truth"]))
            for h, name in [(False, 'logistic'), (True, 'fusion')]:
                predictions[name] = refine(case, models[case['group'], h], h)
            for name, result in predictions.items():
                counts = measure(case["truth"], result)
                totals.setdefault(name, Counter()).update(counts)
                if name == "lv":
                    style = stem.split("_")[1].split("-")[0][:-1]
                    by_style.setdefault(style, Counter()).update(counts)
        totals['byStyle'] = by_style
        records = [c["record"] for c in cases]
        if "quality" in records[0]:
            totals['separator'] = {key: statistics.median(r["quality"][key]["siSdrDb"] for r in records)
                                   for key in ("voiceAfter", "guitarAfter")}
            totals['separator']['medianSeconds'] = statistics.median(r["seconds"] for r in records)
        report[mode] = totals
        if mode == 'demucs':
            for other in ['mixed', 'spleeter']:
                delta = np.array([tracks[mode][k]-tracks[other][k] for k in names])
                totals["vs"+other] = dict(better=int((delta>0).sum()), worse=int((delta<0).sum()),
                                          tie=int((delta==0).sum()))
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--expected", type=int, default=177)
    args = parser.parse_args()
    print(json.dumps(evaluate(args.cache, args.expected), indent=2))
