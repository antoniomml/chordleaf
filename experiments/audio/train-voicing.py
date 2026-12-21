"""Prepare disjoint Billboard scores or fit a small pitch and bass classifier."""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from complex_bank import bb


def prepare(out):
    index = json.loads(Path("artifacts/bands/tracks.json").read_text())
    bb["partition"](index)
    splits = {int(r["id"]): r["split"] for r in index}
    for key in ("artist", "title"):
        assigned = {}
        for r in index:
            name = bb["clean"](r[key])
            assert assigned.setdefault(name, r["split"]) == r["split"]
    rows = json.loads(Path("artifacts/complex/bank.json").read_text())
    scores = {"train": [], "dev": [], "test": []}
    seen = set()
    for r in rows:
        if r["source"] != "billboard":
            continue
        assert r["id"] not in seen and splits[r["id"]] == r["split"]
        seen.add(r["id"])
        # Keep playable chords with a chord-tone bass. No timing or vocals.
        seq = [[root, mask, bass] for _, _, _, root, mask, bass in r["intervals"]
               if mask & (1 << bass) and mask.bit_count() >= 2]
        if not seq:
            assert r["id"] in (634, 1106)
            continue
        scores[r["split"]].append(seq)
    assert list(map(len, scores.values())) == [602, 62, 72]
    out.mkdir(exist_ok=True, parents=True)
    with (out / "splits.json").open("x") as f:
        json.dump(scores, f)


def fit(out, register=False, temporal=False, aggregate=False):
    torch.set_num_threads(1)
    torch.manual_seed(117)
    count, width, hidden, middle = (32768, 40, 12, 8) if register else (16384, 33, 24, 12)
    if temporal:
        count, width, hidden, middle = 16384, 48, 12, 8
    data = torch.from_numpy(np.fromfile(out / "train.f32", "<f4").reshape(count, 12, width+2))
    assert torch.isfinite(data).all() and (data[:, :, -1].sum(1) == 1).all()
    if aggregate:
        assert temporal
        data = torch.cat((data[:, :, :40], data[:, :, -2:]), dim=-1)
        width = 40
    net = nn.Sequential(nn.Linear(width, hidden), nn.ReLU(), nn.Linear(hidden, middle),
                        nn.ReLU(), nn.Linear(middle, 2))
    opt = torch.optim.AdamW(net.parameters(), lr=0.004)
    for epoch in range(24):
        for batch in torch.randperm(len(data)).split(128):
            x = data[batch]
            notes, low = net(x[:, :, :-2]).unbind(-1)
            loss = nn.functional.binary_cross_entropy_with_logits(notes, x[:, :, -2])
            loss += nn.functional.cross_entropy(low, x[:, :, -1].argmax(1))
            opt.zero_grad()
            loss.backward()
            opt.step()
    layers = [dict(w=m.weight.detach().double().numpy().round(7).tolist(),
                   b=m.bias.detach().double().numpy().round(7).tolist())
              for m in net if isinstance(m, nn.Linear)]
    with (out / ("aggregate.json" if aggregate else "voicing.json")).open("x") as f:
        json.dump(layers, f, separators=(",", ":"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--prepare", action="store_true")
    parser.add_argument('--register', action='store_true')
    parser.add_argument("--temporal", action="store_true")
    parser.add_argument("--aggregate", action="store_true")
    args = parser.parse_args()
    if args.prepare:
        prepare(args.folder)
    else:
        fit(args.folder, args.register, args.temporal, args.aggregate)
