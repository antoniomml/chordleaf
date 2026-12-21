"""Private paired piano controls from VCSL samples, with and without a mix."""
import io
import json
from pathlib import Path
import sys
import zipfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

RATE = 22050
MASKS = [145,137,1169,2193,1161,133,161]


def singer(number):
    with zipfile.ZipFile("artifacts/vocal/vocadito.zip") as z:
        path = f"Audio/vocadito_{number}.wav"
        if path not in z.namelist():
            path = f"Audio/vocadito_{number:02d}.wav"
        hz, x = wavfile.read(io.BytesIO(z.read(path)))
    y = x.astype(float)
    if y.ndim > 1:
        y = y.mean(1)
    return resample_poly(y,RATE,hz)


def score(seed):
    rng = np.random.default_rng(seed)
    masks = rng.permutation(MASKS*2+[145,137])
    root = int(rng.integers(12))
    chords = []
    for i, mask in enumerate(masks):
        root = (root+int(rng.choice([2,5,7,9,10])))%12
        members = [d for d in range(1,12) if mask & (1<<d)]
        bass = int(rng.choice(members)) if i%2 else 0
        chords.append([root,int(mask),bass])
    return chords


def render(bank, chords, seed, length, voice):
    rng = np.random.default_rng(seed)
    n = len(chords)*length
    clean = np.zeros(n)
    extra = np.zeros(n)

    def piano(note, start, duration, volume):
        k = min(n-start, duration, bank.shape[1])
        if k<=0:
            return
        signal = bank[note-24,:k]*volume
        fade = min(1500,k)
        signal[-fade:] *= np.linspace(1,0,fade)
        clean[start:start+k] += signal

    for j,(r,m,b) in enumerate(chords):
        offset = j*length
        low = 27+(r+b-27)%12 + 12*(j%3==0)
        # Blocks, broken chords and octave doubling with a pedal tail.
        tail = int(rng.uniform(.06,.32)*length)
        piano(low,offset,length+tail,rng.uniform(.65,1.3))
        if rng.random()<.45:
            piano(low+12,offset,length,.75)
        tones = sorted(52+(r+d-52)%12 for d in range(12) if m&(1<<d))
        for index,key in enumerate(tones):
            delay = int(index*length*rng.choice([.006,.07,.115]))
            piano(key,offset+delay,length+tail-delay,rng.uniform(.5,1.1))
            if j%3!=1:
                piano(key+12,offset+length//2+delay,length//2,.45)
        for k in range(4):
            start = offset+k*length//4
            duration = offset+(k+1)*length//4-start
            t = np.arange(duration)/RATE
            # One brief alternating low note. The other three reinforce
            # the piano's intended inversion, including its octave changes.
            interval = (7 if b!=7 else 0) if k==2 else b
            hz = 440*2**((28+(r+interval-28)%12-69)/12)
            phase = 2*np.pi*hz*t
            extra[start:start+duration] += 1.4*np.exp(-4*t)*(np.sin(phase)+.4*np.sin(phase*2))
            if k%2==0:
                extra[start:start+duration] += 1.2*np.sin(2*np.pi*(101-80*t)*t)*np.exp(-22*t)
            else:
                extra[start:start+duration] += .6*rng.normal(size=duration)*np.exp(-19*t)
    vocal = np.resize(voice,n)
    mix = clean+extra+.62*np.sqrt(np.mean(clean**2)/np.mean(vocal**2))*vocal
    return {"solo":clean, "mix":mix}


def build(folder, split):
    out = folder/split
    out.mkdir(exist_ok=True)
    names = ["knight"] if split=="dev" else ["steinway","yamaha"]
    count = 6 if split=="dev" else 16
    base = 100 if split=="dev" else 200
    rows = []
    for name in names:
        bank = np.fromfile(folder/"keys"/(name+".f32"),"<f4").reshape(66,-1)
        for i in range(count):
            chords = score(base+i)
            length = [26460,33075,39690][i%3]
            voice = i+1 if split=="dev" else i+15
            for kind, audio in render(bank,chords,base+i+300,length,singer(voice)).items():
                key = f"{name}-{i}-{kind}"
                rows.append(dict(group=base+i,key=key,kind=kind,piano=name,length=length,
                                 samples=len(audio),chords=chords,voice=voice if kind=="mix" else None))
                with (out/(key+".f32")).open("xb") as f:
                    (.9*audio/max(abs(audio))).astype("<f4").tofile(f)
    with (out/"references.json").open("x") as f:
        json.dump(rows,f)
    print(split,len(rows),sum(r['samples'] for r in rows)/RATE)


if __name__=="__main__":
    for split in ("dev","test"):
        build(Path(sys.argv[1]),split)
