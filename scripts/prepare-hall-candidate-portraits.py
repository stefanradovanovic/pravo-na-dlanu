"""Restore the four Main Hall close-ups from the existing portrait cutouts.

Requires Pillow and the official Real-ESRGAN NCNN release with its models:
https://github.com/xinntao/Real-ESRGAN/releases/tag/v0.2.5.0

Usage: python scripts/prepare-hall-candidate-portraits.py PATH_TO_REALESRGAN
"""

import argparse
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSEMBLY = ROOT / "public/assembly"
CANDIDATES = ("1476", "1532", "1559", "1561")
DETAIL = (1024, 1312)
LANCZOS = Image.Resampling.LANCZOS


def prepare_closeups(upscaler):
    cache = ROOT / ".cache"
    cache.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=cache) as temporary:
        work = Path(temporary)
        inputs = work / "inputs"
        restored = work / "restored"
        inputs.mkdir()
        restored.mkdir()

        for candidate in CANDIDATES:
            with Image.open(ASSEMBLY / f"card-portraits/{candidate}.webp") as source:
                source.convert("RGB").save(inputs / f"{candidate}.png")

        subprocess.run(
            [
                str(upscaler), "-i", str(inputs), "-o", str(restored),
                "-m", str(upscaler.parent / "models"), "-n", "realesrgan-x4plus",
                "-s", "4", "-t", "256", "-f", "png",
            ],
            check=True,
        )

        for candidate in CANDIDATES:
            with Image.open(ASSEMBLY / f"card-portraits/{candidate}.webp") as source:
                base = source.convert("RGBA").resize(DETAIL, LANCZOS)
            with Image.open(restored / f"{candidate}.png") as source:
                detail = source.convert("RGB").resize(DETAIL, LANCZOS)

            # Preserve the existing silhouette and fade out restoration near its edge.
            alpha = base.getchannel("A")
            interior = alpha.filter(ImageFilter.MinFilter(13))
            interior = interior.filter(ImageFilter.GaussianBlur(5))
            blend = interior.point(lambda opacity: round(opacity * 0.60))
            portrait = Image.composite(detail, base.convert("RGB"), blend)
            portrait.putalpha(alpha)
            portrait.save(work / f"{candidate}.webp", quality=87, method=6)

        destination = ASSEMBLY / "hall-candidate-portraits"
        destination.mkdir(exist_ok=True)
        for candidate in CANDIDATES:
            name = f"{candidate}.webp"
            (work / name).replace(destination / name)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("upscaler", type=Path)
    prepare_closeups(cli.parse_args().upscaler.resolve())
