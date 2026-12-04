"""Builds labeled contact sheets of downloaded image candidates for manual review.

python3 scripts/contact_sheets.py [categoryId ...]
Reads data/sourcing/cache (filled by scripts/download-candidates.ts)
Writes data/sourcing/sheets/<category>-<n>.jpg
"""
import json
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAND = os.path.join(ROOT, "data/sourcing/candidates.json")
CACHE = os.path.join(ROOT, "data/sourcing/cache")
SHEETS = os.path.join(ROOT, "data/sourcing/sheets")
TILE_W, TILE_H, LABEL_H, COLS, PER_SHEET = 240, 180, 34, 7, 42


def cache_name(key, index):
    return f"{re.sub(r'[/.]', '__', key)}__{index}.jpg"


def main():
    only = sys.argv[1:]
    entries = json.load(open(CAND))
    os.makedirs(SHEETS, exist_ok=True)
    tiles_by_cat = {}
    for e in entries:
        if only and e["categoryId"] not in only:
            continue
        tiles = tiles_by_cat.setdefault(e["categoryId"], [])
        idx = len({t[0] for t in tiles})
        if not e["candidates"]:
            tiles.append((idx, None, f"{idx} {e['answer']} (none)"[:30]))
        for ci, _ in enumerate(e["candidates"]):
            label = f"{idx}{'abcdefgh'[ci]} {e['answer']}"[:30]
            tiles.append((idx, os.path.join(CACHE, cache_name(e["key"], ci)), label))
    font = ImageFont.load_default(size=15)
    for cat, tiles in tiles_by_cat.items():
        for s in range(0, len(tiles), PER_SHEET):
            chunk = tiles[s : s + PER_SHEET]
            rows = (len(chunk) + COLS - 1) // COLS
            sheet = Image.new("RGB", (COLS * TILE_W, rows * (TILE_H + LABEL_H)), "white")
            draw = ImageDraw.Draw(sheet)
            for i, (_, path, label) in enumerate(chunk):
                x, y = (i % COLS) * TILE_W, (i // COLS) * (TILE_H + LABEL_H)
                if path and os.path.exists(path):
                    im = Image.open(path).convert("RGB")
                    im.thumbnail((TILE_W, TILE_H))
                    sheet.paste(im, (x + (TILE_W - im.width) // 2, y + (TILE_H - im.height) // 2))
                else:
                    draw.text((x + 10, y + 80), "MISSING", fill="red", font=font)
                draw.text((x + 4, y + TILE_H + 6), label, fill="black", font=font)
                draw.rectangle([x, y, x + TILE_W - 1, y + TILE_H + LABEL_H - 1], outline="#999")
            sheet.save(os.path.join(SHEETS, f"{cat}-{s // PER_SHEET}.jpg"), "JPEG", quality=72)
        print(cat, len(tiles))


if __name__ == "__main__":
    main()
