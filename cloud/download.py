"""Build-time download; independent of the application and its catalog."""
import hashlib
import urllib.request
from pathlib import Path


_POLITREES = "https://huggingface.co/Politrees/UVR_resources/resolve/929e057b81aa49bc2e6490bef8671f47b2c120f6/"
_MVSEPLESS = "https://huggingface.co/noblebarkrr/mvsepless_resources/resolve/e3963f330c985f30007b896922c11264eb7667e1/"
# (url, file name under /models, sha256). File names match cloud/refiners.py.
REFINER_ASSETS = [
    (_POLITREES + "models/MDX23C/config_drumsep_mdx23c.yaml", "drumsep.yaml",
     "17d1649a227f841165bdb4c11a42082898192a1ea3ceab7e7e0b9293d6589dd6"),
    (_POLITREES + "models/MDX23C/MDX23C-DrumSep-aufr33-jarredou.ckpt", "drumsep.ckpt",
     "d2a4aa53eb584d21eead358a4e66d1882ad182911be018f052b5da73be9096d0"),
    (_MVSEPLESS + "bs_roformer/bs_male_female_aufr33_config.yaml", "male-female.yaml",
     "46bf1cb89386cbb822ce92e07135011ca9b7203815874a7b1a6c01d51ee5335f"),
    (_MVSEPLESS + "bs_roformer/bs_male_female_aufr33.ckpt", "male-female.ckpt",
     "3cf11736d1b42a11ae55d8299316585921477dd2a671b24b663660846ca9861b"),
    (_MVSEPLESS + "htdemucs/demucs4_lead_rhythm_guitar_drypaint_config.yaml", "lead-rhythm.yaml",
     "fe1e4e740ccf4783bc4cdfbb8a32aacc2731544e61aa21f96cd6fb19ee2b5f2c"),
    (_MVSEPLESS + "htdemucs/demucs4_lead_rhythm_guitar_drypaint.ckpt", "lead-rhythm.ckpt",
     "946ffd50d7f2fd87e447d880525283e88bd9061e1b428d4f1d380e764d54d618"),
]


def download_models():
    target = Path("/models")
    target.mkdir(exist_ok=True)
    base = "https://github.com/ZFTurbo/Music-Source-Separation-Training/releases/download/v1.0.21/"
    assets = [
        ("mvsep_mega_model_bs_roformer_53_stems.yaml", "mega53.yaml", "7e198062a251587088adb91215a4f44ab59e67bd62fcc805cf54d6e7dfc51103"),
        ("mvsep_mega_model_bs_roformer_53_stems_v1.ckpt", "mega53.ckpt", "c62820893bbf86d4e734f966bd142d9157cfc8bb8e79e9d8f9ea553f3ff3519f"),
    ]
    assets = [(base + asset, name, expected) for asset, name, expected in assets]
    # Second-stage specialists (cymbals, male/female vocals, lead/rhythm guitar).
    # Kept inline: the build runs before the app source is mounted.
    assets.extend(REFINER_ASSETS)
    assets.append(("https://cloud.cp.jku.at/public.php/dav/files/7ik4RrBKTS273gp/final0.ckpt", "beat-this-final0.ckpt",
                   "8c328b45f59d8dd3dff219253ff6a8d6482be57d0133a29140e2febbf8eb8331"))
    for url, name, expected in assets:
        digest = hashlib.sha256()
        with urllib.request.urlopen(url, timeout=120) as source, (target / name).open("wb") as dest:
            while chunk := source.read(1024 * 1024):
                digest.update(chunk)
                dest.write(chunk)
        if digest.hexdigest() != expected:
            raise RuntimeError(f"Checksum mismatch for {name}")

