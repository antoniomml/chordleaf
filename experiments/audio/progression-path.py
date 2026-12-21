"""Compare frame decoding with an eight-candidate Viterbi path on Billboard."""
import json
from pathlib import Path
import runpy
import sys
import time

import numpy as np
from threadpoolctl import threadpool_limits
import torch

from complex_bank import MASKS

lib = runpy.run_path(str(Path(__file__).with_name("train-complex.py")))
K = len(MASKS)
bank = Path("artifacts/complex")


def transitions(rows):
    # Estimate next quality and change in root. Shrink toward independent
    # chord frequencies, so that sparse progressions remain possible.
    counts = np.zeros((K, 12, K))
    for row in rows:
        if row["split"] != "train":
            continue
        seq = row["intervals"]
        for left, right in zip(seq, seq[1:]):
            if right[0] - left[1] > .001 or left[4] not in MASKS or right[4] not in MASKS:
                continue
            counts[MASKS.index(left[4]), (right[3]-left[3]) % 12, MASKS.index(right[4])] += 1
    prior = counts.sum((0, 1)) + 1
    prior /= 12 * prior.sum()
    conditional = (counts + 250 * prior) / (counts.sum((1, 2), keepdims=True) + 250)
    return np.log(conditional / prior).clip(-3, 3)


def path(candidates, values, movement, weight):
    left, right = candidates[:-1, :, None], candidates[1:, None, :]
    jump = (right // K - left // K) % 12
    bonus = np.where(left == right, 2.5, weight * movement[left % K, jump, right % K])
    back = np.empty_like(candidates)
    scores = values[0]
    for i, t in enumerate(bonus, 1):
        options = scores[:, None] + t
        back[i] = options.argmax(0)
        scores = values[i] + options.max(0)
    winner = scores.argmax()
    result = np.empty(len(values), dtype=int)
    for i in range(len(values)-1, -1, -1):
        result[i] = candidates[i, winner]
        if i:
            winner = back[i, winner]
    return result


@torch.no_grad()
def measure(folder, split):
    rows = [r for r in json.loads((bank/"bank.json").read_text()) if r["source"] == "billboard"]
    movement = transitions(rows)
    model = lib["Complex"]().eval()
    params = json.loads((Path(__file__).parent/"models/complex/complex.json").read_text())
    layers = [m for m in model.layers if isinstance(m, torch.nn.Linear)]
    for m, layer in zip(layers, params["layers"], strict=True):
        m.weight.copy_(torch.tensor(layer["w"]))
        m.bias.copy_(torch.tensor(layer["b"]))
    temporal = lib["load_prior"]()
    scores = []
    elapsed = 0
    for row in rows:
        if row["split"] != split:
            continue
        data = np.load(bank/"paired"/f"{row['id']}.npy")
        short, long, song = lib["profiles"](data[:, 1:], np.arange(0, len(data), 5))
        x = np.c_[short[:, 12:], song[:, 12:]]
        logits = temporal(*lib["previous"]["encode"](x))
        q, b = model(torch.tensor(np.c_[short, long, song, logits.softmax(1).numpy()], dtype=torch.float32))
        low = b.argmax(2).numpy()
        baseline = q.argmax(1).numpy()
        start = time.perf_counter()
        values, candidates = q.topk(8)
        sequence = path(candidates.numpy(), values.numpy(), movement, .65)
        elapsed += time.perf_counter() - start
        smooth = path(candidates.numpy(), values.numpy(), movement, 0)
        # Read annotated limits only after decoding the full track.
        y = np.full((len(q), 3), -1)
        for t0, t1, _, root, mask, bass in row["intervals"]:
            a, z = np.searchsorted(data[::5, 0], [t0, t1])
            y[a:z] = root, mask, bass
        valid = y[:, 0] >= 0
        masks = [valid, np.isin(y[:, 1], MASKS[:2]), np.isin(y[:, 1], MASKS[2:5]),
                 np.isin(y[:, 1], MASKS[5:9]),
                 (y[:, 2] > 0) & ((y[:, 1] >> y[:, 2].clip(min=0)) & 1).astype(bool)]
        result = [[int(g.sum())] for g in masks]
        for pred in (baseline, smooth, sequence):
            root = pred // K
            notes = (root == y[:, 0]) & (np.array(MASKS)[pred % K] == y[:, 1])
            full = notes & (low[np.arange(len(y)), root] == y[:, 2])
            for group, stats in zip(masks, result):
                stats.extend([int((group & h).sum()) for h in (notes, full)])
        scores.append(result)
    totals = np.array(scores).sum(0)
    assert totals[0, :3].tolist() == ([56029, 31370, 30568] if split == "dev" else [66620, 31610, 30063])
    print("n, frame, smooth, path (without/with bass)", totals, sep="\n")
    delta = np.array(scores)[:, 0, 6] - np.array(scores)[:, 0, 2]
    print("wins, losses, ms", sum(delta > 0), sum(delta < 0), elapsed*1000/len(scores))
    with (folder/f"path-{split}.json").open("x") as f:
        json.dump(dict(totals=totals.tolist(), tracks=scores, seconds=elapsed), f)


if __name__ == "__main__":
    torch.set_num_threads(1)
    with threadpool_limits(limits=1):
        measure(Path(sys.argv[1]), sys.argv[2])
