"""Shared validation and cache identity. No GPU or Modal imports."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

MODEL_VERSION = "mvsep-mega53-v1-msst0.1.0-timbrel1"
MAX_STEMS = 12
MAX_AUDIO_BYTES = 100 * 1024 * 1024
MAX_DURATION_SEC = 600
GPU_TIMEOUT_SEC = 900
CATALOG = json.loads((Path(__file__).resolve().parent / "stem-catalog.json").read_text()) if (Path(__file__).resolve().parent / "stem-catalog.json").exists() else json.loads((Path(__file__).resolve().parents[1] / "packages/core/src/stem-catalog.json").read_text())


def validate_stems(value: object) -> list[str]:
    if not isinstance(value, list) or not 1 <= len(value) <= MAX_STEMS:
        raise ValueError(f"Choose between 1 and {MAX_STEMS} instruments.")
    selected: list[str] = []
    for kind in value:
        if not isinstance(kind, str) or kind not in CATALOG or kind == "other":
            raise ValueError("Unknown separation instrument.")
        for previous in selected:
            if stems_overlap(previous, kind):
                raise ValueError(f"{previous} overlaps with {kind}.")
        selected.append(kind)
    return [kind for kind in CATALOG if kind in selected]


def stems_overlap(a: str, b: str) -> bool:
    left, right = CATALOG[a], CATALOG[b]
    return (a == b or b in left["parents"] or a in right["parents"]
            or b in left.get("conflicts", ()) or a in right.get("conflicts", ()))


def refiners_for(stems: list[str]) -> list[str]:
    """Second-stage model ids a validated selection needs, in a stable order."""
    names = {CATALOG[kind]["refine"]["model"] for kind in stems if "refine" in CATALOG[kind]}
    return sorted(names)


def job_key(audio: bytes, stems: list[str]) -> str:
    from cloud.refiners import REFINERS

    selected = validate_stems(stems)
    digest = hashlib.sha256()
    digest.update(MODEL_VERSION.encode())
    # Mega 53-only selections keep their historical keys; a refiner upgrade
    # changes only the jobs that use it.
    for name in refiners_for(selected):
        digest.update(REFINERS[name]["version"].encode())
    digest.update(json.dumps(selected, separators=(",", ":")).encode())
    digest.update(audio)
    return digest.hexdigest()


def valid_job_id(value: str) -> bool:
    return len(value) == 64 and all(c in "0123456789abcdef" for c in value)
