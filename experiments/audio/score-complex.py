"""Score JS networks against the complete detector, with and without bass."""
from collections import Counter, defaultdict
import csv
import json
from pathlib import Path
import re
import sys
import numpy as np

from complex_bank import MASKS, parse

step=512/22050
folder,index=map(Path,sys.argv[1:3])
read=lambda path:json.loads(path.read_text())
recordings=read(index)
network=read(folder/"browser.json")
real={r["id"]:r["intervals"] for r in read(folder/"bank.json") if r["split"]=="transfer"}
manual=defaultdict(list)
with Path(__file__).with_name("open-passages.tsv").open() as stream:
    for r in csv.DictReader(stream,delimiter="\t"):
        label=r["triad"]
        label=label[:-1]+":min" if label.endswith("m") else label+":maj"
        manual[r["sha256"]].append([float(r["start"]),float(r["end"]),label,*parse(label)])


def target(row):
    y=np.full((int(np.ceil(row["duration"]/step)),3),-1)
    if row["group"]=="open":
        intervals=manual[row["sha"]]
    else:
        path=Path(row["signal"])
        if path.name in real:
            intervals=real[path.name]
        else:
            intervals=[(e["time"],e["time"]+e["duration"],e["value"],*parse(e["value"]))
                       for e in read(path/"result.json")["events"]]
    for a,b,_,root,mask,bass in intervals:
        y[max(0,int(np.ceil(a/step))):int(np.ceil(b/step))]=root,mask,bass
    return y


def compare(row,net,y):
    base=np.full_like(y,-1)
    direct=[np.repeat(np.array(p)[:,:3].astype(int),10,axis=0)[:len(y)] for p in net["predictions"]]
    guarded=[np.full_like(y,-1) for _ in direct]
    for e in row["events"]:
        a,b=[int(np.ceil(e[k]/step)) for k in ("start","end")]
        label=e["label"]
        if label=="N":
            continue
        raw=label[:-1]+":(1,5)" if re.fullmatch(r"[A-G][b#]?5",label) else e["rawLabel"]
        root,mask,bass=parse(raw)
        base[a:b]=root,mask,bass
        for g,p in zip(guarded,net["predictions"],strict=True):
            g[a:b]=base[a:b]
            if (not e.get("review") or e.get("recovered") or e.get("secondListen")
                    or not re.fullmatch(r"[A-G][b#]?m?",label)):
                continue
            votes=p[(a+9)//10:(b+9)//10]
            if len(votes)<3:
                continue
            counts=Counter(tuple(c[:3]) for c in votes if c[3]>=.5)
            if not counts:
                continue
            winner,n=counts.most_common(1)[0]
            if (n>=.7*len(votes) and winner[0]==root and
                    (winner[1] in MASKS[2:9] or (winner[1]==mask and winner[2]!=0))):
                g[a:b]=winner
    return [base,*direct,*guarded]


def measure(y,preds,valid,triads=False):
    c=Counter(n=int(valid.sum()),tracks=1)
    for name,p in zip(("base","neural","balanced","guard","guardBalanced"),preds,strict=True):
        if triads:
            third=lambda q:(q[:,1]>>3)&3
            ok=valid & (p[:,0]==y[:,0]) & (third(p)==third(y)) & ((p[:,1]&128)!=0)
        else:
            ok=valid & (p[:,0]==y[:,0]) & (p[:,1]==y[:,1])
        c[name]=int(ok.sum())
        c[name+"Bass"]=int((ok & (p[:,2]==y[:,2])).sum())
    return c


if __name__=="__main__":
    totals=defaultdict(Counter)
    for row,net in zip(recordings,network,strict=True):
        assert row["signal"]==net["signal"]
        key=row["group"]
        y=target(row)
        valid=y[:,0]>=0
        if not valid.any():
            continue
        predictions=compare(row,net,y)
        result=measure(y,predictions,valid,key=="open")
        if key=="open":
            totals["open"].update(result)
            continue
        if key in ("development","extra","test","external"):
            group="piano" if key=="external" else "guitar"
            totals[group].update(result)
            masks={"seventh":np.isin(y[:,1],MASKS[2:5]),"sus":np.isin(y[:,1],MASKS[5:9]),
                   "nonRoot":y[:,2]!=0,"complex":(y[:,2]!=0)|~np.isin(y[:,1],MASKS[:2])}
            for name,subset in masks.items():
                totals[group+"-"+name].update(measure(y,predictions,valid & subset))
        if "development" not in key and not key.startswith("train-"):
            totals["benchmark"].update(result)
            totals["benchmark"]["ms"]+=net["prepare"]+net["times"][0]
            if key in ("test","extra","external"):
                totals["real"].update(result)
    
    print("group tracks frames | base neural balanced guard guardBalanced | same including bass")
    for key,c in totals.items():
        if c["n"]:
            print(key,c["tracks"],c["n"],*(round(100*c[k+s]/c["n"],3)
                for s in ("","Bass") for k in ("base","neural","balanced","guard","guardBalanced")))
    (folder/"transfer.json").write_text(json.dumps(totals,indent=2))
