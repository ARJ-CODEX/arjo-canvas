#!/usr/bin/env python3
"""ARJO Canvas icon generator by A.R.J.

Flat 2D artwork: a bold glossy red frame, glossy black only inside the
frame, a shiny gold paintbrush laying a vivid red stroke across a gold
canvas arc. Transparent outside the frame, no white or off-white anywhere,
and all meaningful artwork sits inside the launcher safe zone so circle,
squircle, and rounded-square masks never crop it.
"""
from PIL import Image, ImageDraw
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 2048  # supersample master, downscaled for clean edges

RED_BRIGHT = (255, 51, 85, 255)
RED = (217, 4, 41, 255)
RED_DARK = (143, 2, 28, 255)
RED_DEEP = (74, 1, 16, 255)
BLACK = (11, 11, 15, 255)
BLACK_SOFT = (24, 16, 26, 255)
GOLD_LIGHT = (240, 205, 105, 255)
GOLD = (212, 175, 55, 255)
GOLD_DARK = (168, 132, 42, 255)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(4))


def vertical_gradient(size, stops):
    """stops: list of (position 0..1, rgba)."""
    img = Image.new("RGBA", (1, size))
    px = img.load()
    for y in range(size):
        t = y / max(1, size - 1)
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                px[0, y] = lerp(c0, c1, (t - p0) / max(1e-6, p1 - p0))
                break
        else:
            px[0, y] = stops[-1][1]
    return img.resize((size, size))


def rounded_mask(size, box, radius):
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
    return mask


def paint_frame(img, inset_ratio, radius_ratio, full_bleed=False):
    size = img.width
    inset = 0 if full_bleed else int(size * inset_ratio)
    box = [inset, inset, size - inset, size - inset]
    radius = int(size * radius_ratio)
    red = vertical_gradient(size, [(0.0, RED_BRIGHT), (0.45, RED), (1.0, RED_DEEP)])
    img.paste(red, (0, 0), rounded_mask(size, box, radius))
    d = ImageDraw.Draw(img)
    # Glossy sheen: a soft diagonal highlight band clipped to the frame.
    sheen = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sheen)
    sd.polygon([(inset, inset), (size * 0.72, inset), (size * 0.30, size * 0.46),
                (inset, size * 0.46)], fill=(255, 120, 145, 70))
    sheen.putalpha(Image.composite(sheen.split()[3], Image.new("L", (size, size), 0),
                                   rounded_mask(size, box, radius)))
    img.alpha_composite(sheen)
    # Gold pinstripe just inside the red frame.
    pin = int(size * 0.018)
    d.rounded_rectangle([box[0] + pin, box[1] + pin, box[2] - pin, box[3] - pin],
                        radius=max(8, radius - pin), outline=GOLD, width=max(4, int(size * 0.012)))
    # Glossy black interior.
    inner = int(size * (0.155 if not full_bleed else 0.17))
    ibox = [inner, inner, size - inner, size - inner]
    iradius = int(size * 0.14)
    black = vertical_gradient(size, [(0.0, BLACK_SOFT), (1.0, BLACK)])
    img.paste(black, (0, 0), rounded_mask(size, ibox, iradius))
    return ibox


def draw_artwork(img, scale=1.0):
    """Gold brush laying a bold red stroke; centred, safe-zone sized."""
    size = img.width
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = size / 2, size / 2

    def pt(x, y):
        return (cx + (x - 0.5) * size * scale, cy + (y - 0.5) * size * scale)

    def w(v):
        return max(2, int(v * size * scale))

    # Gold canvas arc behind the stroke (an easel-like open frame).
    arc_box = [pt(0.235, 0.235), pt(0.765, 0.765)]
    d.arc([arc_box[0][0], arc_box[0][1], arc_box[1][0], arc_box[1][1]],
          start=118, end=402, fill=GOLD, width=w(0.030))
    # Bold red paint stroke: a sweeping S-curve of overlapping discs.
    points = []
    for i in range(121):
        t = i / 120
        x = 0.30 + 0.36 * t
        y = 0.66 - 0.26 * t + 0.105 * math.sin(t * math.pi * 1.35)
        points.append((x, y))
    for i, (x, y) in enumerate(points):
        t = i / (len(points) - 1)
        r = (0.026 + 0.044 * math.sin(min(1.0, t * 1.15) * math.pi)) * size * scale
        px, py = pt(x, y)
        color = lerp(RED_DARK, RED_BRIGHT, t)
        d.ellipse([px - r, py - r, px + r, py + r], fill=color)
    # Paint splatter dots in gold and red.
    for (x, y, r, color) in [(0.285, 0.735, 0.020, GOLD_LIGHT), (0.345, 0.775, 0.013, RED_BRIGHT),
                             (0.255, 0.585, 0.012, GOLD)]:
        px, py = pt(x, y)
        rr = r * size * scale
        d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=color)

    # Paintbrush diagonal, tip at the end of the stroke (upper right).
    tip = pt(0.635, 0.430)
    angle = math.radians(-42)  # handle rises to the upper right
    ux, uy = math.cos(angle), math.sin(angle)      # along handle
    vx, vy = -uy, ux                                # across handle

    def bp(along, across):
        return (tip[0] + (ux * along + vx * across) * size * scale,
                tip[1] + (uy * along + vy * across) * size * scale)

    # Bristles (red paint loaded).
    d.polygon([bp(0.0, 0.0), bp(0.085, 0.040), bp(0.105, 0.0), bp(0.085, -0.040)],
              fill=RED)
    d.polygon([bp(0.0, 0.0), bp(0.085, 0.040), bp(0.105, 0.0)], fill=RED_BRIGHT)
    # Ferrule (dark gold band).
    d.polygon([bp(0.085, 0.040), bp(0.150, 0.036), bp(0.150, -0.036), bp(0.085, -0.040)],
              fill=GOLD_DARK)
    d.line([bp(0.112, 0.039), bp(0.112, -0.039)], fill=GOLD_LIGHT, width=w(0.008))
    # Handle (shiny gold, tapered, rounded end).
    d.polygon([bp(0.150, 0.034), bp(0.255, 0.017), bp(0.255, -0.017), bp(0.150, -0.034)],
              fill=GOLD)
    end = bp(0.263, 0.0)
    r = 0.018 * size * scale
    d.ellipse([end[0] - r, end[1] - r, end[0] + r, end[1] + r], fill=GOLD)
    # Handle gloss line.
    d.line([bp(0.165, 0.016), bp(0.245, 0.007)], fill=GOLD_LIGHT, width=w(0.010))
    img.alpha_composite(layer)


def master(maskable=False):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    if maskable:
        paint_frame(img, 0, 0.0, full_bleed=True)
        draw_artwork(img, scale=0.86)
    else:
        paint_frame(img, 0.055, 0.215)
        draw_artwork(img, scale=1.0)
    return img


def save(img, name, size):
    out = img.resize((size, size), Image.LANCZOS)
    path = os.path.join(ROOT, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out.save(path)
    print("wrote", name, size)
    return out


def main():
    icon = master()
    maskable = master(maskable=True)
    for size in (512, 192, 180, 144, 96, 72, 48):
        save(icon, f"icon-{size}.png", size)
    save(icon, "apple-touch-icon.png", 180)
    save(maskable, "icon-maskable-512.png", 512)
    # Windows ICO with embedded sizes.
    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    icon.resize((256, 256), Image.LANCZOS).save(
        os.path.join(ROOT, "favicon.ico"), sizes=ico_sizes)
    icon.resize((256, 256), Image.LANCZOS).save(
        os.path.join(ROOT, "desktop", "icon.ico"), sizes=ico_sizes)
    print("wrote favicon.ico and desktop/icon.ico")
    # Android adaptive icon layers + legacy mipmaps.
    bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    paint_frame(bg, 0, 0.0, full_bleed=True)
    save(bg, "mobile/resources/icon-background.png", 1024)
    fg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw_artwork(fg, scale=0.92)
    save(fg, "mobile/resources/icon-foreground.png", 1024)
    save(icon, "mobile/resources/icon.png", 1024)
    for folder, size in [("mipmap-mdpi", 48), ("mipmap-hdpi", 72), ("mipmap-xhdpi", 96),
                         ("mipmap-xxhdpi", 144), ("mipmap-xxxhdpi", 192)]:
        save(icon, f"mobile/resources/{folder}/ic_launcher.png", size)
        save(icon, f"mobile/resources/{folder}/ic_launcher_round.png", size)
        save(fg, f"mobile/resources/{folder}/ic_launcher_foreground.png", size * 2)


if __name__ == "__main__":
    main()
