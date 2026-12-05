"""MSST 0.1.0 adapter: trained outputs from the original mix, plus a remainder.

The selected-head wrapper avoids computing all 53 overlapping categories. The
model and checkpoint still retain their original architecture and stem order.
"""
from __future__ import annotations

import copy
import hashlib
import json
import math
import subprocess
import tempfile
import time
from pathlib import Path

from cloud.contracts import CATALOG, MAX_DURATION_SEC, MODEL_VERSION, refiners_for, validate_stems


def complete_mix(mix, sources):
    """Keep the neutral sum equal to the original, with one shared PCM gain.

The remainder is derived, not a model output; it can contain cancellation and
leakage when estimates overlap. Never sum the entire model's output taxonomy.
"""
    import numpy as np

    remainder = np.array(mix, dtype=np.float32, copy=True)
    for stem in sources.values():
        if stem.shape != mix.shape or not np.isfinite(stem).all():
            raise ValueError("The model returned invalid or misaligned audio.")
        remainder -= stem
    output = dict(sources, other=remainder)
    peak = max(float(np.max(np.abs(x))) for x in output.values())
    gain = min(1.0, 0.99 / max(peak, 1e-8))
    return {kind: data * gain for kind, data in output.items()}, gain


def peaks(data, buckets=2000):
    import numpy as np

    envelope = np.abs(data).max(axis=0)
    edges = np.linspace(0, len(envelope), buckets + 1, dtype=np.int64)
    return [round(min(1.0, float(envelope[a:b].max())), 3) if b > a else 0.0 for a, b in zip(edges[:-1], edges[1:])]


def decode_file(input_path: Path, report):
    """Decode using the desktop's existing duration checks and PCM format."""
    import numpy as np
    import soundfile as sf

    with tempfile.TemporaryDirectory(prefix="timbrel-") as tmp:
        decoded = Path(tmp) / "input.wav"
        report("loading-model", 0.05, "Decoding audio")
        probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(input_path)], capture_output=True, text=True, check=True, timeout=30)
        duration = float(json.loads(probe.stdout)["format"]["duration"])
        if not math.isfinite(duration) or not 0 < duration <= MAX_DURATION_SEC:
            raise ValueError("Cloud separation supports songs up to 10 minutes.")
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(input_path), "-t", str(MAX_DURATION_SEC + 1), "-ar", "44100", "-ac", "2", "-c:a", "pcm_f32le", str(decoded)], check=True, capture_output=True, timeout=60)
        data, sr = sf.read(decoded, dtype="float32", always_2d=True)
        mix = np.ascontiguousarray(data.T)
        if mix.shape[-1] > MAX_DURATION_SEC * sr or not np.isfinite(mix).all():
            raise ValueError("Audio is too long or contains invalid samples.")
    return mix, sr


REFINE_MESSAGES = {
    "drumsep": "Splitting the drum kit",
    "male-female": "Separating male and female voices",
    "lead-rhythm": "Separating lead and rhythm guitar",
}


def plan_stems(selected):
    """Mega 53 heads a selection needs (catalog kinds) and its refiner sources.

    Derived stems pull in hidden heads: ``reeds`` needs saxophone, clarinet,
    oboe and bassoon; ``cymbals`` needs drums for DrumSep. Hidden heads are
    never written out, so the remainder stays ``mix - selected outputs``.
    """
    needed, sources = set(), {}
    for kind in selected:
        entry = CATALOG[kind]
        if entry["modelName"]:
            needed.add(kind)
        needed.update(entry.get("sum", ()))
        if "refine" in entry:
            refine = entry["refine"]
            needed.add(refine["from"])
            if sources.setdefault(refine["model"], refine["from"]) != refine["from"]:
                raise ValueError(f"{refine['model']} has inconsistent source stems.")
    return [kind for kind in CATALOG if kind in needed], dict(sorted(sources.items()))


def combine_stems(selected, base, refined):
    """Build each selected stem from Mega 53 heads and refiner outputs."""
    sources = {}
    for kind in selected:
        entry = CATALOG[kind]
        if entry["modelName"]:
            sources[kind] = base[kind]
        elif "sum" in entry:
            sources[kind] = sum(base[part] for part in entry["sum"])
        else:
            refine = entry["refine"]
            sources[kind] = sum(refined[refine["model"]][output] for output in refine["outputs"])
    return sources


def refine_stems(base, refiner_sources, report, refiners=None, *, load=None):
    """Run each needed second-stage model once on its Mega 53 source stem."""
    from cloud.refiners import load_refiner, run_refiner

    load = load or load_refiner
    refined = {}
    for index, (name, source) in enumerate(refiner_sources.items()):
        report("separating", 0.8 + 0.2 * index / len(refiner_sources), REFINE_MESSAGES.get(name, "Refining stems"))
        preloaded = (refiners or {}).get(name)
        separator = preloaded if preloaded is not None else load(name)
        try:
            refined[name], _ = run_refiner(separator, name, base[source])
        finally:
            if preloaded is None:
                separator.close()
    return refined


def batch_size_for(total_memory_bytes, setting="auto"):
    """Chunks per forward pass for the web worker.

    4 is the released default for the 48 GB L40S; 24 GB cards (L4, A10) take
    2 and anything smaller 1. The worker retries at 1 on CUDA OOM. A number in
    ``setting`` pins the value regardless of the card.
    """
    if str(setting).strip().lower() != "auto":
        return max(1, int(setting))
    gb = total_memory_bytes / 2**30
    return 4 if gb >= 40 else 2 if gb >= 20 else 1


def plan_segments(samples, sr, parts, pad_sec=6.0):
    """Split ``samples`` into ``parts`` equal cores, each padded by ``pad_sec``.

    Returns ``[(start, end, core_start, core_end), ...]`` in samples: the model
    sees ``[start, end)``; ``[core_start, core_end)`` is the part this segment
    owns. Padding gives each segment real context at its seams, so stitching
    can crossfade inside audio both neighbours separated with full context.
    """
    parts = max(1, int(parts))
    pad = int(round(pad_sec * sr))
    edges = [round(samples * index / parts) for index in range(parts + 1)]
    return [(max(0, a - pad), min(samples, b + pad), a, b) for a, b in zip(edges[:-1], edges[1:])]


def stitch_segments(segments, plan, samples, sr, fade_sec=2.0):
    """Join per-segment stems (dicts of channel-first arrays) into full stems.

    Neighbours overlap by twice the padding; a raised-cosine crossfade of
    ``fade_sec`` centred on each seam blends them. All arrays share the
    decoded mix's sample grid, so the crossfade is phase-aligned.
    """
    import numpy as np

    kinds = list(segments[0])
    channels = segments[0][kinds[0]].shape[0]
    out = {kind: np.zeros((channels, samples), dtype=np.float32) for kind in kinds}
    # Keep each segment's two fades apart, even for cores shorter than the fade.
    half = min(int(round(fade_sec * sr / 2)), min(b - a for _, _, a, b in plan) // 2)
    for index, ((start, end, core_a, core_b), stems) in enumerate(zip(plan, segments)):
        # This segment's weight over [start, end): 1 in its core, cosine ramps at seams.
        weight = np.zeros(end - start, dtype=np.float32)
        lo = max(start, core_a - half) if index > 0 else start
        hi = min(end, core_b + half) if index < len(plan) - 1 else end
        weight[lo - start:hi - start] = 1
        if index > 0:
            n = min(2 * half, hi - lo)
            weight[lo - start:lo - start + n] = 0.5 - 0.5 * np.cos(np.pi * (np.arange(n) + 0.5) / n)
        if index < len(plan) - 1:
            n = min(2 * half, hi - lo)
            weight[hi - start - n:hi - start] = 0.5 + 0.5 * np.cos(np.pi * (np.arange(n) + 0.5) / n)
        for kind in kinds:
            values = stems[kind]
            if values.shape != (channels, end - start):
                raise ValueError("A segment returned misaligned audio.")
            out[kind][:, start:end] += values * weight
    return out


def quantise(values):
    """Channel-first float stem -> (scale, int16 bytes) for transfer between containers."""
    import numpy as np

    peak = float(np.max(np.abs(values))) if values.size else 0.0
    scale = peak / 32767 if peak > 0 else 1.0
    return scale, np.round(values / scale).astype("<i2").tobytes()


def dequantise(scale, data, channels):
    import numpy as np

    return (np.frombuffer(data, dtype="<i2").astype(np.float32) * np.float32(scale)).reshape(channels, -1)


def separate_decoded(mix, sr, stems, report, *, separator=None, batch_size=1, num_overlap=None, amp=False, refiners=None, require_cuda=True, complete=True):
    from contextlib import nullcontext
    import torch
    from msst import Separator
    from msst.utils.model_utils import demix

    selected = validate_stems(stems)
    heads, refiner_sources = plan_stems(selected)
    torch.set_num_threads(2)
    report("loading-model", 0.2, "Loading guitar and instrument model")
    owner = nullcontext(separator) if separator is not None else Separator(model_type="bs_roformer", config_path="/models/mega53.yaml", checkpoint_path="/models/mega53.ckpt", detailed_progress=False)
    with owner as separator:
        # Local validation runs on Apple Silicon pass require_cuda=False.
        if require_cuda and not separator.device.startswith("cuda"):
            raise RuntimeError("This service requires its configured CUDA GPU.")
        # Pinned private adapter: MSST's public API selects one target or all
        # targets. Its BS-RoFormer forward supports a list of trained heads.
        base = separator._model
        configuration = copy.deepcopy(separator._config)
        names = [CATALOG[k]["modelName"] for k in heads]
        ids = [list(configuration.training.instruments).index(name) for name in names]
        if len(base.mask_estimators) != 53:
            raise RuntimeError("Unexpected model layout; update the MSST adapter.")

        class SelectedHeads(torch.nn.Module):
            def __init__(self):
                super().__init__()
                self.base = base

            def forward(self, value):
                return self.base(value, active_stem_ids=ids)

        configuration.training.instruments = names
        configuration.training.target_instrument = None
        configuration.inference.batch_size = batch_size
        # Lower overlap = proportionally less GPU work, at some quality cost
        # at chunk seams. Never raise it above the released configuration.
        if num_overlap is not None and 1 <= num_overlap < configuration.inference.get("num_overlap", 1):
            configuration.inference.num_overlap = num_overlap
        # Keep the released 20-second context. Only output-head selection
        # changes, so time/frequency attention sees the original context.
        report("separating", 0.1, "Separating selected instruments on Modal")
        precision = torch.autocast("cuda", dtype=torch.float16) if amp else nullcontext()
        with precision:
            predictions = demix(configuration, SelectedHeads().eval(), mix, separator.device, "bs_roformer", pbar=False)
        heads_audio = {kind: predictions[name] for kind, name in zip(heads, names)}
        refined = refine_stems(heads_audio, refiner_sources, report, refiners) if refiner_sources else {}
        sources = combine_stems(selected, heads_audio, refined)
        if not complete:
            # One segment of a split job: the coordinator stitches every
            # segment, then derives ``other`` and the common gain once.
            return sources, sr, mix, 1.0
        sources, gain = complete_mix(mix, sources)

    return sources, sr, mix, gain


def refiner_manifest(selected):
    """Extra manifest field, present only when second-stage models ran.

    ``model`` stays the Mega 53 version so existing clients keep validating.
    """
    from cloud.refiners import REFINERS

    names = refiners_for(selected)
    return {"refiners": [REFINERS[name]["version"] for name in names]} if names else {}


def separate_file(input_path: Path, stems: list[str], report):
    """Return channel-first sources (including other), sr, unscaled mix, gain."""
    selected = validate_stems(stems)
    mix, sr = decode_file(input_path, report)
    return separate_decoded(mix, sr, selected, report)


def run(audio: bytes, stems: list[str], output_dir: Path, report) -> dict:
    import soundfile as sf
    from timbrel_sidecar.features import detect_features

    selected = validate_stems(stems)
    started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="timbrel-") as tmp:
        source = Path(tmp) / "input.audio"
        source.write_bytes(audio)
        sources, sr, mix, gain = separate_file(source, selected, report)
    output_dir.mkdir(parents=True, exist_ok=True)
    stems_dir = output_dir / "stems"
    stems_dir.mkdir(exist_ok=True)
    files = {}
    for index, (kind, values) in enumerate(sources.items()):
        path = stems_dir / f"{kind}.flac"
        sf.write(path, values.T, sr, subtype="PCM_24", format="FLAC")
        files[kind] = {"bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
        report("encoding", (index + 1) / len(sources), f"Saved {CATALOG[kind]['label']}")
    report("detecting-features", 0.1, "Detecting tempo and key")
    try:
        features = detect_features(mix.mean(axis=0), sr)
    except Exception:
        features = {"bpm": None, "key": None, "beatTimes": [], "downbeatTimes": []}
    duration = mix.shape[-1] / sr
    result = {"version": 1, "model": MODEL_VERSION, "durationSec": duration, "sampleRate": sr, "mixGain": gain, "stems": files, "features": features, "processingSeconds": round(time.monotonic() - started, 2)}
    result.update(refiner_manifest(selected))
    (output_dir / "peaks.json").write_text(json.dumps({"version": 1, "buckets": 2000, "durationSec": duration, "stems": {kind: peaks(values) for kind, values in sources.items()}}, separators=(",", ":")))
    (output_dir / "result.json").write_text(json.dumps(result))
    return result
