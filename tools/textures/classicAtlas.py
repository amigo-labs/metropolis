#!/usr/bin/env python3
# Authoring-time tool: brings an arena's Classic atlas back to the original's
# own resolution.
#
# The RE pipeline (tools/gfx/atlas_repack.py there) writes atlas-original.png
# as the source texels upscaled x4 with nearest neighbour, so that it shares the
# HD atlas's size. The client samples the Classic atlas as the original's D3D
# path does, bilinear without mipmaps (docs/specs/fcop-fidelity.md G3), and that
# only softens texels that are one texel wide: over a x4 block it is close to
# point sampling. This tool takes every fourth texel back out, after checking
# that each 4x4 block really is one colour, so nothing is lost. The pack layout
# and the UVs are unchanged (they are normalised); the file is a sixteenth of
# the pixels.
#
# Idempotent: an atlas already at a quarter of atlas.png's size is left alone.
#
# Requires: Pillow, numpy.
# Usage:    python3 tools/textures/classicAtlas.py [--check] [map ...]

import argparse
import glob
import os
import sys

import numpy as np
from PIL import Image

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS = os.path.join(REPO, "packages", "client", "public", "models")
SCALE = 4


def hd_size(folder: str) -> tuple[int, int]:
    for name in ("atlas.webp", "atlas.png"):
        path = os.path.join(folder, name)
        if os.path.isfile(path):
            return Image.open(path).size
    sys.exit(f"no HD atlas beside {folder}/atlas-original.png")


def main() -> int:
    p = argparse.ArgumentParser(description="Classic atlas at the original's resolution")
    p.add_argument("maps", nargs="*", help="arena ids (default: every arena with an atlas)")
    p.add_argument("--check", action="store_true", help="report only, write nothing")
    a = p.parse_args()
    maps = a.maps or sorted(
        os.path.basename(os.path.dirname(f))
        for f in glob.glob(os.path.join(MODELS, "*", "atlas-original.png"))
    )
    stale = 0
    for m in maps:
        folder = os.path.join(MODELS, m)
        path = os.path.join(folder, "atlas-original.png")
        image = Image.open(path).convert("RGB")
        hd = hd_size(folder)
        if image.size == (hd[0] // SCALE, hd[1] // SCALE):
            print(f"{m}: {image.size[0]}x{image.size[1]}, already the original's resolution")
            continue
        if image.size != hd:
            sys.exit(f"{m}: Classic atlas {image.size} is neither the HD atlas's {hd} nor a quarter")
        texels = np.asarray(image)
        h, w, _ = texels.shape
        blocks = texels.reshape(h // SCALE, SCALE, w // SCALE, SCALE, 3)
        if not (blocks == blocks[:, :1, :, :1]).all():
            sys.exit(f"{m}: Classic atlas is not a nearest x{SCALE} upscale, refusing to downsample")
        stale += 1
        if a.check:
            print(f"{m}: {w}x{h}, a x{SCALE} upscale")
            continue
        before = os.path.getsize(path)
        Image.fromarray(texels[::SCALE, ::SCALE]).save(path, optimize=True)
        print(f"{m}: {w}x{h} -> {w // SCALE}x{h // SCALE}, {before} -> {os.path.getsize(path)} bytes")
    return 1 if a.check and stale else 0


if __name__ == "__main__":
    sys.exit(main())
