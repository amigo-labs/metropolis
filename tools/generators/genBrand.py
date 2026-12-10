#!/usr/bin/env python3
# Processes the committed brand source art (assets/brand/) into the runtime
# assets the client ships: the menu backdrop. (The app icons are drawn in
# assets/brand/icon.svg and rendered by tools/generators/genIcons.ts.)
#
# The sources are Gemini-generated art provided by the project owner as CC0
# (see CREDITS.md). This runs at AUTHORING time only, like the other generators
# in tools/generators; the emitted files under packages/client/public/ are the
# committed artifacts, so the deploy/CI path never needs Python or Pillow.
#
# What it does:
#   - wallpaper -> a JPEG menu backdrop; the "FUTURE COP" sign (an EA trademark
#     the project must not display) is blurred into an illegible glow.
#
# Requires Pillow:  pip install pillow
# Usage:            python3 tools/generators/genBrand.py

from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "assets" / "brand"
PUBLIC = ROOT / "packages" / "client" / "public"

# --- menu backdrop -----------------------------------------------------------

wallpaper = Image.open(SRC / "wallpaper.png").convert("RGB")
# Blur the "FUTURE COP" sign (left-centre) so the trademark text is unreadable
# while the panel still reads as a lit sign.
FUTURE_COP_BOX = (176, 384, 236, 414)
region = wallpaper.crop(FUTURE_COP_BOX).filter(ImageFilter.GaussianBlur(7))
wallpaper.paste(region, FUTURE_COP_BOX)
(PUBLIC / "bg").mkdir(parents=True, exist_ok=True)
wallpaper.save(PUBLIC / "bg" / "menu.jpg", quality=82, optimize=True, progressive=True)
print(f"wrote bg/menu.jpg ({wallpaper.width}x{wallpaper.height})")
