"""Local evaluation of VannethYann/htdemucs-onnx (81b5a75, MIT)."""
import hashlib

import numpy as np
import onnxruntime as ort
from scipy import fft
from scipy.signal import resample_poly


class Demucs:
    length = 343980
    window = np.hanning(4097)[:-1].astype('f')

    def __init__(self, path, options):
        with path.open('rb') as src:
            if hashlib.file_digest(src, 'sha256').hexdigest() != (
                '8a004434f8ba01c464c65abda3bad9e71a895446c5b09dd363f0d9ae6f9d15fe'
            ):
                raise ValueError('Unexpected HTDemucs conversion')
        self.net = ort.InferenceSession(str(path), options, providers=['CPUExecutionProvider'])

    def vocals(self, block):
        # The export puts both STFTs outside the network. The first pair
        # of complex channels is left, the second is right (dual mono here).
        padded = np.pad(block, (1536, 1536 + 336*1024 - self.length), mode='reflect')
        frames = np.lib.stride_tricks.sliding_window_view(padded, 4096)[::1024]
        z = fft.rfft(frames*self.window, norm='ortho')[:, :-1].T
        spec = np.stack([z.real, z.imag]*2)
        freq, wave = self.net.run(['spec_out', 'wave_out'], {
            'mix': np.stack([block, block])[None], 'spec': spec[None],
        })
        real, imag = freq[0, 0].reshape(2, 2, 2048, 336).mean(axis=0)
        samples = fft.irfft((real + 1j*imag).T, n=4096, norm='ortho')
        acc = np.zeros_like(padded)
        for i, frame in enumerate(samples*self.window):
            acc[i*1024:i*1024+4096] += frame
        return acc[1536:1536+self.length]/1.5 + wave[0, 0].mean(axis=0)

    def instrumental(self, audio):
        signal = resample_poly(audio, 2, 1)
        level = max(signal.std(), 1e-8)
        signal = (signal - signal.mean()) / level
        estimates = np.zeros_like(signal)
        weights = np.zeros_like(signal)
        ramp = np.arange(1, self.length//2+1, dtype='f')
        weight = np.concatenate([ramp, ramp[::-1]])
        for i in range(0, len(signal), self.length*3//4):
            chunk = signal[i:i+self.length]
            n = len(chunk)
            start = (self.length-n)//2
            left = i-start
            block = np.zeros(self.length, 'f')
            block[max(0, -left):min(self.length, len(signal)-left)] = signal[max(0, left):left+self.length]
            estimates[i:i+n] += self.vocals(block)[start:start+n]*weight[start:start+n]
            weights[i:i+n] += weight[start:start+n]
            if i+n == len(signal):
                break
        return audio - resample_poly(estimates/weights*level, 1, 2)
