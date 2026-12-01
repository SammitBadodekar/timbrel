import unittest
from unittest.mock import patch

import numpy as np

from cloud.analysis import analyse, harmonic_audio, _chords, _sections


def progression(repeats=4, sr=22050):
    chords = [("C", [60, 64, 67]), ("Am", [57, 60, 64]), ("F", [53, 57, 60]), ("G", [55, 59, 62])]
    piano, bass, drums = [], [], []
    expected = []
    t = np.arange(sr * 2) / sr
    envelope = np.minimum(t * 100, 1) * np.minimum((2 - t) * 100, 1)
    for index in range(4 * repeats):
        label, notes = chords[index % 4]
        part = np.zeros_like(t)
        for note in notes:
            f = 440 * 2 ** ((note - 69) / 12)
            part += sum(np.sin(2 * np.pi * f * harmonic * t) / harmonic ** 2 for harmonic in range(1, 5)) * .1
        root = 440 * 2 ** ((notes[0] - 24 - 69) / 12)
        piano.append((part * envelope).astype(np.float32))
        bass.append((.15 * np.sin(2 * np.pi * root * t) * envelope).astype(np.float32))
        click = np.zeros_like(t)
        for beat in range(4):
            start = int(beat * .5 * sr)
            length = int(.025 * sr)
            pulse_t = np.arange(length) / sr
            click[start:start + length] = .8 * np.exp(-pulse_t * 160) * np.sin(2 * np.pi * 1800 * pulse_t)
        drums.append(click.astype(np.float32))
        expected.append({"startSec": index * 2, "endSec": (index + 1) * 2, "label": label})
    sources = {"piano": np.concatenate(piano), "bass": np.concatenate(bass), "drums": np.concatenate(drums)}
    return sum(sources.values()), sources, sr, expected


class AnalysisTest(unittest.TestCase):
    def test_known_progression_librosa_fallback(self):
        mix, sources, sr, expected = progression()
        with patch("cloud.analysis.load_beat_model", side_effect=ImportError("CPU test fallback")):
            result = analyse(mix, sources, sr)
        self.assertEqual(set(result), {"version", "bpm", "key", "beatTimes", "downbeatTimes", "chords", "sections"})
        self.assertAlmostEqual(result["bpm"], 120, delta=2)
        self.assertIn(result["key"], ("C major", "A minor"))
        matched = sum(max(0, min(a["endSec"], b["endSec"]) - max(a["startSec"], b["startSec"]))
                      for a in expected for b in result["chords"] if a["label"] == b["label"])
        self.assertGreaterEqual(matched / (len(mix) / sr), .8, result["chords"])
        self.assertTrue(result["sections"])
        self.assertEqual(result["sections"][0]["startSec"], 0)
        self.assertEqual(result["sections"][-1]["endSec"], len(mix) / sr)
        for previous, current in zip(result["sections"], result["sections"][1:]):
            self.assertEqual(previous["endSec"], current["startSec"])
            self.assertIn(current["startSec"], result["downbeatTimes"])
        for section in result["sections"]:
            self.assertGreaterEqual(section["endSec"] - section["startSec"], 8)
        boundaries = {0, len(mix) / sr, *result["beatTimes"]}
        self.assertTrue(all(c["startSec"] in boundaries and c["endSec"] in boundaries for c in result["chords"]))

    def test_harmonic_selection_excludes_drums_vocals_and_remainder(self):
        mix = np.ones(100, dtype=np.float32)
        harmonic, bass = harmonic_audio(mix, {"piano": mix * 2, "bass": mix * 3, "drums": mix * 50,
                                            "lead-vocal": mix * 100, "back-vocal": mix * 100, "other": mix * 100})
        np.testing.assert_equal(harmonic, mix * 5)
        np.testing.assert_equal(bass, mix * 3)
        np.testing.assert_equal(harmonic_audio(mix, {"drums": mix})[0], mix)

    def test_all_chord_qualities_and_sharp_spelling(self):
        variants = [(1, "m7", [0, 3, 7, 10]), (6, "", [0, 4, 7]), (11, "dim", [0, 3, 6]),
                    (2, "sus4", [0, 5, 7]), (7, "maj7", [0, 4, 7, 11]), (0, "7", [0, 4, 7, 10]), (4, "sus2", [0, 2, 7])]
        names = ["C#m7", "F#", "Bdim", "Dsus4", "Gmaj7", "C7", "Esus2"]
        for (root, suffix, intervals), label in zip(variants, names):
            chroma = np.zeros((12, 4)); chroma[(root + np.array(intervals)) % 12] = 1
            bass = np.zeros_like(chroma); bass[root] = 1
            with self.subTest(label=label):
                self.assertEqual(_chords(chroma, bass, np.ones(4), np.arange(5))[0]["label"], label)
        self.assertEqual(_chords(np.zeros((12, 4)), np.zeros((12, 4)), np.zeros(4), np.arange(5))[0]["label"], "N")

    def test_beat_this_api_and_median_tempo(self):
        y = np.sin(np.arange(22050 * 3) * .1).astype(np.float32)
        model = lambda y, sr: (np.array([0, .5, 1, 1.5, 2, 2.5]), np.array([0, 2]))
        result = analyse(y, {"piano": y}, 22050, beat_model=model)
        self.assertEqual(result["bpm"], 120)
        self.assertEqual(result["downbeatTimes"], [0, 2])

    def test_container_beat_failure_uses_fallback_without_reloading(self):
        y = np.sin(np.arange(22050 * 2) * .1).astype(np.float32)
        with patch("cloud.analysis.load_beat_model") as load:
            result = analyse(y, {"piano": y}, 22050, beat_model=False)
        load.assert_not_called()
        self.assertEqual(result["version"], 1)

    def test_detuned_progression_uses_one_shared_tuning(self):
        import librosa
        mix, sources, sr, expected = progression(repeats=1)
        sources = {kind: librosa.effects.pitch_shift(values, sr=sr, n_steps=.2)
                   for kind, values in sources.items()}
        beats = np.arange(0, 8, .5)
        result = analyse(sum(sources.values()), sources, sr,
                         beat_model=lambda y, sr: (beats, beats[::4]))
        matched = sum(max(0, min(a["endSec"], b["endSec"]) - max(a["startSec"], b["startSec"]))
                      for a in expected for b in result["chords"] if a["label"] == b["label"])
        self.assertGreaterEqual(matched / 8, .8, result["chords"])

    def test_eight_bar_abab_structure(self):
        # 128-second A-B-A-B; each section is sixteen bars at 120 BPM.
        # A common positive chroma floor must not collapse every label to A.
        features = 2 + np.tile(np.repeat(np.eye(2), 64, axis=1), (1, 2))
        edges = np.arange(257) * .5
        result = _sections(features, edges, np.arange(0, 128, 2), 128)
        self.assertEqual([s["label"] for s in result], ["A", "B", "A", "B"])
        self.assertEqual([s["startSec"] for s in result], [0, 32, 64, 96])
        self.assertTrue(all(s["endSec"] - s["startSec"] >= 16 for s in result))

    def test_weird_audio_never_raises(self):
        for audio, sr in [(np.zeros(22050), 22050), ([], 44100), ([np.nan], 22050), ([np.inf] * 5000, 22050),
                          ([1], 44100), (np.ones(100), 0), (np.ones((3, 2, 10)), 44100), (None, None)]:
            with self.subTest(sr=sr):
                result = analyse(audio, {}, sr)
                self.assertIsNone(result["bpm"])
                self.assertEqual(result["chords"], [])

    def test_repeated_sections_share_label(self):
        # Four 8-second sections: A/B/A/B with distinct timbre and chroma.
        features = np.tile(np.repeat(np.eye(2), 16, axis=1), (1, 2))
        edges = np.arange(65) * .5
        result = _sections(features, edges, np.arange(0, 32, 2), 32)
        self.assertEqual(result[0]["label"], result[2]["label"])
        self.assertEqual(result[1]["label"], result[3]["label"])
        self.assertNotEqual(result[0]["label"], result[1]["label"])


if __name__ == "__main__":
    unittest.main()
