"""Prepare the Assembly card portraits offline from the local roster and photographs.

Usage: python scripts/prepare-card-portraits.py resnet18.onnx EDSR_x3.pb
       [--portraits-dir DIRECTORY]
Dependencies: Pillow, numpy, onnxruntime, opencv-contrib-python-headless (4.x).
Face parser: https://github.com/yakhyo/face-parsing/releases/download/weights/resnet18.onnx
3x EDSR: https://github.com/Saafke/EDSR_Tensorflow/blob/06c7bd65b0305c2955328f8f2721ea86c341f660/models/EDSR_x3.pb
"""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
TILE = (192, 246)
DETAIL = (512, 656)
COLUMNS = 16
LANCZOS = Image.Resampling.LANCZOS


def portrait_mask(portrait, model):
    square = Image.new("RGB", (512, 512), "white")
    thumb = ImageOps.contain(portrait, square.size, Image.Resampling.BILINEAR)
    x, y = ((512 - size) // 2 for size in thumb.size)
    square.paste(thumb, (x, y))
    rgb = np.asarray(square, dtype=np.float32) / 255
    mean = np.array([.485, .456, .406], dtype=np.float32)
    std = np.array([.229, .224, .225], dtype=np.float32)
    tensor = ((rgb - mean) / std).transpose(2, 0, 1)[None]
    logits = model.run(None, {model.get_inputs()[0].name: tensor})[0]
    margin = logits[0, 1:].max(axis=0) - logits[0, 0]
    coverage = np.clip(.5 + margin, 0, 1)
    mask = Image.fromarray(np.round(coverage * 255).astype(np.uint8))
    return mask.filter(ImageFilter.MinFilter(3)).crop((x, y, x + thumb.width, y + thumb.height))


def upscale_portrait(portrait, upscaler):
    bgr = cv2.cvtColor(np.asarray(portrait), cv2.COLOR_RGB2BGR)
    prediction = upscaler.upsample(bgr)
    prediction = Image.fromarray(cv2.cvtColor(prediction, cv2.COLOR_BGR2RGB))
    # Retain some original texture and temper enhanced hair and eyelid edges.
    reference = portrait.resize(prediction.size, Image.Resampling.BICUBIC)
    return Image.blend(reference, prediction, .72)


def portrait_tile(portrait, parser, upscaler):
    mask = portrait_mask(portrait, parser)
    # Measure the same crop in source pixels regardless of output resolution.
    bounds = mask.resize(portrait.size, LANCZOS).getbbox()
    if not bounds:
        raise ValueError("No foreground in portrait")

    scale = 1
    image = portrait
    if bounds[2] - bounds[0] < DETAIL[0] and bounds[3] - bounds[1] < DETAIL[1]:
        scale = 3
        image = upscale_portrait(portrait, upscaler)

    image = image.convert("RGBA")
    image.putalpha(mask.resize(image.size, LANCZOS))
    image = image.crop(tuple(value * scale for value in bounds))
    image = ImageOps.contain(image, (DETAIL[0] - 8, DETAIL[1] - 8), LANCZOS)
    # Soften the cropped shoulders into the shield without altering the face.
    yy, xx = np.ogrid[:image.height, :image.width]
    edge = np.minimum(xx + 1, image.width - xx) / max(1, image.width * .06)
    lower = np.clip((yy / image.height - .45) / .2, 0, 1)
    alpha = np.asarray(image.getchannel("A")) * (1 - lower * (1 - np.clip(edge, 0, 1)))
    image.putalpha(Image.fromarray(alpha.astype(np.uint8)))
    tile = Image.new("RGBA", DETAIL)
    tile.paste(image, ((DETAIL[0] - image.width) // 2, 4))
    return tile


def main(weights, sr_weights, originals):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    parser = ort.InferenceSession(str(weights), options, providers=["CPUExecutionProvider"])
    upscaler = cv2.dnn_superres.DnnSuperResImpl_create()
    upscaler.readModel(str(sr_weights))
    upscaler.setModel("edsr", 3)
    if cv2.ocl.useOpenCL():
        upscaler.setPreferableTarget(cv2.dnn.DNN_TARGET_OPENCL)

    roster = json.loads((ROOT / "content/assembly-directory.json").read_text(encoding="utf-8"))["members"]
    members = sorted((m for m in roster if m.get("photoUrl")), key=lambda m: int(m["id"]))
    rows = (len(members) + COLUMNS - 1) // COLUMNS
    atlas = Image.new("RGBA", (COLUMNS * TILE[0], rows * TILE[1]))
    destination = ROOT / "public/assembly"
    details = destination / "card-portraits"
    index = {}
    cache = ROOT / ".cache"
    cache.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=cache) as temporary:
        staging = Path(temporary)
        for i, member in enumerate(members):
            key = member["id"]
            source = originals / f"{key}.jpg"
            if not source.is_file():
                source = destination / f"portraits/{key}.jpg"
            with Image.open(source) as portrait:
                tile = portrait_tile(ImageOps.exif_transpose(portrait).convert("RGB"), parser, upscaler)
            tile.save(staging / f"{key}.webp", quality=87, method=6)
            atlas.paste(tile.resize(TILE, LANCZOS), ((i % COLUMNS) * TILE[0], (i // COLUMNS) * TILE[1]))
            index[key] = i
            if (i + 1) % 25 == 0:
                print(f"Prepared {i + 1}/{len(members)} portraits", flush=True)

        atlas.save(staging / "card-portraits.webp", quality=85, method=6)
        manifest = {"columns": COLUMNS, "width": TILE[0], "height": TILE[1], "tiles": index}
        serialized = json.dumps(manifest, separators=(",", ":")) + "\n"
        (staging / "card-portraits.json").write_text(serialized, encoding="utf-8")
        details.mkdir(exist_ok=True)
        for key in index:
            (staging / f"{key}.webp").replace(details / f"{key}.webp")
        (staging / "card-portraits.webp").replace(destination / "card-portraits.webp")
        (staging / "card-portraits.json").replace(ROOT / "src/app/institucije/skupstina/card-portraits.json")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("weights", type=Path)
    cli.add_argument("sr_weights", type=Path)
    cli.add_argument("--portraits-dir", type=Path, default=ROOT / "public/assembly/portraits")
    args = cli.parse_args()
    main(args.weights, args.sr_weights, args.portraits_dir)
