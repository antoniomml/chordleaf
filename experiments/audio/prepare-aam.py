"""Recompute the original browser front end for 36 complete AAM CC BY mixes."""
import hashlib
import io
import json
from pathlib import Path
import runpy
import struct
import sys
import zipfile
import numpy as np
import onnxruntime as ort
from scipy.signal import resample_poly
import soundfile as sf

web = runpy.run_path(str(Path(__file__).with_name('benchmark-web-guitarset.py')))
folder = Path(sys.argv[1])
second = '--second' in sys.argv
part = ('second.part','b7448899cdcae64209509a93b13881ce25c35a1ef22adf3056841fd9f8e55cb3') if second else ('mixes.part','1ade6d328783920eea6ce5f05688652c1242af8e663eaa1779b41db5199ff622')
validation = '--validation' in sys.argv
indices = range(19,37) if second else range(1,19)
if validation:
    indices = range(37,51)
    part = ('validation.part','1a21ee14a0912bb91b0269751a99062e06d5133465c28d5376650d86eb344013')
for name, digest in [part, ('annotations.zip','b1e00952078cc724a233eff22e6e0c4deb3aaee78eed7016f4579e82b3ecdded')]:
    with (folder/name).open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest() != digest:
            raise ValueError(name)
root = web['ROOT']
bank = np.fromfile(root/'tuning-kernels.f32', dtype='<f4').reshape((21,-1))
opts = ort.SessionOptions()
opts.intra_op_num_threads = 3
front,*nets = [ort.InferenceSession(str(root/(name+'.onnx')),opts)
               for name in ['cqt']+[f'net-{i}' for i in range(5)]]
if validation:
    from separation_eval import SeparationTrial
    trial = SeparationTrial(folder/'vocadito.zip', opts, load_models=False)
with (folder/part[0]).open('rb') as f, zipfile.ZipFile(folder/'annotations.zip') as archive:
    for i in indices:
        # Only consume complete stored FLAC members of a pinned byte range.
        h = f.read(30)
        n,x = struct.unpack_from('<HH',h,26)
        key = f'{i:04d}'
        if f.read(n).decode()!=key+'_mix.flac':
            raise ValueError(key)
        f.seek(x,1)
        data = f.read(struct.unpack_from('<I',h,18)[0])
        out = (folder/'control'/'singing' if validation else folder/'aam')/key
        out.mkdir(exist_ok=True,parents=True)
        wave,sr = sf.read(io.BytesIO(data),dtype='float32',always_2d=True)
        audio = resample_poly(wave.mean(axis=1),web['RATE'],sr).astype('<f4')
        if i==19:
            sf.write(out/'0019.wav',audio,web['RATE'],subtype='FLOAT')
        duration = len(audio)/web['RATE']
        beats = []
        for l in archive.read(key+'_beatinfo.arff').decode().splitlines():
            if l and l[0].isdigit():
                name = l.split("'")[1]
                label = 'N' if name=='N.C.' else name[:-3]+':'+name[-3:]
                web['encode'](label)
                beats.append((float(l.split(',')[0]),label))
        events = [dict(time=a,duration=b-a,value=label)
                  for (a,label),(b,_) in zip(beats,beats[1:]+[(duration,None)]) if b>a]
        chords = web['recognize'](audio,out,bank,front,nets,baseline=not validation,wave_only=validation)
        (out/'result.json').write_text(json.dumps(dict(events=events,duration=duration,chords=chords)))
        if validation:
            # Cycle four clips not used in the original 36 AAM mixes.
            mixed, _ = trial.mix(audio,36+(i-37)%4)
            vocal = folder/'holdout'/'singing'/key
            vocal.mkdir(exist_ok=True,parents=True)
            result = web['recognize'](mixed,vocal,bank,front,nets,wave_only=True)
            (vocal/'result.json').write_text(json.dumps(dict(events=events,duration=duration,chords=result)))
        print(i,duration,flush=True)
