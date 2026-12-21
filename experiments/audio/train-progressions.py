"""Train a temporal classifier on whole Billboard tracks. Run from repository root."""
import argparse
import json
from pathlib import Path
import runpy

import numpy as np
from threadpoolctl import threadpool_limits
import torch
from torch import nn
import torch.nn.functional as F

bb = runpy.run_path(str(Path(__file__).with_name("train-billboard.py")))
layers = json.loads(Path("src/browser-audio/billboard.json").read_text())
DILATIONS = (1, 4, 16, 64, 256)


def encode(x):
    rotated = bb["rotated"](x).astype("f")
    h = rotated
    for i, layer in enumerate(layers):
        h = h @ np.asarray(layer["weights"], "f").T + np.asarray(layer["bias"], "f")
        if not i:
            h = np.maximum(0, h)
    logits = h[:, :, 1:] - h[:, :, :1]
    probabilities = np.exp(logits - logits.max(axis=(1, 2), keepdims=True))
    probabilities /= probabilities.sum(axis=(1, 2), keepdims=True)
    evidence = probabilities[:, bb["rotations"]].reshape(len(x), 12, 24)
    return torch.from_numpy(np.concatenate([rotated, evidence], -1)), torch.from_numpy(logits)


class Progressions(nn.Module):
    """Residual temporal convolutions shared by all roots, with song-level pooling."""
    def __init__(self):
        super().__init__()
        self.input = nn.Linear(48, 16)
        self.blocks = nn.ModuleList(nn.Linear(48, 16) for _ in DILATIONS)
        self.output = nn.Linear(32, 2)

    def forward(self, features, baseline):
        h = F.relu(self.input(features))
        for d, block in zip(DILATIONS, self.blocks, strict=True):
            pad = F.pad(h, (0, 0, 0, 0, d, d))
            window = torch.cat([pad[:-2*d], h, pad[2*d:]], -1)
            h = h + F.dropout(F.relu(block(window)), 0.1, self.training)
        context = h.mean(0, keepdim=True).expand_as(h)
        scores = baseline + self.output(torch.cat([h, context], -1))
        return scores.transpose(1, 2).reshape(-1, 24)


def prepare(args):
    rows = json.loads((args.data / "tracks.json").read_text())
    bb["partition"](rows)
    for field in ("artist", "title"):
        assignment = {}
        for r in rows:
            key = bb["clean"](r[field])
            assert assignment.setdefault(key, r["split"]) == r["split"]
    groups = {"train": [], "dev": [], "test": []}
    for r in rows:
        if (r["split"] == "test") != args.test:
            continue
        x, y = bb["examples"](args.data, r)
        inputs = encode(x)
        groups[r["split"]].append((*inputs, torch.from_numpy(y.clip(min=-1)), r["id"]))
    return groups


@torch.no_grad()
def evaluate(model, tracks, dest):
    model.eval()
    stats = []
    rng = torch.Generator().manual_seed(7)
    for features, logits, y, idx in tracks:
        base = logits.transpose(1, 2).reshape(-1, 24).argmax(1)
        pred = model(features, logits).argmax(1)
        # Shuffle only at evaluation. Keep the same frames, song and labels.
        perm = torch.randperm(len(y), generator=rng)
        shuffled = model(features[perm], logits[perm]).argmax(1)
        stats.append([int(idx), int((y >= 0).sum()), int((base == y).sum()), int((pred == y).sum()),
                      int((shuffled == y[perm]).sum())])
    dest.write_text(json.dumps(stats))
    _, valid, before, after, unordered = np.array(stats).T
    print(len(stats), valid.sum(), before.sum(), after.sum(), "wins", (after > before).sum(),
          "losses", (after < before).sum(), "accuracy", before.sum()/valid.sum(),
          after.sum()/valid.sum(), "shuffled", unordered.sum()/valid.sum(), flush=True)
    return after.sum()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--test", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    torch.manual_seed(42)
    torch.set_num_threads(1)
    model = Progressions()
    groups = prepare(args)
    checkpoint = args.out / "progressions.pt"
    if args.test:
        model.load_state_dict(torch.load(checkpoint, weights_only=True))
        evaluate(model, groups["test"], args.out/"test.json")
        return
    opt = torch.optim.AdamW(model.parameters(), lr=0.003)
    best = -1
    for epoch in range(12):
        model.train()
        for i in torch.randperm(len(groups["train"])):
            features, logits, y, _ = groups["train"][i]
            if not (y >= 0).any():
                continue
            opt.zero_grad()
            loss = F.cross_entropy(model(features, logits), y, ignore_index=-1)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1)
            opt.step()
        print(epoch + 1, flush=True)
        result = evaluate(model, groups["dev"], args.out/"dev.json")
        if result > best:
            best = result
            torch.save(model.state_dict(), checkpoint)
            (args.out/"best.json").write_text((args.out/"dev.json").read_text())
            weights = {k: v.double().numpy().round(7).tolist() for k,v in model.state_dict().items()}
            (args.out/"progressions.json").write_text(json.dumps(dict(dilations=DILATIONS, weights=weights)))


if __name__ == "__main__":
    with threadpool_limits(limits=1):
        main()
