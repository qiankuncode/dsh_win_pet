#!/usr/bin/env python3
"""Draw the paw icon used by the Windows tray and the shortcut.

No external artwork is used: the paw is drawn from ellipses and exported as a
multi-resolution .ico plus a 256px .png.
"""

from pathlib import Path

from PIL import Image, ImageDraw

BASE = 1024
SUPERSAMPLE = 3
OUTLINE_WIDTH = 34
OUTLINE = (43, 43, 46, 255)
FILL = (255, 255, 255, 255)

# Paw geometry in 1024-space: one main pad and four toe beans.
SHAPES = [
    (242, 470, 782, 900),
    (150, 320, 330, 560),
    (350, 200, 540, 460),
    (560, 170, 750, 430),
    (760, 300, 930, 540),
]


def inflate(box, delta):
    return (box[0] - delta, box[1] - delta, box[2] + delta, box[3] + delta)


def main():
    here = Path(__file__).resolve().parent
    assets = here.parent / "assets"
    assets.mkdir(parents=True, exist_ok=True)

    scale = SUPERSAMPLE
    canvas = Image.new("RGBA", (BASE * scale, BASE * scale), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    # Dark shapes slightly larger than the white ones; drawing every outline
    # first lets overlapping beans merge into one silhouette.
    for box in SHAPES:
        draw.ellipse([v * scale for v in inflate(box, OUTLINE_WIDTH)], fill=OUTLINE)
    for box in SHAPES:
        draw.ellipse([v * scale for v in box], fill=FILL)

    master = canvas.resize((BASE, BASE), Image.LANCZOS)
    master.save(assets / "paw.png", optimize=True)

    small = master.resize((256, 256), Image.LANCZOS)
    sizes = [(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128), (256, 256)]
    small.save(assets / "paw.ico", format="ICO", sizes=sizes)
    print(f"wrote {assets / 'paw.ico'} and {assets / 'paw.png'}")


if __name__ == "__main__":
    main()
