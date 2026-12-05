"""Stem-aware musical analysis. Individual detectors fail soft on unusual audio."""
from __future__ import annotations

import logging
from pathlib import Path

import numpy as np

from cloud.contracts import CATALOG

LOG = logging.getLogger(__name__)
PITCHES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
BEAT_CHECKPOINT = "/models/beat-this-final0.ckpt"
UNPITCHED = {"drums", "percussion", "kick", "snare", "hh", "toms", "congas", "tambourine", "triangle", "wind-chimes"}
BASS = {"bass", "double-bass"}


def _features():
    try:
        from timbrel_sidecar.features import detect_features, estimate_key
    except ImportError:  # Source checkout; Modal mounts this package at /root.
        from sidecar.timbrel_sidecar.features import detect_features, estimate_key
    return detect_features, estimate_key


def _mono(value):
    value = np.asarray(value, dtype=np.float32)
    if value.ndim == 2:
        value = value.mean(axis=0)
    if value.ndim != 1 or not value.size or not np.isfinite(value).all():
        raise ValueError("Invalid audio")
    return np.ascontiguousarray(value)


def harmonic_audio(mix, sources):
    """Do not feed percussion, vocals, or the unclassified remainder into key/chords."""
    harmonic, bass = [], []
    for kind, value in sources.items():
        if kind == "other" or kind in UNPITCHED or CATALOG.get(kind, {}).get("group") == "Vocals":
            continue
        try:
            value = _mono(value)
            if value.shape != mix.shape or not np.any(value):
                continue
            harmonic.append(value)
            if kind in BASS:
                bass.append(value)
        except Exception:
            continue
    return (sum(harmonic) if harmonic else mix), (sum(bass) if bass else np.zeros_like(mix))


def load_beat_model():
    from beat_this.inference import Audio2Beats
    import torch

    # Local baked weights only: never download a model during a customer's job.
    if not Path(BEAT_CHECKPOINT).is_file():
        raise FileNotFoundError(BEAT_CHECKPOINT)
    return Audio2Beats(checkpoint_path=BEAT_CHECKPOINT, device="cuda" if torch.cuda.is_available() else "cpu", dbn=False)


def _beats(y, sr, beat_model=None):
    try:
        if beat_model is False:  # Container-level import/load failure: skip retries.
            raise ImportError("Beat This unavailable")
        model = beat_model if beat_model is not None else load_beat_model()
        # beat-this 1.1.0's Audio2Beats/Postprocessor returns beats, downbeats.
        beats, downbeats = model(y, sr)
        return beats, downbeats
    except Exception:
        features = _features()[0](y, sr)
        import librosa

        # Native-rate beat_track has a coarse 512-sample grid. Refine against
        # onset peaks so median IBI does not quantise 120 BPM to ~117 at 22 kHz.
        onsets = librosa.onset.onset_detect(y=y, sr=sr, hop_length=128, units="time")
        def snap(value):
            if not len(onsets):
                return value
            nearest = float(onsets[np.argmin(abs(onsets - value))])
            return nearest if abs(nearest - value) < .08 else value
        return [snap(value) for value in features["beatTimes"]], [snap(value) for value in features["downbeatTimes"]]


def _times(values, duration):
    values = np.asarray(values, dtype=float).ravel()
    return np.unique(np.round(values[np.isfinite(values) & (values >= 0) & (values < duration)], 4))


def _sync(feature, edges, sr, hop=512):
    times = np.arange(feature.shape[1]) * hop / sr
    return np.stack([np.median(feature[:, (times >= a) & (times < b)], axis=1)
                     if np.any((times >= a) & (times < b)) else feature[:, min(np.searchsorted(times, a), feature.shape[1] - 1)]
                    for a, b in zip(edges[:-1], edges[1:])], axis=1)


def _chords(chroma, bass_chroma, energy, edges):
    """Spectral-leakage-suppressed templates with a root-aware Viterbi prior.

    Cosine templates do not reward spurious sevenths from adjacent-bin bleed.
    Six/add9 voicings map to the simple major/sus4 vocabulary. Quality changes
    on a held root cost more than root changes, avoiding beat-by-beat flicker.
    """
    qualities = [("", [0, 4, 7]), ("m", [0, 3, 7]), ("7", [0, 4, 7, 10]),
                 ("maj7", [0, 4, 7, 11]), ("m7", [0, 3, 7, 10]), ("dim", [0, 3, 6]),
                 ("sus2", [0, 2, 7]), ("sus4", [0, 5, 7]),
                 ("", [0, 4, 7, 9]), ("", [0, 2, 4, 7]), ("sus4", [0, 5, 7, 9])]
    templates, labels, roots, penalties = [], [], [], []
    for root in range(12):
        for suffix, intervals in qualities:
            template = np.zeros(12)
            template[(root + np.array(intervals)) % 12] = 1
            if not suffix and len(intervals) == 4:
                template[(root + intervals[-1]) % 12] = .65
            template /= np.linalg.norm(template)
            templates.append(template)
            labels.append(PITCHES[root] + suffix)
            roots.append(root)
            penalties.append(.25 if len(intervals) > 3 else (.3 if suffix.startswith("sus") else 0))

    def sharpen(value):
        return np.maximum(0, value - .5 * (np.roll(value, 1, axis=0) + np.roll(value, -1, axis=0)))

    profile, bass = sharpen(chroma), sharpen(bass_chroma)
    profile /= np.maximum(np.linalg.norm(profile, axis=0), 1e-10)
    bass /= np.maximum(bass.sum(axis=0), 1e-10)
    emission = 12 * (np.array(templates) @ profile) + 5 * bass[roots] - np.array(penalties)[:, None]
    silent = energy < max(1e-7, float(energy.max()) * .015)
    emission[:, silent] = -100
    emission = np.vstack([emission, np.where(silent, 0, -100)])
    labels.append("N")
    count, frames = emission.shape
    transition = np.full((count, count), -6.0)
    same_root = np.equal.outer(roots, roots)
    transition[:-1, :-1][same_root] = -12.0
    # Different voicing templates with the same public label are one chord.
    same_label = np.equal.outer(labels, labels)
    transition[same_label] = 0
    score = emission[:, 0]
    back = np.zeros((frames, count), dtype=np.int32)
    for frame in range(1, frames):
        candidates = score[:, None] + transition
        back[frame] = np.argmax(candidates, axis=0)
        score = emission[:, frame] + candidates[back[frame], np.arange(count)]
    path = [int(score.argmax())]
    for frame in range(frames - 1, 0, -1):
        path.append(int(back[frame, path[-1]]))
    result = []
    for index, state in enumerate(reversed(path)):
        label = labels[state]
        if result and result[-1]["label"] == label:
            result[-1]["endSec"] = float(edges[index + 1])
        else:
            result.append({"startSec": float(edges[index]), "endSec": float(edges[index + 1]), "label": label})
    return result


def _key(chroma):
    # Reuse the desktop's Krumhansl-Schmuckler profiles and correlation logic,
    # with the harmonic CQT already computed for chords (no second full CQT).
    try:
        from timbrel_sidecar.features import _MAJOR, _MINOR
    except ImportError:
        from sidecar.timbrel_sidecar.features import _MAJOR, _MINOR
    profile = chroma.mean(axis=1)
    if not np.any(profile) or np.std(profile) < 1e-10:
        return None
    best_score, best_label = -np.inf, None
    for root in range(12):
        rotated = np.roll(profile, -root)
        for mode, template in (("major", _MAJOR), ("minor", _MINOR)):
            score = float(np.corrcoef(rotated, template)[0, 1])
            if score > best_score:
                best_score, best_label = score, f"{PITCHES[root]} {mode}"
    return best_label


def _sections(features, edges, downbeats, duration):
    """Constrained, downbeat-aligned phrase segmentation and recurrence labels.

    Use roughly twelve-bar phrases, allowing at least eight bars per section
    on full songs. Short fixtures/clips retain an eight-second minimum. A
    dynamic program minimises within-section variance on bar-pooled features;
    centring before clustering prevents a shared positive chroma floor from
    labelling an entire track A.
    """
    from sklearn.cluster import AgglomerativeClustering

    downbeats = _times(downbeats, duration)
    bar = float(np.median(np.diff(downbeats))) if len(downbeats) > 1 else 2.0
    minimum = max(8.0, 8 * bar) if duration >= 64 else 8.0
    target = duration / (8 if duration < 64 else (16 if duration < 180 else 12) * bar)
    count = max(1, min(12, round(target), int(duration // minimum)))
    if duration >= 180:
        count = max(5, count)
    cuts = np.unique(np.r_[0, downbeats, duration])
    # Mean features per bar, preserving dynamics as well as harmonic content.
    bars = np.stack([features[:, (edges[:-1] >= a) & (edges[:-1] < b)].mean(axis=1)
                     if np.any((edges[:-1] >= a) & (edges[:-1] < b)) else
                     features[:, min(np.searchsorted(edges[:-1], a), features.shape[1] - 1)]
                     for a, b in zip(cuts[:-1], cuts[1:])])
    bars = np.nan_to_num(bars)
    # Duration-weighted variance avoids favouring tiny pickup bars.
    weights = np.diff(cuts)
    sums = np.vstack([np.zeros(bars.shape[1]), np.cumsum(bars * weights[:, None], axis=0)])
    squares = np.r_[0, np.cumsum(np.sum(bars**2, axis=1) * weights)]
    n = len(weights)
    cost = np.full((count + 1, n + 1), np.inf)
    back = np.zeros((count + 1, n + 1), dtype=int)
    cost[0, 0] = 0
    for k in range(1, count + 1):
        for end in range(1, n + 1):
            starts = np.arange(end)
            lengths = cuts[end] - cuts[starts]
            allowed = (lengths >= minimum) & np.isfinite(cost[k - 1, starts])
            if not np.any(allowed):
                continue
            starts, lengths = starts[allowed], lengths[allowed]
            delta = sums[end] - sums[starts]
            variance = np.maximum(0, squares[end] - squares[starts] - np.sum(delta**2, axis=1) / lengths)
            candidates = cost[k - 1, starts] + variance
            best = int(np.argmin(candidates))
            cost[k, end], back[k, end] = candidates[best], starts[best]
    while count > 1 and not np.isfinite(cost[count, n]):
        count -= 1
    indices, end = [n], n
    for k in range(count, 0, -1):
        end = int(back[k, end])
        indices.append(end)
    indices = indices[::-1]
    vectors = np.stack([(sums[b] - sums[a]) / (cuts[b] - cuts[a]) for a, b in zip(indices[:-1], indices[1:])])
    # RMS Euclidean distance on centred features keeps level/timbre differences;
    # the same verse/chorus in another position can still share a label.
    centred = vectors - np.average(bars, axis=0, weights=weights)
    scale = max(float(np.sqrt(np.mean((bars - np.average(bars, axis=0, weights=weights))**2))), 1e-8)
    vectors = centred / (scale * np.sqrt(bars.shape[1]))
    clusters = AgglomerativeClustering(n_clusters=None, distance_threshold=.9, metric="euclidean", linkage="average").fit_predict(vectors) if len(vectors) > 1 else [0]
    names, result = {}, []
    for a, b, cluster in zip(indices[:-1], indices[1:], clusters):
        if cluster not in names:
            names[cluster] = chr(65 + len(names))
        result.append({"startSec": float(cuts[a]), "endSec": float(cuts[b]), "label": names[cluster]})
    return result


def beat_analysis(mix, sr, *, beat_model=None) -> dict:
    """Tempo and beat grid from the original mix alone (no stems needed).

    The web worker runs this on the GPU while separation runs, so the first
    (``analysisPending``) result already carries bpm, beats and downbeats.
    """
    result = {"version": 1, "bpm": None, "key": None, "beatTimes": [], "downbeatTimes": [], "chords": [], "sections": []}
    try:
        y = _mono(mix)
        if not isinstance(sr, (int, np.integer)) or sr <= 0 or len(y) < max(32, sr // 10) or not np.any(y):
            return result
        beats, downbeats = _beats(y, sr, beat_model)
        duration = len(y) / sr
        beats, downbeats = _times(beats, duration), _times(downbeats, duration)
        result["beatTimes"], result["downbeatTimes"] = beats.tolist(), downbeats.tolist()
        if len(beats) >= 2:
            ibi = float(np.median(np.diff(beats)))
            result["bpm"] = round(60 / ibi, 2) if ibi > 0 else None
    except Exception:
        LOG.warning("Beat detection unavailable", exc_info=True)
    return result


def analyse(mix, sources, sr, *, beat_model=None, beats=None) -> dict:
    """Full analysis. ``beats`` (a ``beat_analysis`` result) skips beat tracking."""
    result = {"version": 1, "bpm": None, "key": None, "beatTimes": [], "downbeatTimes": [], "chords": [], "sections": []}
    try:
        y = _mono(mix)
        if not isinstance(sr, (int, np.integer)) or sr <= 0 or len(y) < max(32, sr // 10) or not np.any(y):
            return result
        duration = len(y) / sr
        harmonic, bass = harmonic_audio(y, sources)
    except Exception:
        return result
    try:
        if beats is not None:
            beats, downbeats = beats.get("beatTimes") or [], beats.get("downbeatTimes") or []
        else:
            beats, downbeats = _beats(y, sr, beat_model)
        beats, downbeats = _times(beats, duration), _times(downbeats, duration)
        result["beatTimes"], result["downbeatTimes"] = beats.tolist(), downbeats.tolist()
        if len(beats) >= 2:
            ibi = float(np.median(np.diff(beats)))
            result["bpm"] = round(60 / ibi, 2) if ibi > 0 else None
    except Exception:
        LOG.warning("Beat detection unavailable", exc_info=True)
        beats, downbeats = np.array([]), np.array([])
    try:
        import librosa

        # Beat inference stays at native rate; harmonic features need only 22 kHz.
        feature_sr = min(sr, 22050)
        h = librosa.resample(harmonic, orig_sr=sr, target_sr=feature_sr) if sr != feature_sr else harmonic
        b = librosa.resample(bass, orig_sr=sr, target_sr=feature_sr) if sr != feature_sr else bass
        edges = np.unique(np.r_[0, beats, duration])
        # estimate_tuning defaults to semitones (12 bins/octave), while
        # chroma_cqt's tuning parameter uses CQT bins (36/octave): multiply
        # by three. Reuse ONE estimate for harmonic and bass chroma.
        tuning = float(librosa.estimate_tuning(y=h, sr=feature_sr, n_fft=4096))
        LOG.info("Analysis tuning %.1f cents", tuning * 100)
        cqt = librosa.feature.chroma_cqt(y=h, sr=feature_sr, norm=None, tuning=tuning * 3)
        result["key"] = _key(librosa.util.normalize(cqt, axis=0))
        if len(beats) < 2:
            return result
        chroma = _sync(cqt, edges, feature_sr)
        bass_chroma = _sync(librosa.feature.chroma_cqt(y=b, sr=feature_sr, norm=None, tuning=tuning * 3, n_octaves=3), edges, feature_sr) if np.any(b) else np.zeros_like(chroma)
        energy = _sync(librosa.feature.rms(y=h), edges, feature_sr)[0]
        result["chords"] = _chords(chroma, bass_chroma, energy, edges)
        try:
            mfcc = _sync(librosa.feature.mfcc(y=h, sr=feature_sr, n_mfcc=13), edges, feature_sr)
            # Avoid one loud MFCC dimension overwhelming harmonic similarity.
            mfcc = (mfcc - mfcc.mean(axis=1, keepdims=True)) / np.maximum(mfcc.std(axis=1, keepdims=True), 1)
            # Stem activity distinguishes verse/chorus instrumentation even
            # when they repeat the same chord progression. No extra FFTs.
            activity = []
            for values in sources.values():
                mono = _mono(values)
                if mono.shape != y.shape:
                    continue
                hop = 512
                frame_times = np.arange(0, len(mono), hop) / sr
                squared = np.pad(mono**2, (0, (-len(mono)) % hop)).reshape(-1, hop).mean(axis=1)
                levels = np.sqrt(squared)
                synced = np.array([np.mean(levels[(frame_times >= a) & (frame_times < b)])
                                   if np.any((frame_times >= a) & (frame_times < b)) else 0
                                   for a, b in zip(edges[:-1], edges[1:])])
                logged = np.log1p(10 * synced / max(float(np.percentile(synced, 90)), 1e-6))
                activity.append((logged - logged.mean()) / max(float(logged.std()), .1))
            features = np.vstack([librosa.util.normalize(chroma, norm=2, axis=0), .35 * mfcc,
                                  .6 * np.array(activity).reshape(-1, chroma.shape[1])])
            result["sections"] = _sections(features, edges, downbeats, duration)
        except Exception:
            LOG.warning("Section segmentation unavailable", exc_info=True)
            result["sections"] = [{"startSec": 0.0, "endSec": duration, "label": "A"}]
    except Exception:
        LOG.warning("Harmonic analysis unavailable", exc_info=True)
    return result
