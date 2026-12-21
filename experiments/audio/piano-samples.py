"""Private VCSL CC0 sample subset. Verify Git blobs and check sounding octaves."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import quote

import numpy as np
from scipy.signal import find_peaks
from scipy.io import wavfile
from scipy.signal import resample_poly

VERSION = "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e"
SOURCE = "https://raw.githubusercontent.com/sgossner/VCSL/" + VERSION + "/"
PIANOS = {
    "kawai": ("Kawai/Sustains/", "_v3_"),
    "knight": ("Knight/Sustains/", "_vl1_"),
    "steinway": ("Steinway B/Sus/", "_vl3_"),
    "yamaha": ("Yamaha/Sustains/", "_vl2_rr1"),
}


def selection(folder):
    index = json.loads((folder/"catalog.json").read_text())
    assert index["sha"] == VERSION and not index["truncated"]
    for name, (directory, layer) in PIANOS.items():
        keys = {}
        for r in index["tree"]:
            path = r["path"]
            if directory in path and layer in path and path.endswith(".wav"):
                note, octave = re.findall(r"_([A-G]#?)(-?\d)", path)[-1]
                midi = 12*(int(octave)+2)+"C C# D D# E F F# G G# A A# B".split().index(note)
                keys[midi] = r
        for key in sorted({min(keys,key=lambda k: (abs(k-n),k)) for n in range(24,90,4)}):
            yield name, key, keys[key]


def fetch(folder, item):
    name, key, r = item
    path = folder / f"{name}-{key}.wav"
    if not path.exists():
        temp = path.with_suffix(".part")
        subprocess.run(["curl","-fsSL","--retry","3","--max-time","70","--max-filesize",
                        str(r["size"]),SOURCE+quote(r["path"]),"-o",str(temp)],check=True)
        verify(temp, r)
        temp.rename(path)
    verify(path, r)


def verify(path, r):
    assert path.stat().st_size==r["size"]
    data = b"blob "+str(r["size"]).encode()+b"\x00"+path.read_bytes()
    assert hashlib.sha1(data).hexdigest()==r["sha"]


def prepare(folder):
    items = list(selection(folder))
    if "--fetch" in sys.argv:
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(lambda item: fetch(folder, item), items))
    out = folder / "keys"
    out.mkdir(exist_ok=True)
    for piano in PIANOS:
        pitches = {}
        for name, key, r in items:
            if name!=piano:
                continue
            path = folder / f"{name}-{key}.wav"
            verify(path, r)
            # Steinway uses C4 for middle C, the other banks use C3.
            # Yamaha C0 has a harmonic series near 29.5 Hz, not 32.7 Hz.
            if piano=="yamaha" and key==24:
                continue
            if piano=="steinway":
                key-=12
            rate, audio = wavfile.read(path)
            a = audio[:4*rate].astype(float)
            if a.ndim==2:
                a = a.mean(1)
            x = resample_poly(a,22050,rate)
            x = x[np.flatnonzero(abs(x)>.02*max(abs(x)))[0]:]
            part = x[:22050]
            spec = abs(np.fft.rfft(part*np.hanning(len(part)),88200))
            hz = 440*2**((key-69)/12)
            peaks = find_peaks(spec, height=.025*max(spec), distance=32)[0]/4
            partials = [k for k in range(1,8) if np.any(abs(peaks/(hz*k)-1)<.021)]
            print(name, key, partials)
            # The first partial is frequently weak below E2. Verify a
            # consecutive pair of higher harmonics in that case.
            assert 1 in partials or any(k+1 in partials for k in partials)
            pitches[key] = x
        if not pitches:
            raise ValueError(piano)
        converted = []
        for midi in range(24,90):
            key = min(pitches, key=lambda k: (abs(k-midi),k))
            scale = round(1000*2**((key-midi)/12))
            x = resample_poly(pitches[key],scale,1000)
            x /= np.sqrt(np.mean(x[:11025]**2))
            converted.append(np.pad(x[:66150],(0,max(0,66150-len(x)))))
        with (out/(piano+".f32")).open("xb") as f:
            np.asarray(converted,dtype="<f4").tofile(f)


if __name__=="__main__":
    prepare(Path(sys.argv[1]))
