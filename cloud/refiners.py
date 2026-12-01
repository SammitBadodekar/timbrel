"""Second-stage specialist models that split one Mega 53 stem further.

Mega 53 separates every stem straight from the mix. A few targets that the
product offers are not among its 53 heads (cymbals, male/female vocals, lead
vs rhythm guitar). Those run a smaller model on the relevant Mega 53 stem,
which is the cascade approach commercial separators use.

Catalog entries opt in with ``"refine": {"model", "from", "outputs"}``. The
outputs listed there are summed, so ``cymbals`` is DrumSep's ride + crash.
No GPU imports at module level: contracts.py reads ``REFINERS`` for job keys.
"""
from __future__ import annotations

import time

# Downloads (pinned revisions + SHA-256) live in cloud/download.py, which runs
# during the image build before this package is mounted.
REFINERS = {
    # aufr33 & jarredou MDX23C DrumSep: kick / snare / toms / hh / ride / crash.
    # Reported DrumSep-test SDR: kick 14.5, snare 9.8, toms 10.6, hh 3.2, ride+crash 6.1.
    "drumsep": {
        "version": "drumsep-mdx23c-aufr33-jarredou-ep141",
        "model_type": "mdx23c",
        "outputs": ("kick", "snare", "toms", "hh", "ride", "crash"),
        "config": "drumsep.yaml",
        "checkpoint": "drumsep.ckpt",
    },
    # aufr33 BS-RoFormer male/female. Chosen over Sucial's chorus model: on a
    # synthetic duet benchmark it scored 21/17 dB (simultaneous) and 32/29 dB
    # (alternating lines) male/female SDR, against 19/15 and 13/10 dB.
    "male-female": {
        "version": "bs-roformer-male-female-aufr33",
        "model_type": "bs_roformer",
        "outputs": ("male", "female"),
        "config": "male-female.yaml",
        "checkpoint": "male-female.ckpt",
    },
    # HTDemucs4 lead/rhythm guitar by Dry Paint Dealer Undr (community model).
    # Alternative evaluated: listra92's Mel-RoFormer (lead only; rhythm = rest).
    # Neither has a published benchmark; treat the split as beta quality.
    "lead-rhythm": {
        "version": "htdemucs-lead-rhythm-guitar-drypaint",
        "model_type": "htdemucs",
        "outputs": ("lead", "rhythm"),
        "config": "lead-rhythm.yaml",
        "checkpoint": "lead-rhythm.ckpt",
    },
}

MODEL_ROOT = "/models"


def load_refiner(name, *, root=MODEL_ROOT, force_cpu=False):
    from pathlib import Path
    from msst import Separator

    spec = REFINERS[name]
    folder = Path(root)
    return Separator(model_type=spec["model_type"], config_path=folder / spec["config"],
                     checkpoint_path=folder / spec["checkpoint"], force_cpu=force_cpu,
                     detailed_progress=False)


def run_refiner(separator, name, audio):
    """Split channel-first float32 ``audio``; returns {output: same-shape array}."""
    import numpy as np

    spec = REFINERS[name]
    started = time.monotonic()
    predictions = separator.separate(np.ascontiguousarray(audio, dtype=np.float32))
    outputs = {}
    for output in spec["outputs"]:
        value = np.asarray(predictions[output], dtype=np.float32)
        if value.ndim == 1:
            value = np.stack([value] * audio.shape[0])
        if value.shape[0] != audio.shape[0]:
            raise ValueError(f"{name} returned {value.shape[0]} channels.")
        # Chunked inference can differ by a few samples at the tail.
        frames = audio.shape[-1]
        value = value[..., :frames] if value.shape[-1] >= frames else np.pad(value, ((0, 0), (0, frames - value.shape[-1])))
        if not np.isfinite(value).all():
            raise ValueError(f"{name} returned invalid audio.")
        outputs[output] = value
    return outputs, time.monotonic() - started
