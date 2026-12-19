"""Frozen voice stress test: the singer is unrelated to the backing track."""
import hashlib
import io
import json
from pathlib import Path
import runpy
import sys
import zipfile

import numpy as np
import onnxruntime as ort
from scipy.signal import resample_poly
import soundfile as sf

from separation_eval import SeparationTrial

root, source = map(Path, sys.argv[1:3])
options = ort.SessionOptions()
options.intra_op_num_threads = 2
if len(sys.argv) not in (4,6):
    raise ValueError('Use vocal-challenge.py WORK SOURCE MODE [SHARD_INDEX SHARD_COUNT]')
if sys.argv[3] in ('singing','guitar'):
    trial = SeparationTrial(root/'vocadito.zip', options, load_models=False)


def vocal_mixes():
    bench = runpy.run_path(str(Path(__file__).with_name('benchmark-web-guitarset.py')))
    models = bench['ROOT']
    bank = np.fromfile(models/'tuning-kernels.f32', dtype='<f4').reshape((21,-1))
    front, *nets = [ort.InferenceSession(str(models/(name+'.onnx')), options)
                    for name in ['cqt']+[f'net-{i}' for i in range(5)]]
    for i in range(1,37):
        path = source/'aam'/f'{i:04d}'
        out = root/'singing'/path.name
        out.mkdir(exist_ok=True, parents=True)
        record = json.loads((path/'result.json').read_text())
        audio, _ = trial.mix(np.fromfile(path/'audio.f32', dtype='<f4'), i-1)
        if i==20:
            sf.write(out/'0020.wav', audio, 22050, subtype='FLOAT')
        record['chords'] = bench['recognize'](audio, out, bank, front, nets, wave_only=True)
        (out/'result.json').write_text(json.dumps(record))
        print(i, flush=True)


def guitar_clips():
    archive = root/'audio_mono-mic.zip'
    with archive.open('rb') as f:
        if hashlib.file_digest(f, 'md5').hexdigest() != '275966d6610ac34999b58426beb119c3':
            raise ValueError('Unexpected GuitarSet archive')
    paths = sorted([p.parent for s in ('test','development','extra')
                    for p in (source/s).glob('*/result.json')], key=lambda p:p.name)
    if len(paths) != 177:
        raise ValueError('Expected 177 cached accompaniments')
    with zipfile.ZipFile(archive) as wavs:
        files = {Path(k).name:k for k in wavs.namelist() if '__MACOSX' not in k}
        for i,path in enumerate(paths):
            data, sr = sf.read(io.BytesIO(wavs.read(files[path.name+'_mic.wav'])), dtype='float32')
            audio = resample_poly(data, 22050, sr).astype('<f4')
            for prefix, samples in [('',audio),('mixed-',trial.mix(audio,i)[0])]:
                out = root/(prefix+path.parent.name)/path.name
                out.mkdir(exist_ok=True, parents=True)
                samples.tofile(out/'audio.f32')


def stems(method):
    if method == 'demucs':
        from demucs_eval import Demucs
        splitter = Demucs(Path('artifacts/browser-audio/models/demucs/htdemucs.onnx'), options)
    else:
        splitter = SeparationTrial(None, options)
    for i,path in enumerate(sorted(root.glob('mixed-*/*/audio.f32'))):
        if len(sys.argv)==6 and i%int(sys.argv[5])!=int(sys.argv[4]):
            continue
        split = path.parent.parent.name.removeprefix('mixed-')
        out = root/(method+'-'+split)/path.parent.name
        out.mkdir(exist_ok=True, parents=True)
        if (out/'audio.f32').exists() and (out/'audio.f32').stat().st_size==path.stat().st_size:
            continue
        samples = splitter.instrumental(np.fromfile(path,dtype='<f4'))
        samples.astype('<f4').tofile(out/'audio.f32')
        if i%10==0:
            print(i, flush=True)


if sys.argv[3] in ('demucs','separated'):
    stems(sys.argv[3])
elif sys.argv[3] == 'guitar':
    guitar_clips()
elif sys.argv[3] == 'singing':
    vocal_mixes()
else:
    raise ValueError('Use guitar, singing, separated or demucs')
