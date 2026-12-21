"""Small tests of the reference construction, without accessing recordings."""
from pathlib import Path
import runpy
import unittest

import numpy as np

prepare = runpy.run_path(str(Path(__file__).with_name("prepare-chorales.py")))
score = runpy.run_path(str(Path(__file__).with_name("score-register.py")))


class References(unittest.TestCase):
    def test_inversion_uses_sounding_pitch_not_track_order(self):
        self.assertEqual(prepare["harmony"]((48, 55, 60, 40)), [(0, 145, 4)])
        self.assertEqual(prepare["harmony"]((48, 52, 55, 58)), [(0, 1169, 0)])

    def test_ambiguous_sets_have_no_preferred_root(self):
        for notes, readings in [
            ((48, 53, 55, 60), [(0, 161, 0), (5, 133, 7)]),
            ((48, 52, 55, 57), [(0, 657, 0), (9, 1161, 3)]),
        ]:
            self.assertEqual(prepare["harmony"](notes), readings)
            left, right = score["absolute"](readings)
            np.testing.assert_array_equal(left, right)
            self.assertEqual(left[1], 0)
        self.assertEqual(prepare["harmony"]((48, 55, 60, 67)), [])

    def test_trim_unstable_edges_and_exclude_missing_voices(self):
        voices = [(None, [(0, 1, n)]) for n in (40, 48, 55, 60)]
        stable = prepare["stable"]
        spans = stable(voices, 22050)
        self.assertEqual(len(spans), 1)
        a, b, _, _ = spans[0]
        self.assertEqual((a, b), (3, 41))
        voices[0] = (None, [(0, .2, 40)])
        self.assertEqual(stable(voices, 22050), [])

    def test_an_option_applies_to_the_whole_occurrence(self):
        original = np.array([[True, True], [True, False], [False, False]])
        candidate = np.array([[False, False], [True, True], [True, True]])
        score["old"]["better_choice"](original, candidate)
        np.testing.assert_array_equal(original, [[True, False], [True, True], [False, True]])


if __name__ == "__main__":
    unittest.main()
