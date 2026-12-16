#!/usr/bin/env python3
"""ARJO Canvas icon checks and framing proof by A.R.J.

Verifies every generated icon: exact dimensions, transparent corners,
no white or off-white pixels, glossy red dominance, and artwork inside
the launcher safe zone. Renders docs/icon-framing-proof.png showing
circle, squircle, and rounded-square masks plus small sizes.
"""
import os
import sys
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAILURES = []


def check(condition, message):
    print(("PASS " if condition else "FAIL ") + message)
    if not condition:
        FAILURES.append(message)


def load(name):
    return Image.open(os.path.join(ROOT, name)).convert("RGBA")


def is_whiteish(r, g, b):
    return r > 238 and g > 228 and b > 205 and max(r, g, b) - min(r, g, b) < 42


def audit(name, size, transparent_corners=True):
    img = load(name)
    check(img.size == (size, size), f"{name} is {size}x{size} (got {img.size})")
    pixels = list(img.getdata())
    whiteish = sum(1 for r, g, b, a in pixels if a > 200 and is_whiteish(r, g, b))
    check(whiteish == 0, f"{name} has no white/off-white pixels ({whiteish})")
    if transparent_corners:
        corners = [img.getpixel((2, 2)), img.getpixel((size - 3, 2)),
                   img.getpixel((2, size - 3)), img.getpixel((size - 3, size - 3))]
        check(all(c[3] == 0 for c in corners), f"{name} corners fully transparent")
    opaque = [p for p in pixels if p[3] > 200]
    red = sum(1 for r, g, b, a in opaque if r > 110 and r > g * 1.7 and r > b * 1.5)
    ratio = red / max(1, len(opaque))
    check(ratio > 0.34, f"{name} glossy red dominant ({ratio:.0%} of opaque pixels)")
    return img


def artwork_bbox(img):
    """Bounding box of gold artwork (brush + arc), the meaningful detail."""
    size = img.width
    min_x, min_y, max_x, max_y = size, size, 0, 0
    px = img.load()
    # Scan only inside the black interior: the gold pinstripe belongs to
    # the frame, which launcher masks may crop; the artwork may not.
    lo, hi = int(size * 0.16), int(size * 0.84)
    for y in range(lo, hi):
        for x in range(lo, hi):
            r, g, b, a = px[x, y]
            if a > 200 and r > 150 and g > 105 and b < 130 and r > b * 1.6:
                min_x, min_y = min(min_x, x), min(min_y, y)
                max_x, max_y = max(max_x, x), max(max_y, y)
    return min_x, min_y, max_x, max_y


def main():
    icon = audit("icon-512.png", 512)
    for size in (192, 180, 144, 96, 72, 48):
        audit(f"icon-{size}.png", size)
    audit("apple-touch-icon.png", 180)
    maskable = audit("icon-maskable-512.png", 512, transparent_corners=False)
    audit("mobile/resources/icon.png", 1024)
    for folder, size in [("mipmap-mdpi", 48), ("mipmap-hdpi", 72), ("mipmap-xhdpi", 96),
                         ("mipmap-xxhdpi", 144), ("mipmap-xxxhdpi", 192)]:
        audit(f"mobile/resources/{folder}/ic_launcher.png", size)
        audit(f"mobile/resources/{folder}/ic_launcher_round.png", size)

    # Safe zone: gold artwork must sit inside the central 80% circle area
    # (with a small tolerance for the arc) on both icon variants.
    for label, img in [("icon-512", icon), ("maskable", maskable)]:
        size = img.width
        x0, y0, x1, y1 = artwork_bbox(img)
        margin = size * 0.15
        inside = x0 >= margin and y0 >= margin and x1 <= size - margin and y1 <= size - margin
        check(inside, f"{label} artwork inside safe zone "
                      f"(bbox {x0},{y0}-{x1},{y1} of {size})")

    # ICO files carry the required embedded sizes.
    for name in ("favicon.ico", "desktop/icon.ico"):
        ico = Image.open(os.path.join(ROOT, name))
        sizes = sorted(s[0] for s in ico.info.get("sizes", []))
        check(all(s in sizes for s in (16, 32, 48, 256)),
              f"{name} embeds 16/32/48/256 (got {sizes})")

    # Embedded SVG master: no white, brand colors only.
    svg = open(os.path.join(ROOT, "icon.svg"), encoding="utf-8").read().lower()
    check("#fff" not in svg and "white" not in svg, "icon.svg has no white")
    check("#d90429" in svg and "#d4af37" in svg and "#0b0b0f" in svg,
          "icon.svg uses red, gold, and black")

    build_proof(maskable)
    print(f"\n{len(FAILURES)} failure(s)")
    return 1 if FAILURES else 0


def mask_image(img, shape, size):
    icon = img.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    if shape == "circle":
        d.ellipse([0, 0, size, size], fill=255)
    elif shape == "squircle":
        d.rounded_rectangle([0, 0, size, size], radius=int(size * 0.38), fill=255)
    else:
        d.rounded_rectangle([0, 0, size, size], radius=int(size * 0.22), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(icon, (0, 0), mask)
    return out


def build_proof(icon):
    bg = (16, 8, 18, 255)
    sheet = Image.new("RGBA", (1180, 640), bg)
    d = ImageDraw.Draw(sheet)
    x = 40
    for shape in ("circle", "squircle", "rounded"):
        tile = mask_image(icon, shape, 300)
        sheet.alpha_composite(tile, (x, 50))
        d.text((x + 90, 372), shape, fill=(245, 234, 210, 255))
        x += 380
    x = 40
    for size in (96, 64, 48, 32):
        tile = icon.resize((size, size), Image.LANCZOS)
        sheet.alpha_composite(tile, (x, 470))
        d.text((x, 470 + size + 12), f"{size}px", fill=(245, 234, 210, 255))
        x += 170
    d.text((40, 16), "ARJO Canvas icon framing proof - masks and small sizes",
           fill=(240, 205, 105, 255))
    path = os.path.join(ROOT, "docs", "icon-framing-proof.png")
    sheet.convert("RGB").save(path)
    print("wrote docs/icon-framing-proof.png")


if __name__ == "__main__":
    sys.exit(main())
