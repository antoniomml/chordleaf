"""Feed the independent Chordino host the same bandwidth as the web model."""
import subprocess

import numpy as np
from scipy import fft
from scipy.signal import resample_poly


def chordino(executable, samples):
    size = 16384
    padded = np.pad(resample_poly(samples, 2, 1), size//2)
    frames = np.lib.stride_tricks.sliding_window_view(padded, size)[::2048]
    spectra = fft.rfft(frames * np.hanning(size+1)[:-1].astype('f'))
    result = subprocess.run([executable.resolve()], input=spectra.tobytes(),
                            capture_output=True, check=True)
    changes = []
    for line in result.stdout.decode().splitlines():
        t, label = line.split()
        changes.append((float(t), label))
    if not changes:
        raise ValueError('Empty Chordino output')
    return changes
