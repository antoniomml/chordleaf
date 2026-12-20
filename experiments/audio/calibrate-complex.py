"""Cross-fit a browser adapter by composition. Use only original recordings for fitting."""
from collections import Counter, defaultdict
from pathlib import Path
import json
import runpy
import sys

import numpy as np
from sklearn.model_selection import GroupKFold
import torch
from torch import nn
from torch.nn import functional as F

from complex_bank import MASKS, QUALITIES, parse

step=512/22050
K=len(MASKS)
ORIGINAL={"test","extra","development","external","test-aam","train-aam","test-control"}


def composition(row):
    name=Path(row["signal"]).name
    if row["group"]=="external":
        return name.rsplit("_",1)[0]
    if name.isdigit():
        return "aam"+name
    return name.split("_")[1].split("-")[0]


def extract(row,net,tools):
    y=tools["target"](row)
    base=tools["compare"](row,net,y)[0]
    signal=Path(row["signal"])
    data=np.fromfile(signal/"heads.f32","<f4")
    n=len(data)//100
    heads=np.concatenate([data[n*a:n*b].reshape(n,b-a) for a,b in
                          [(0,73),(73,86),(86,90),(90,94),(94,97),(97,100)]],axis=1)
    chroma=np.fromfile(signal/"chroma.f32","<f4").reshape(-1,12)
    examples=[]
    freq=Counter(e["label"] for e in row["events"] if e["label"]!="N")
    total=max(1,sum(freq.values()))
    proportions=Counter()
    for e in row["events"]:
        a=int(np.ceil(e["start"]/step))
        if a<len(base) and base[a,0]>=0:
            proportions[base[a,1]]+=1
    for e in row["events"]:
        a,b=[int(np.ceil(e[k]/step)) for k in ("start","end")]
        if b-a<15 or a>=len(base) or base[a,0]<0 or e.get("recovered"):
            continue
        root,mask,bass=base[a]
        idx=(np.arange(12)+root)%12
        span=heads[a:b]
        if not len(span):
            continue
        h=span.mean(0)
        x=[e.get("confidence",0),int(bool(e.get("review"))),min(5,e["end"]-e["start"]),
           np.log1p(freq[e["label"]]),freq[e["label"]]/total]
        x.extend(proportions[m]/total for m in MASKS)
        x.extend(int(m==mask) for m in MASKS)
        x.extend(int(i==bass) for i in range(12))
        x.extend(h[1:73].reshape(6,12)[:,idx].flatten())
        x.extend(h[74:86][idx])
        x.extend(h[86:])
        x.extend(chroma[a:b].mean(0)[idx])
        x.extend(np.quantile(chroma[a:b],.2,axis=0)[idx])
        for predictions in net["predictions"]:
            votes=predictions[(a+9)//10:(b+9)//10]
            matches=[p for p in votes if p[0]==root]
            x.extend(sum(p[3] for p in matches if p[1]==m)/max(1,len(votes)) for m in MASKS)
            x.extend(sum(p[2]==j for p in matches)/max(1,len(votes)) for j in range(12))
        ref=y[a:b]
        ref=ref[ref[:,0]>=0]
        q=l=-1
        if len(ref):
            (r,m,d),count=Counter(map(tuple,ref)).most_common(1)[0]
            if count>len(ref)/2 and r==root:
                q=MASKS.index(m) if m in MASKS else K
                l=int(d)
        examples.append((a,b,x,q,l))
    return y,base,examples


def model_fit(examples,width):
    torch.manual_seed(2026)
    x=torch.tensor(np.array([e[2][:width] for e in examples]),dtype=torch.float32)
    y=torch.tensor([e[3:] for e in examples])
    net=nn.Sequential(nn.Linear(width,64),nn.ReLU(),nn.Dropout(.18),
                      nn.Linear(64,48),nn.ReLU(),nn.Linear(48,K+1+12))
    opt=torch.optim.AdamW(net.parameters(),lr=.004)
    for _ in range(32):
        for i in torch.randperm(len(x)).split(128):
            z=net(x[i])
            loss=F.cross_entropy(z[:,:K+1],y[i,0])+F.cross_entropy(z[:,K+1:],y[i,1])
            opt.zero_grad()
            loss.backward()
            opt.step()
    return net.eval()


@torch.no_grad()
def apply(net,sample):
    y,base,examples=sample
    result=base.copy()
    if not examples:
        return result
    width=net[0].in_features
    scores=net(torch.tensor(np.array([e[2][:width] for e in examples]),dtype=torch.float32))
    quality=scores[:,:K+1].softmax(1).numpy()
    low=scores[:,K+1:].softmax(1).numpy()
    for (a,b,*_),q,d in zip(examples,quality,low,strict=True):
        m=q.argmax()
        if m<K and q[m]>.6:
            result[a:b,1]=MASKS[m]
        if d.max()>.7:
            result[a:b,2]=d.argmax()
    return result


def weights(net):
    return [dict(w=m.weight.detach().double().numpy().round(7).tolist(),
                 b=m.bias.detach().double().numpy().round(7).tolist())
            for m in net if isinstance(m,nn.Linear)]


def save_bundle(path,rows,samples):
    # Store only derived public-corpus numbers. No file paths or audio.
    data={}
    metadata=[]
    for row,(y,base,examples) in zip(rows,samples,strict=True):
        if row["group"]=="open":
            continue
        i=len(metadata)
        metadata.append(dict(signal=Path(row["signal"]).name,group=row["group"]))
        data[f"r{i}"]=np.column_stack([y,base]).astype("<i2")
        data[f"i{i}"]=np.asarray([[a,b,q,l] for a,b,x,q,l in examples],dtype="<i4")
        data[f"x{i}"]=np.asarray([x for a,b,x,q,l in examples],dtype="<f4")
    np.savez_compressed(path,meta=json.dumps(metadata),**data)


def load_bundle(path):
    samples=[]
    with np.load(path,allow_pickle=False) as data:
        rows=json.loads(data["meta"].item())
        for i in range(len(rows)):
            values=data[f"r{i}"].astype(int)
            examples=[(int(a),int(b),x,int(q),int(l)) for (a,b,q,l),x in
                      zip(data[f"i{i}"],data[f"x{i}"],strict=True)]
            samples.append((values[:,:3],values[:,3:],examples))
    return rows,samples


def load_inputs(out):
    if sys.argv[2].endswith(".npz"):
        return load_bundle(sys.argv[2])
    tools=runpy.run_path(str(Path(__file__).with_name("score-complex.py")))
    rows=tools["recordings"]
    samples=[]
    for i,(r,n) in enumerate(zip(rows,tools["network"],strict=True)):
        assert r["signal"]==n["signal"]
        samples.append(extract(r,n,tools))
        if i%200==0:
            print(i,flush=True)
    if "--bundle" in sys.argv:
        save_bundle(out/"portable"/"features.npz",rows,samples)
    return rows,samples


def main():
    torch.set_num_threads(1)
    out=Path(sys.argv[1])
    (out/"portable").mkdir(exist_ok=True,parents=True)
    rows,samples=load_inputs(out)
    originals=[i for i,r in enumerate(rows) if r["group"] in ORIGINAL]
    groups=[composition(rows[i]) for i in originals]
    width=len(samples[originals[0]][2][0][2])
    def fit(indices):
        points=[e for i in indices for e in samples[i][2] if e[3]>=0]
        return [model_fit(points,d) for d in (width-2*(K+12),width)]
    stats=defaultdict(Counter)
    details=[]
    folds=[]
    parity=[]
    # Only the chord vocabulary is exported. There are no timings or track IDs.
    suffixes={e["rawLabel"].split("/")[0].split(":")[1] for r in rows for e in r.get("events",[])
              if ":" in e["rawLabel"]}
    vocabulary=dict(qualities=QUALITIES, masks=MASKS,
                    lookup={s:parse("C:"+s)[1] for s in sorted(suffixes)})
    if not suffixes:
        vocabulary["lookup"]=json.loads((Path(__file__).parent/"models"/"complex"/"adapter.json").read_text())["lookup"]
    def evaluate(i,nets):
        row=rows[i]
        key=row["group"]
        y,base,_=samples[i]
        valid=y[:,0]>=0
        if not valid.any():
            return
        predictions=[base]+[apply(net,samples[i]) for net in nets]
        parity.append(dict(index=i,fold=len(folds)-1,results=[
            [a,*predictions[1][a].tolist()] for a,*_ in samples[i][2]]))
        names=["base","adapter","joint"]
        groups=[]
        if key=="open":
            groups.append(("open",valid))
        if key in ("test","extra","development","external"):
            label="piano" if key=="external" else "guitar"
            groups.extend([(label,valid),("recorded",valid),("seventh",valid & np.isin(y[:,1],MASKS[2:5])),
                           ("sus",valid & np.isin(y[:,1],MASKS[5:9])),("nonRoot",valid & (y[:,2]!=0)),
                           ("complex",valid & ((y[:,2]!=0)|~np.isin(y[:,1],MASKS[:2])))])
        if key!="open" and not key.startswith("train-") and "development" not in key:
            groups.append(("benchmark",valid))
        for group,mask in groups:
            c=Counter(n=int(mask.sum()))
            for name,p in zip(names,predictions,strict=True):
                ok=mask & (p[:,0]==y[:,0])
                if key=="open":
                    ok &= (((p[:,1]>>3)&3)==((y[:,1]>>3)&3)) & ((p[:,1]&128)!=0)
                else:
                    ok &= p[:,1]==y[:,1]
                c[name]=int(ok.sum())
                c[name+"Bass"]=int((ok & (p[:,2]==y[:,2])).sum())
            stats[group].update(c)
            if group=="benchmark":
                details.append(dict(id=composition(row),**c))
    for train,test in GroupKFold(5).split(originals,groups=groups):
        held={groups[i] for i in test}
        assert held.isdisjoint(groups[i] for i in train)
        nets=fit([originals[i] for i in train])
        folds.append(weights(nets[0]))
        for i,r in enumerate(rows):
            if r["group"]!="open" and composition(r) in held:
                evaluate(i,nets)
    assert len(details)==724
    nets=fit(originals)
    folds.append(weights(nets[0]))
    for i,r in enumerate(rows):
        if r["group"]=="open":
            evaluate(i,nets)
    for key,c in stats.items():
        print(key,c["n"],*(round(c[name+s]*100/c["n"],3)
            for s in ("","Bass") for name in ("base","adapter","joint")))
    (out/"calibration.json").write_text(json.dumps(dict(stats=stats,details=details),indent=2))
    (out/"parity.json").write_text(json.dumps(dict(**vocabulary,folds=folds,rows=parity)))
    for name,net in zip(("adapter","joint"),nets):
        (out/(name+".json")).write_text(json.dumps(dict(**vocabulary,layers=weights(net))))


if __name__=="__main__":
    main()
