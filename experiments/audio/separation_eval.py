"""Offline CPU reference for the browser's mono Spleeter masks."""
import hashlib
import io
from pathlib import Path
import zipfile

import numpy as np
import onnxruntime as ort
from scipy import fft
from scipy.signal import resample_poly
import soundfile as sf


class SeparationTrial:
    def __init__(self, path, options, *, load_models=True):
        root = Path('artifacts/browser-audio/models/separation')
        self.models = [ort.InferenceSession(str(root / (name+'.onnx')), options)
                       for name in ('vocals', 'accompaniment')] if load_models else []

        if path is None:
            return
        with path.open('rb') as f:
            if hashlib.file_digest(f, 'md5').hexdigest() != 'dea40fd18f14d899643c4ba221b33a46':
                raise ValueError("Unexpected Vocadito archive")
        with zipfile.ZipFile(path) as archive:
            self.voices = []
            for name in sorted(p for p in archive.namelist() if p.startswith('Audio/vocadito_') and p.endswith('.wav')):
                voice, sr = sf.read(io.BytesIO(archive.read(name)), dtype='float32')
                if voice.ndim == 2:
                    voice = voice.mean(axis=1)
                self.voices.append(resample_poly(voice, 22050, sr))

    def mix(self, guitar, index):
        # Deliberately unrelated singing at equal RMS. Keep reference chord times.
        voice = np.resize(self.voices[index % len(self.voices)], guitar.shape)
        mix = guitar + voice * np.sqrt(np.mean(guitar**2) / np.mean(voice**2))
        gain = .9 / np.max(np.abs(mix))
        return (mix * gain).astype('<f4'), guitar * gain

    def instrumental(self, audio):
        window = np.hanning(2049)[:-1].astype('f')
        padded = np.pad(audio, (1024, 2048))
        frames = np.lib.stride_tricks.sliding_window_view(padded, 2048)[::512]
        out = np.zeros_like(padded)
        for start in range(0, len(frames), 512):
            spec = fft.rfft(frames[start:start+512] * window)
            x = np.zeros((2, 1, 512, 1024), dtype='f')
            x[:, 0, :len(spec)] = 2*np.abs(spec[:, :1024])
            v, a = (m.run(None, {'x': x})[0][:, 0, :len(spec)]**2 for m in self.models)
            spec[:, :1024] *= ((v+5e-11)/(v+a+1e-10)).mean(axis=0)
            spec[:, -1] = 0
            samples = fft.irfft(spec)*window/1.5
            for i, block in enumerate(samples, start):
                out[i*512:i*512+2048] += block
        return audio - out[1024:1024+len(audio)]


def source_quality(reference, estimate):
    """SI-SDR ignores a constant gain. Report level loss independently."""
    target = reference.astype(np.float64)
    actual = estimate.astype(np.float64)
    target -= target.mean()
    actual -= actual.mean()
    energy = np.sum(target**2)
    scale = np.sum(target*actual) / max(energy, 1e-20)
    error = np.sum((actual - scale*target)**2)
    return {
        "siSdrDb": float(10*np.log10(max(scale**2*energy, 1e-20)/max(error, 1e-20))),
        "gainDb": float(20*np.log10(max(abs(scale), 1e-10))),
    }


def separation_quality(guitar, mix, accompaniment):
    """Compare with the known stems after applying the mixture's peak scaling."""
    voice = mix - guitar
    return {
        "voiceBefore": source_quality(voice, mix),
        "voiceAfter": source_quality(voice, mix - accompaniment),
        "guitarBefore": source_quality(guitar, mix),
        "guitarAfter": source_quality(guitar, accompaniment),
    }


def solo_quality(trial):
    """Report gain, SI-SDR and the proportion of active 100 ms frames lost."""
    from scipy.signal import butter, sosfilt

    def energy(x):
        return np.mean(x[:len(x)//2205*2205].reshape(-1, 2205)**2, axis=1)

    rows = []
    for voice in trial.voices:
        estimate = voice - trial.instrumental(voice)
        active = energy(voice) > .001 * energy(voice).max()
        row = source_quality(voice, estimate)
        row["dropFraction"] = float(np.mean(energy(estimate)[active] < .1*energy(voice)[active]))
        for low, high in ((100, 400), (400, 3000), (3000, 7500)):
            sos = butter(4, [low, high], 'bandpass', fs=22050, output='sos')
            ratio = np.sum(sosfilt(sos, estimate)**2) / np.sum(sosfilt(sos, voice)**2)
            row[f"{low}-{high}HzDb"] = float(10*np.log10(ratio))
        rows.append(row)
    return {k: np.percentile([row[k] for row in rows], [10, 50, 90]).tolist() for k in rows[0]}


if __name__ == "__main__":
    import argparse
    import json
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("vocals", type=Path)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    trial = SeparationTrial(parser.parse_args().vocals, options)
    print(json.dumps({"clips": len(trial.voices), "p10_p50_p90": solo_quality(trial)}, indent=2))
