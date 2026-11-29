#!/usr/bin/env python3
"""
Generates all Android launcher icons (legacy, round, adaptive foreground) and splash
assets from public/app_icon.png so the installed Android app logo matches the exact
Synco home screen icon instead of Capacitor's default placeholder icon.
"""
import os
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw
except ImportError:
    print("Pillow not installed; install with `pip install pillow`.", file=sys.stderr)
    sys.exit(1)


ROOT = Path(__file__).resolve().parent.parent
SRC_ICON = ROOT / "public" / "app_icon.png"
RES_DIR = ROOT / "android" / "app" / "src" / "main" / "res"

LEGACY_SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

FOREGROUND_SIZES = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}

ADAPTIVE_XML = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
"""

BG_COLOR_XML = """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
</resources>
"""


def make_square_icon(img: Image.Image, size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    inner = int(size * 0.86)
    resized = img.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (size - inner) // 2
    canvas.alpha_composite(resized, (offset, offset))
    return canvas


def make_round_icon(img: Image.Image, size: int) -> Image.Image:
    square = make_square_icon(img, size)
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(square, (0, 0), mask)
    return out


def make_adaptive_foreground(img: Image.Image, size: int) -> Image.Image:
    # Adaptive icon safe zone is inner 66% (72dp inside 108dp canvas)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = int(size * 0.62)
    resized = img.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (size - inner) // 2
    canvas.alpha_composite(resized, (offset, offset))
    return canvas


def main() -> None:
    if not SRC_ICON.exists():
        print(f"Missing source icon: {SRC_ICON}", file=sys.stderr)
        sys.exit(1)
    if not RES_DIR.exists():
        print(f"Missing Android res directory: {RES_DIR}", file=sys.stderr)
        sys.exit(1)

    source = Image.open(SRC_ICON).convert("RGBA")

    for folder, size in LEGACY_SIZES.items():
        target_dir = RES_DIR / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        make_square_icon(source, size).save(target_dir / "ic_launcher.png", "PNG")
        make_round_icon(source, size).save(target_dir / "ic_launcher_round.png", "PNG")

    for folder, size in FOREGROUND_SIZES.items():
        target_dir = RES_DIR / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        make_adaptive_foreground(source, size).save(
            target_dir / "ic_launcher_foreground.png", "PNG"
        )

    anydpi = RES_DIR / "mipmap-anydpi-v26"
    anydpi.mkdir(parents=True, exist_ok=True)
    (anydpi / "ic_launcher.xml").write_text(ADAPTIVE_XML, encoding="utf-8")
    (anydpi / "ic_launcher_round.xml").write_text(ADAPTIVE_XML, encoding="utf-8")

    values = RES_DIR / "values"
    values.mkdir(parents=True, exist_ok=True)
    (values / "ic_launcher_background.xml").write_text(BG_COLOR_XML, encoding="utf-8")

    # Replace default splash PNGs with clean dark Synco branded splash
    for splash_path in RES_DIR.glob("drawable*/splash.png"):
        with Image.open(splash_path) as existing:
            w, h = existing.size
        splash = Image.new("RGBA", (w, h), (5, 5, 5, 255))
        logo_size = min(w, h) // 4
        badge = make_square_icon(source, logo_size)
        mask = Image.new("L", (logo_size, logo_size), 0)
        ImageDraw.Draw(mask).rounded_rectangle(
            (0, 0, logo_size - 1, logo_size - 1),
            radius=logo_size // 5,
            fill=255,
        )
        rounded_badge = Image.new("RGBA", (logo_size, logo_size), (0, 0, 0, 0))
        rounded_badge.paste(badge, (0, 0), mask)
        splash.alpha_composite(rounded_badge, ((w - logo_size) // 2, (h - logo_size) // 2))
        splash.save(splash_path, "PNG")

    print("Successfully generated Synco Android launcher icons and splash screens.")


if __name__ == "__main__":
    main()
