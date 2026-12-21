"""Reference interventions must differ only on the pulses they claim to change."""
from pathlib import Path
import runpy
import unittest

import numpy as np

pairs = runpy.run_path(str(Path(__file__).with_name("piano-pairs.py")))
bank = runpy.run_path(str(Path(__file__).with_name("piano-bank.py")))


class Piano(unittest.TestCase):
    def test_bass_and_suspension_controls(self):
        keys = np.random.default_rng(42).standard_normal((66,512))
        chords = pairs["sequence"](5200)
        audio = {}
        labels = {}
        for kind in pairs["KINDS"]:
            signal, labels[kind] = pairs["render"](keys, chords, 512, kind)
            audio[kind] = signal.reshape(8,4,512)
        for i,(r,m,b,q,beat) in enumerate(chords):
            same = (audio["passing"][i] == audio["held"][i]).all(axis=1)
            np.testing.assert_array_equal(same,np.arange(4)==beat)
            self.assertEqual(labels["held"][i],[r,m,b])
            self.assertEqual(labels["passing"][i],[r,m,0])
            self.assertTrue(m & 1<<b)
            same = (audio["resolved"][i] == audio["sus"][i]).all(axis=1)
            triad = m in (137,145)
            np.testing.assert_array_equal(same,[True]+[not triad]*3)
            self.assertEqual(labels["resolved"][i],[r,m,0])
            self.assertEqual(labels["sus"][i],[r,129|(1<<q) if triad else m,0])

    def test_sequence_balance_and_sounding_bass(self):
        for seed in range(200,216):
            chords = bank["score"](seed)
            self.assertEqual(len(chords),16)
            self.assertEqual(sum(bool(b) for _,_,b in chords),8)
            self.assertEqual(sum(m in (133,161) for _,m,_ in chords),4)
            self.assertTrue(all(m & 1<<b for _,m,b in chords))


if __name__=="__main__":
    unittest.main()
