"""Fit matched pitch networks, varying only availability of harmonic features."""
import json
from pathlib import Path
import sys

import numpy as np
import torch
from torch import nn


def fit(data, width, path):
    torch.manual_seed(224)
    model = nn.Sequential(nn.Linear(width,12),nn.ReLU(),nn.Linear(12,8),nn.ReLU(),nn.Linear(8,2))
    opt = torch.optim.AdamW(model.parameters(),lr=.004)
    sampler = torch.Generator().manual_seed(411)
    for _ in range(24):
        for batch in torch.randperm(len(data),generator=sampler).split(128):
            x = data[batch]
            notes, bass = model(x[:,:,:width]).unbind(-1)
            loss = nn.functional.binary_cross_entropy_with_logits(notes,x[:,:,-2])
            loss = loss + nn.functional.cross_entropy(bass,x[:,:,-1].argmax(1))
            opt.zero_grad()
            loss.backward()
            opt.step()
    layers = [dict(w=m.weight.detach().double().numpy().round(7).tolist(),
                   b=m.bias.detach().double().numpy().round(7).tolist())
              for m in model if isinstance(m,nn.Linear)]
    with path.open("x") as f:
        json.dump(layers,f,separators=(",",":"))


def main(folder):
    torch.set_num_threads(1)
    def load(file,width):
        x=np.fromfile(file,"<f4").reshape(16384,12,width+2)
        assert np.isfinite(x).all() and (x[:,:,-1].sum(1)==1).all()
        return torch.from_numpy(x)

    augmented = load(folder/"train.f32",56)
    old = load("artifacts/temporal/train.f32",48)
    assert torch.equal(augmented[:,:,:48],old[:,:,:48])
    assert torch.equal(augmented[:,:,-2:],old[:,:,-2:])
    piano = load(folder/"piano-train.f32",56)
    both = torch.cat((augmented,piano))
    fit(both,56,folder/"harmonic.json")
    fit(both,48,folder/"matched.json")
    fit(piano,56,folder/"specialist.json")


if __name__=="__main__":
    main(Path(sys.argv[1]))
