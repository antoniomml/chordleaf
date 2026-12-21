"""Paired interventions on new sequences. Deliberately keep both networks frozen."""
import json
from pathlib import Path
import runpy
import sys

import numpy as np

RATE = 22050
KINDS = ("passing", "held", "resolved", "sus")


def sequence(seed):
    rng = np.random.default_rng(seed)
    root = int(rng.integers(12))
    chords = []
    for i, mask in enumerate(rng.permutation([145,137,145,137,145,1169,2193,1161])):
        root = (root + int(rng.choice([2,3,5,7,9,10]))) % 12
        members = [d for d in range(1,12) if mask & (1<<d)]
        bass = int(rng.choice(members))
        chords.append((root,int(mask),bass,2 if i%2 else 5,int(rng.integers(4))))
    return chords


def render(bank, chords, pulse, kind):
    length = pulse*4
    audio = np.zeros(len(chords)*length)
    labels = []

    def key(midi, start, n, gain):
        assert 24 <= midi < 90
        a = bank[midi-24,:n]*gain
        a[-256:] *= np.linspace(1,0,256)
        audio[start:start+n] += a

    for j,(root,mask,bass,ornament,beat) in enumerate(chords):
        # The right hand is identical throughout a bass pair. Both treble
        # variants replace the third at attack and differ from pulse two.
        low = 29 + (root-29)%12
        third = 3 if mask&8 else 4
        for k in range(4):
            start = j*length + k*pulse
            change = kind=="held" or (kind=="passing" and beat==k)
            key(29+(low+(bass if change else 0)-29)%12,start,pulse,.92)
            play_sus = kind in ("sus","resolved") and mask in (137,145) and (k==0 or kind=="sus")
            for d in range(12):
                if mask & (1<<d):
                    pitch = ornament if d==third and play_sus else d
                    key(51+(root+pitch-51)%12,start,pulse,.7 if k%2 else .95)
        target = mask
        if kind=="sus" and mask in (137,145):
            target = 129 | (1<<ornament)
        labels.append([root,target,bass if kind=="held" else 0])
    return audio, labels


def build(folder):
    out = folder / "pairs"
    out.mkdir()
    rows = []
    for group in range(12):
        piano = "steinway" if group%2 else "yamaha"
        bank = np.fromfile(folder/"keys"/(piano+".f32"),"<f4").reshape(66,-1)
        chords = sequence(5200+group)
        pulse = [7350,8820,9922][group%3]
        variants = [render(bank, chords, pulse, kind) for kind in KINDS]
        gain = .9/max(max(abs(audio)) for audio,_ in variants)
        for kind,(audio,labels) in zip(KINDS,variants):
            name = f"pair-{group}-{kind}"
            rows.append(dict(group=group,key=name,samples=len(audio),length=pulse*4,
                             kind=kind,piano=piano,chords=chords,labels=labels))
            with (out/(name+".f32")).open("xb") as f:
                (audio*gain).astype("<f4").tofile(f)
    with (out/"references.json").open("x") as f:
        json.dump(rows,f)


def evaluate(folder):
    script = runpy.run_path(str(Path(__file__).with_name("score-contrast.py")))
    read = script["read"]
    out = folder / "pairs"
    rows = read(out/"decisions.json")
    refs = read(out/"references.json")
    assert len(rows)==len(refs)==48
    methods = ["base", *rows[0]["times"]]
    groups = {}
    for row,r in zip(rows,refs):
        assert row["id"] == r["key"]
        pred = script["predictions"](row,(r["samples"]+511)//512,methods)
        correct, false_alarm = [], []
        for j,label in enumerate(r["labels"]):
            s = slice((j*r["length"]+511)//512,((j+1)*r["length"]+511)//512)
            root,mask,bass,ornament,beat = r["chords"][j]
            if r["kind"] in ("resolved","sus") and mask not in (137,145):
                continue
            block = pred[:,s]
            def majority(chord):
                return np.all(block==chord,axis=-1).mean(1)>.5
            correct.append(majority(label))
            alternative = [root,mask,bass] if r["kind"]=="passing" else [root,129|(1<<ornament),0]
            false_alarm.append(majority(alternative))
        groups.setdefault(r["group"],{})[r["kind"]] = np.array(correct), np.array(false_alarm)
    assert len(groups)==12 and all(len(g)==4 for g in groups.values())
    result={}
    for short,long in [("passing","held"),("resolved","sus")]:
        a,b,wrong = [np.array([g[k][j] for g in groups.values()]) for k,j in [(short,0),(long,0),(short,1)]]
        pair = (a & b).sum(1)
        draws = np.random.default_rng(42).integers(12,size=(10000,12))
        differences = (pair-pair[:,0:1])[draws].sum(1)*100/(a.shape[0]*a.shape[1])
        result[short] = {}
        for j,method in enumerate(methods):
            result[short][method] = dict(total=a.shape[0]*a.shape[1],short=int(a[:,:,j].sum()),
                 sustained=int(b[:,:,j].sum()), falseAlarm=int(wrong[:,:,j].sum()),
                 both=int(pair[:,j].sum()),interval=np.percentile(differences[:,j],[2.5,97.5]).tolist())
            print(short,method,result[short][method])
    with (out/"scores.json").open("x") as f:
        json.dump(result,f,indent=2)


if __name__=="__main__":
    (evaluate if "--score" in sys.argv else build)(Path(sys.argv[1]))
