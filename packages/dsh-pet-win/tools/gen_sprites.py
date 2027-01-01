#!/usr/bin/env python3
"""Extract the pet sprite grids from the retired web client into app resources.

The web pet in ../dsh-pet/legacy/client.js remains the single source of truth for
the 20x20 pixel art; this script turns its JS literals into plain JSON the native
app loads at launch.
"""

import json
import re
import sys


def block(source, name):
    start = source.index("const " + name + " = {")
    return source[start:].split("\n    };", 1)[0]


def parse_grids(source):
    grids = {}
    current = None
    for line in source.splitlines():
        match = re.match(r"\s*(\w+): \[", line)
        if match:
            current = match.group(1)
            grids[current] = []
            continue
        if current is None:
            continue
        for row in re.findall(r"'([^']*)'", line):
            if len(row) == 20:
                grids[current].append(row)
    return grids


def main():
    source_path = sys.argv[1]
    target_path = sys.argv[2]
    with open(source_path, "r", encoding="utf-8") as handle:
        source = handle.read()

    palettes = {}
    for name, palette in re.findall(r"\n      (\w+): \{ ([^}]*)\},", source):
        colors = dict(re.findall(r"(\w): '(#[0-9A-Fa-f]{6})'", palette))
        if colors:
            palettes[name] = colors

    payload = {
        "palettes": palettes,
        "idle": parse_grids(block(source, "SPRITES")),
        "working": parse_grids(block(source, "SPRITES_WORKING")),
    }

    for group in ("idle", "working"):
        for name, rows in payload[group].items():
            if len(rows) != 20 or any(len(row) != 20 for row in rows):
                raise SystemExit(f"bad sprite {group}/{name}")

    with open(target_path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
    print(f"sprites: {len(payload['idle'])} idle, {len(payload['working'])} working -> {target_path}")


if __name__ == "__main__":
    main()
