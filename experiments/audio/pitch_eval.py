"""Spotify Basic Pitch 0.4.0 note evidence, on the LV-Chordia time grid."""
import hashlib
import zipfile

import numpy as np
import onnxruntime as ort


class BasicPitch:
    def __init__(self, wheel, options):
        with zipfile.ZipFile(wheel) as archive:
            weights = archive.read('basic_pitch/saved_models/icassp_2022/nmp.onnx')
        if hashlib.sha256(weights).hexdigest() != (
            '2c3c1d144bfa61ad236e92e169c13535c880469a12a047d4e73451f2c059a0ec'
        ):
            raise ValueError('Unexpected Basic Pitch model')
        self.net = ort.InferenceSession(weights, options, providers=['CPUExecutionProvider'])

    def notes(self, audio):
        # Discard 15 predictions at either end. Interpolate by sample time
        # rather than concatenating rounded windows (drift on long clips).
        size, margin = 43844, 15*256
        step = size - 2*margin
        padded = np.pad(audio, (margin, size))
        frames = np.lib.stride_tricks.sliding_window_view(padded, size)[::step]
        values = []
        for i in range(0, len(frames), 8):
            notes, = self.net.run(['StatefulPartitionedCall:1'],
                                  {'serving_default_input_2:0': frames[i:i+8, :, None]})
            values.append(notes[:, 15:-15])
        notes = np.concatenate(values)
        times = np.arange(len(audio)//512+1)*512
        index = times//step
        position = (times % step) / 256
        lo = position.astype(int)
        hi = np.minimum(lo+1, notes.shape[1]-1)
        alpha = (position-lo)[:, None]
        return ((1-alpha)*notes[index, lo]+alpha*notes[index, hi]).astype('f')
