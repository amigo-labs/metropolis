#!/usr/bin/env python3
# Authoring-time tool: the HD variant of every model's texture pages.
#
# The arenas' terrain has an HD atlas (x4 Real-ESRGAN, the Textures option of
# ADR-005); the models on it — units, the X1, scenery, Props, pickups, lifts,
# rounds — had only the original's pages, so HD drew a sharp floor under soft
# models. This tool upscales the pages each model .glb embeds the same way and
# writes them beside the models for the client to read when HD is chosen
# (packages/client/src/render/modelHd.ts):
#
#   packages/client/public/models/hd/<key>.webp   one per distinct atlas
#   packages/client/public/models/hd/index.json   model path -> key
#
# The .glb files are not touched. Many models embed the same pages (233 models,
# 71 distinct atlases), so the files are keyed by the atlas's content.
#
# What the upscale must keep (docs/specs/assets.md §3):
# - A page's alpha is a code (0 the key, 128 a bit-15 texel, 255 solid), so it
#   is upscaled with nearest neighbour, never by the model.
# - Key texels are black and an `add` face adds them as they are: they get the
#   original's colour back after the upscale. Before it, the colours around a
#   cut-out are spread into the key so the model does not ring black into the
#   texels that are drawn.
# - Pages are upscaled one 256-texel page at a time, so nothing bleeds from a
#   page into its neighbour in the atlas.
#
# Upscaled pages are cached under tools/textures/_local/hd-models/ (git-ignored),
# so a second run only encodes.
#
# Requires: Pillow, numpy, torch, spandrel, and the Real-ESRGAN x4plus weights
# (RealESRGAN_x4plus.pth, github.com/xinntao/Real-ESRGAN releases v0.1.0).
# Usage:    python3 tools/textures/hdModels.py --weights RealESRGAN_x4plus.pth
#           python3 tools/textures/hdModels.py --check     (index up to date?)

import argparse
import glob
import hashlib
import io
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS = os.path.join(REPO, "packages", "client", "public", "models")
OUT = os.path.join(MODELS, "hd")
CACHE = os.path.join(REPO, "tools", "textures", "_local", "hd-models")
FOLDERS = ("units", "fx", "props", "pa-props")
PAGE = 256
SCALE = 4


def embedded_atlas(path: str):
    """The first embedded image of a .glb as RGBA texels, or None."""
    data = open(path, "rb").read()
    (json_len,) = struct.unpack("<I", data[12:16])
    doc = json.loads(data[20 : 20 + json_len])
    chunk = data[20 + json_len + 8 :]
    for image in doc.get("images", []):
        if "bufferView" not in image:
            continue
        view = doc["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        raw = chunk[start : start + view["byteLength"]]
        return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).copy()
    return None


def key_of(texels: np.ndarray) -> str:
    h = hashlib.sha1()
    h.update(struct.pack("<II", texels.shape[1], texels.shape[0]))
    h.update(texels.tobytes())
    return h.hexdigest()[:16]


def spread_into_key(rgb: np.ndarray, alpha: np.ndarray, rounds: int = 8) -> np.ndarray:
    """Fills key texels with the mean of their drawn neighbours, a ring a round."""
    out = rgb.astype(np.float32)
    known = alpha > 0
    for _ in range(rounds):
        if known.all():
            break
        total = np.zeros_like(out)
        count = np.zeros(known.shape, dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                k = np.roll(np.roll(known, dy, 0), dx, 1)
                c = np.roll(np.roll(out, dy, 0), dx, 1)
                if dy == 1:
                    k[0] = False
                if dy == -1:
                    k[-1] = False
                if dx == 1:
                    k[:, 0] = False
                if dx == -1:
                    k[:, -1] = False
                total += c * k[..., None]
                count += k
        grow = ~known & (count > 0)
        out[grow] = total[grow] / count[grow][:, None]
        known = known | grow
    return np.clip(np.rint(out), 0, 255).astype(np.uint8)


class Upscaler:
    def __init__(self, weights: str):
        import torch
        from spandrel import ModelLoader

        self.torch = torch
        self.model = ModelLoader().load_from_file(weights).eval()
        if self.model.scale != SCALE:
            sys.exit(f"{weights}: a x{self.model.scale} model, need x{SCALE}")

    def rgb(self, texels: np.ndarray) -> np.ndarray:
        torch = self.torch
        x = torch.from_numpy(texels.copy()).permute(2, 0, 1).float().div(255)[None]
        with torch.no_grad():
            y = self.model(x)[0].clamp(0, 1).permute(1, 2, 0).numpy()
        return np.rint(y * 255).astype(np.uint8)


def hd_page(page: np.ndarray, upscaler) -> np.ndarray:
    """One page (h x w x RGBA) at x4, from the cache or the model."""
    name = hashlib.sha1(struct.pack("<II", page.shape[1], page.shape[0]) + page.tobytes()).hexdigest()
    cached = os.path.join(CACHE, f"{name}.png")
    if os.path.isfile(cached):
        return np.asarray(Image.open(cached).convert("RGBA"))
    if upscaler is None:
        sys.exit("a page is not in the cache: run with --weights")
    alpha = page[..., 3]
    nearest = page.repeat(SCALE, 0).repeat(SCALE, 1)
    if (alpha == 0).all():
        out = nearest
    else:
        rgb = upscaler.rgb(spread_into_key(page[..., :3], alpha))
        out = np.dstack([rgb, nearest[..., 3]])
        key = nearest[..., 3] == 0
        out[key, :3] = nearest[key, :3]
    os.makedirs(CACHE, exist_ok=True)
    Image.fromarray(out, "RGBA").save(cached)
    return out


def hd_atlas(texels: np.ndarray, upscaler) -> np.ndarray:
    pages = [
        hd_page(np.ascontiguousarray(texels[:, x : x + PAGE]), upscaler)
        for x in range(0, texels.shape[1], PAGE)
    ]
    return np.concatenate(pages, axis=1)


def models() -> list[str]:
    out = []
    for folder in FOLDERS:
        out += glob.glob(os.path.join(MODELS, folder, "**", "*.glb"), recursive=True)
    return sorted(os.path.relpath(p, MODELS).replace(os.sep, "/") for p in out)


def main() -> int:
    p = argparse.ArgumentParser(description="HD variant of the models' texture pages")
    p.add_argument("--weights", help="RealESRGAN_x4plus.pth; omit to encode from the cache only")
    p.add_argument("--check", action="store_true", help="fail if index.json does not match the models")
    p.add_argument("--threads", type=int, default=0)
    p.add_argument("--quality", type=int, default=90, help="WebP colour quality (alpha is lossless)")
    a = p.parse_args()

    index: dict[str, str] = {}
    atlases: dict[str, np.ndarray] = {}
    for rel in models():
        texels = embedded_atlas(os.path.join(MODELS, rel))
        if texels is None:
            continue
        key = key_of(texels)
        index[rel] = key
        atlases.setdefault(key, texels)

    index_path = os.path.join(OUT, "index.json")
    if a.check:
        have = json.load(open(index_path)) if os.path.isfile(index_path) else None
        missing = [k for k in atlases if not os.path.isfile(os.path.join(OUT, f"{k}.webp"))]
        if have != index or missing:
            print(f"stale: index {'differs' if have != index else 'matches'}, {len(missing)} atlases missing")
            return 1
        print(f"up to date: {len(index)} models, {len(atlases)} atlases")
        return 0

    upscaler = None
    if a.weights:
        if a.threads:
            import torch

            torch.set_num_threads(a.threads)
        upscaler = Upscaler(a.weights)
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for n, (key, texels) in enumerate(sorted(atlases.items())):
        out = hd_atlas(texels, upscaler)
        path = os.path.join(OUT, f"{key}.webp")
        # Lossy colour, lossless alpha: lossless, the 69 atlases are about 90 MB.
        # The colour is a model's guess already; the alpha is the code.
        Image.fromarray(out, "RGBA").save(
            path, "WEBP", quality=a.quality, alpha_quality=100, method=6, exact=True
        )
        back = np.asarray(Image.open(path).convert("RGBA"))
        if back.shape != out.shape or not (back[..., 3] == out[..., 3]).all():
            sys.exit(f"{key}: the WebP does not keep the alpha codes")
        total += os.path.getsize(path)
        print(f"[{n + 1}/{len(atlases)}] {key} {out.shape[1]}x{out.shape[0]} {os.path.getsize(path)} bytes", flush=True)
    for stale in glob.glob(os.path.join(OUT, "*.webp")):
        if os.path.splitext(os.path.basename(stale))[0] not in atlases:
            os.remove(stale)
            print("removed", os.path.basename(stale))
    with open(index_path, "w") as f:
        json.dump(index, f, indent=1, sort_keys=True)
        f.write("\n")
    print(f"{len(index)} models, {len(atlases)} atlases, {total} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
