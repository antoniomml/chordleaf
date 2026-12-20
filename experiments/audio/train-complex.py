"""Fit a transposition-equivariant chord-quality and bass network. CPU only."""
import argparse
import json
from pathlib import Path
import runpy

import numpy as np
from threadpoolctl import threadpool_limits
import torch
from torch import nn
import torch.nn.functional as F

from complex_bank import MASKS, QUALITIES, bb

previous=runpy.run_path(str(Path(__file__).with_name("train-progressions.py")))
K=len(MASKS)
rotations = torch.tensor(bb["rotations"])


def profiles(paired, centers):
    x=bb["normalize"](paired.reshape(-1,2,12).astype(float)).reshape(-1,24)
    sums=np.vstack((np.zeros(24),x.cumsum(axis=0)))
    def window(a,b):
        values=sums[np.minimum(centers+b,len(x))]-sums[np.maximum(centers-a,0)]
        return bb["normalize"](values.reshape(-1,2,12)).reshape(-1,24)
    return window(7,8), window(26,27), window(len(x),len(x))


def load_prior():
    net=previous["Progressions"]()
    weights=json.loads(Path(__file__).with_name("progressions.json").read_text())["weights"]
    net.load_state_dict({k:torch.tensor(w) for k,w in weights.items()})
    return net.eval()


@torch.no_grad()
def prepare(out, split, tracks):
    prior=load_prior()
    items=[]
    for r in tracks:
        if r["split"]!=split:
            continue
        data=np.load(out/"paired"/f"{r['id']}.npy")
        centers=np.arange(0,len(data),5)
        short,long,song=profiles(data[:,1:],centers)
        x=np.c_[short[:,12:],song[:,12:]]
        logits=prior(*previous["encode"](x))
        truth=np.full((len(x),3),-1,dtype=int)
        for start,end,_,root,mask,bass in r["intervals"]:
            a,b=np.searchsorted(data[::5,0],[start,end])
            truth[a:b]=[root,mask,bass]
        idx=np.flatnonzero(truth[:,0]>=0)
        if split=="train":
            idx=idx[::4]
        features=np.c_[short,long,song,logits.softmax(1).numpy()]
        items.append((features[idx],truth[idx],np.full(len(idx),r["id"])))
    x,y,ids=[np.concatenate(col) for col in zip(*items)]
    return torch.tensor(x,dtype=torch.float32),torch.tensor(y),ids


class Complex(nn.Module):
    def __init__(self):
        super().__init__()
        self.layers=nn.Sequential(nn.Linear(96,48),nn.ReLU(),nn.Dropout(.1),
                                  nn.Linear(48,32),nn.ReLU(),nn.Linear(32,K+12))

    def forward(self,x):
        # C, C#, ... B each get the same eight relative pitch profiles.
        rotated=x.view(-1,8,12)[:,:,rotations].transpose(1,2).reshape(-1,12,96)
        z=self.layers(rotated)
        return z[:,:,:K].flatten(1),z[:,:,K:]


@torch.no_grad()
def predictions(model,x):
    model.eval()
    result=[]
    for batch in x.split(1024):
        q,b=model(batch)
        pred=q.argmax(1)
        root=pred//K
        bass=b[torch.arange(len(batch)),root].argmax(1)
        result.append(torch.stack([root,torch.tensor(MASKS)[pred%K],bass],1))
    return torch.cat(result)


def report(model, dataset, dest):
    x,y,ids=dataset
    old=x[:,72:].argmax(1)
    base=torch.stack([old%12,torch.tensor(MASKS[:2])[old//12],torch.zeros_like(old)],1)
    new=predictions(model,x)
    groups={"all":torch.ones(len(y),dtype=torch.bool),
            "simple":torch.isin(y[:,1],torch.tensor(MASKS[:2])),
            "seventh":torch.isin(y[:,1],torch.tensor(MASKS[2:5])),
            "sus":torch.isin(y[:,1],torch.tensor(MASKS[5:9])),
            "inverted":y[:,2]!=0}
    groups["complex"]=~groups["simple"] | groups["inverted"]
    stats={}
    for name,g in groups.items():
        stats[name]={"n":int(g.sum())}
        for tag,p in [("prior",base),("net",new)]:
            match=(p==y)
            stats[name][tag]=[int((g & match[:,:i].all(1)).sum()) for i in [1,2,3]]
    wins=[int(((new[idx]==y[idx]).all(1)).sum()-((base[idx]==y[idx]).all(1)).sum())
          for idx in (ids==i for i in np.unique(ids))]
    stats["wins"]=sum(i>0 for i in wins)
    stats["losses"]=sum(i<0 for i in wins)
    dest.write_text(json.dumps(stats,indent=2))
    print(stats,flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out",type=Path)
    parser.add_argument("--test",action="store_true")
    parser.add_argument("--balanced", action="store_true")
    args=parser.parse_args()
    out=args.out
    rows=json.loads((out/"bank.json").read_text())
    torch.manual_seed(47)
    torch.set_num_threads(1)
    net=Complex()
    data_dir=out
    if args.balanced:
        out=out/"balanced"
        out.mkdir(exist_ok=True)
    checkpoint=out/"complex.pt"
    if args.test:
        net.load_state_dict(torch.load(checkpoint,weights_only=True))
        report(net,prepare(data_dir,"test",rows),out/"test.json")
        return
    x,y,_=prepare(data_dir,"train",rows)
    dev=prepare(data_dir,"dev",rows)
    print("training frames",len(y),flush=True)
    opt=torch.optim.AdamW(net.parameters(),lr=.004)
    q=torch.tensor([MASKS.index(m) if m in MASKS else -1 for m in y[:,1].tolist()])
    valid=torch.where(q>=0)[0]
    target=y[:,0]*K+q
    print("supported",len(valid),flush=True)
    weights=torch.ones(K)
    bass_weights=torch.ones(12)
    if args.balanced:
        counts=torch.bincount(q[valid],minlength=K).float().clamp(min=1)
        weights=(counts.max()/counts).pow(.28).clamp(max=4)
        bass_weights[1:]=3
    best=-1
    for epoch in range(18):
        net.train()
        for i in valid[torch.randperm(len(valid))].split(768):
            quality,bass=net(x[i])
            loss=F.cross_entropy(quality,target[i],weight=weights.repeat(12))+.65*F.cross_entropy(
                bass[torch.arange(len(i)),y[i,0]],y[i,2],weight=bass_weights)
            opt.zero_grad()
            loss.backward()
            opt.step()
        pred=predictions(net,dev[0])
        score=int((pred==dev[1]).all(1).sum())
        print(epoch+1,score,len(pred),flush=True)
        if score>best:
            best=score
            torch.save(net.state_dict(),checkpoint)
            layers=[dict(w=m.weight.detach().double().numpy().round(7).tolist(),
                         b=m.bias.detach().double().numpy().round(7).tolist())
                    for m in net.layers if isinstance(m,nn.Linear)]
            (out/"complex.json").write_text(json.dumps(dict(qualities=QUALITIES,masks=MASKS,layers=layers)))
    net.load_state_dict(torch.load(checkpoint,weights_only=True))
    report(net,dev,out/"dev.json")


if __name__=="__main__":
    with threadpool_limits(limits=1):
        main()
