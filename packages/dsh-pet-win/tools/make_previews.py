#!/usr/bin/env python3
"""Compose the README preview images from a --selftest capture directory.

Usage:
    python tools/make_previews.py [selftest-output-dir]
"""

import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[2]
OUT = PROJECT / "docs"
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / "dsh-pet-selftest"


def load_font(size, bold=False):
    names = ["msyhbd.ttc", "msyh.ttc"] if bold else ["msyh.ttc", "segoeui.ttf"]
    for name in names:
        path = Path("C:/Windows/Fonts") / name
        if path.exists():
            try:
                return ImageFont.truetype(str(path), size)
            except OSError:
                pass
    return ImageFont.load_default()


def gradient(size, top, bottom):
    width, height = size
    image = Image.new("RGBA", size)
    draw = ImageDraw.Draw(image)
    for y in range(height):
        ratio = y / max(1, height - 1)
        color = tuple(round(top[i] + (bottom[i] - top[i]) * ratio) for i in range(3)) + (255,)
        draw.line([(0, y), (width, y)], fill=color)
    return image


def paste_center(canvas, image, box):
    x, y, width, height = box
    canvas.alpha_composite(image, (x + (width - image.width) // 2, y + (height - image.height) // 2))


def make_hero():
    width, height = 760, 600
    canvas = gradient((width, height), (233, 241, 255), (250, 238, 247))
    panel = Image.open(SRC / "panel-normal.png").convert("RGBA")
    panel = panel.resize((panel.width * 2, panel.height * 2), Image.LANCZOS)
    pet = Image.open(SRC / "pet-working-pikachu.png").convert("RGBA")
    pet = pet.resize((216, 216), Image.NEAREST)

    panel_x = width - 40 - panel.width
    panel_y = 68
    canvas.alpha_composite(panel, (panel_x, panel_y))
    pet_x = panel_x + panel.width - pet.width
    pet_y = panel_y + panel.height + 14
    canvas.alpha_composite(pet, (pet_x, pet_y))

    draw = ImageDraw.Draw(canvas)
    draw.text((38, height - 58), "DSH Pet · Windows", font=load_font(19, True), fill=(78, 90, 124))
    draw.text((38, height - 30), "DeepSeek Harness desktop companion", font=load_font(11), fill=(126, 138, 166))
    OUT.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(OUT / "preview.png")


def make_pet_states():
    catalog = [
        ("pikachu", "皮卡丘"),
        ("bulbasaur", "妙蛙种子"),
        ("charmander", "小火龙"),
        ("squirtle", "杰尼龟"),
        ("jigglypuff", "胖丁"),
        ("snorlax", "卡比兽"),
    ]
    extra = [
        ("pet-working-pikachu.png", "皮卡丘 · 进行中"),
        ("pet-waiting-jigglypuff.png", "胖丁 · 等待交互"),
        ("pet-done-pikachu.png", "皮卡丘 · 完成动画"),
    ]
    cell_width, cell_height = 132, 150
    width, height = 6 * cell_width + 40, 2 * cell_height + 40
    canvas = gradient((width, height), (248, 249, 252), (235, 241, 251))
    draw = ImageDraw.Draw(canvas)
    label_font = load_font(12)

    for column, (pet_id, label) in enumerate(catalog):
        image = Image.open(SRC / f"pet-idle-{pet_id}.png").convert("RGBA")
        x = 20 + column * cell_width
        paste_center(canvas, image, (x, 16, cell_width, 112))
        draw.text((x + cell_width // 2, 132), label, font=label_font, fill=(62, 68, 84), anchor="ma")

    for column, (file_name, label) in enumerate(extra):
        image = Image.open(SRC / file_name).convert("RGBA")
        x = 20 + column * cell_width
        y = 20 + cell_height
        paste_center(canvas, image, (x, y, cell_width, 112))
        draw.text((x + cell_width // 2, y + 116), label, font=label_font, fill=(62, 68, 84), anchor="ma")

    OUT.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(OUT / "pet-states.png")


def make_panel_states():
    samples = [
        ("panel-normal.png", "正常状态"),
        ("panel-warning.png", "阈值告警（橙色）"),
        ("panel-critical.png", "严重告警（红色）"),
        ("panel-offline.png", "DSH 未运行"),
        ("panel-dark.png", "深色主题"),
    ]
    pad, gap_x, gap_y, label_height = 28, 36, 22, 26
    col_width = 285
    row_height = label_height + 120
    width = pad * 2 + col_width * 2 + gap_x
    height = pad * 2 + row_height * 3 + gap_y * 2
    canvas = gradient((width, height), (248, 249, 252), (236, 241, 250))
    draw = ImageDraw.Draw(canvas)
    label_font = load_font(13, True)

    for index, (file_name, label) in enumerate(samples):
        column, row = index % 2, index // 2
        x = pad + column * (col_width + gap_x)
        y = pad + row * (row_height + gap_y)
        draw.text((x, y), label, font=label_font, fill=(58, 64, 82))
        image = Image.open(SRC / file_name).convert("RGBA")
        if file_name == "panel-dark.png":
            backdrop = Image.new("RGBA", (col_width, 120), (24, 26, 34, 255))
            canvas.alpha_composite(backdrop, (x - 2, y + label_height - 2))
        canvas.alpha_composite(image, (x, y + label_height))

    OUT.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(OUT / "panel-states.png")


def make_screenshot_states():
    pad, gap, label_height = 28, 24, 26
    inner_width = 900
    top = Image.open(SRC / "shot-annotate.png").convert("RGBA")
    top = top.resize((inner_width, round(top.height * inner_width / top.width)), Image.LANCZOS)
    output = Image.open(SRC / "shot-output.png").convert("RGBA")
    output_width = 600
    output = output.resize((output_width, round(output.height * output_width / output.width)), Image.LANCZOS)
    settings = Image.open(SRC / "shot-settings.png").convert("RGBA")
    settings_width = inner_width - output_width - gap
    settings = settings.resize((settings_width, round(settings.height * settings_width / settings.width)), Image.LANCZOS)

    width = inner_width + pad * 2
    height = pad + label_height + top.height + gap + label_height + max(output.height, settings.height) + pad
    canvas = gradient((width, height), (248, 249, 252), (235, 241, 251))
    draw = ImageDraw.Draw(canvas)
    font = load_font(13, True)

    y = pad
    draw.text((pad, y), "框选松开进入标注：工具 / 颜色 / 粗细 / 撤销重做 / 保存与复制", font=font, fill=(58, 64, 82))
    y += label_height
    canvas.alpha_composite(top, (pad, y))
    y += top.height + gap
    draw.text((pad, y), "双击选区导出并复制（裁剪图）", font=font, fill=(58, 64, 82))
    draw.text((pad + output_width + gap, y), "截图快捷键录制小窗", font=font, fill=(58, 64, 82))
    y += label_height
    canvas.alpha_composite(output, (pad, y))
    canvas.alpha_composite(settings, (pad + output_width + gap, y))

    OUT.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(OUT / "screenshot-flow.png")


def main():
    if not SRC.is_dir():
        raise SystemExit(f"selftest directory not found: {SRC}")
    make_hero()
    make_pet_states()
    make_panel_states()
    make_screenshot_states()
    print(f"previews written to {OUT}")


if __name__ == "__main__":
    main()
