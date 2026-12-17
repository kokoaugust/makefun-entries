#!/usr/bin/env python3
"""Night Shift Operator - Retro-Futuristic Mission Patch.

Procedural PIL artwork: 1024x1024 PNG, high-contrast sleeve patch
for an autonomous AI night-shift operator. Bold robot-eye emblem,
crescent moon, orbiting satellite, large crisp lettering.
"""
import math
import os
import random

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:  # pragma: no cover
    raise SystemExit("Pillow is required to render this entry")


# --- palette: deliberate, high contrast, retro-future ---
BG = (7, 10, 30)          # deep space navy
PATCH = (13, 27, 77)      # inner patch navy
PATCH_DEEP = (9, 18, 55)
ORANGE = (255, 122, 26)   # retro sunset orange
GOLD = (255, 201, 60)     # mission gold
CREAM = (255, 244, 214)   # lettering cream
CYAN = (54, 224, 255)     # robot eye cyan
TEAL = (0, 201, 167)
WHITE = (255, 255, 255)
INK = (5, 8, 24)

SCALE = 2
S = 1024 * SCALE


def s(v):
    return int(round(v * SCALE))


def get_font(size):
    """Large crisp font: Pillow's scalable default first, then DejaVu."""
    size = s(size)
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        pass
    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        try:
            return ImageFont.truetype(path, size)
        except Exception:
            continue
    return ImageFont.load_default()


def centered_text(draw, cx, y, text, font, fill, stroke_fill=INK, stroke=6):
    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=s(stroke))
    w = bbox[2] - bbox[0]
    h = bbox[3] - bbox[1]
    x = s(cx) - w // 2 - bbox[0]
    draw.text((x, s(y) - bbox[1]), text, font=font, fill=fill,
              stroke_width=s(stroke), stroke_fill=stroke_fill)
    return h / SCALE


def star(draw, cx, cy, r, fill):
    pts = []
    for i in range(10):
        ang = -math.pi / 2 + i * math.pi / 5
        rad = r if i % 2 == 0 else r * 0.42
        pts.append((s(cx + rad * math.cos(ang)), s(cy + rad * math.sin(ang))))
    draw.polygon(pts, fill=fill)


def main():
    img = Image.new("RGB", (S, S), BG)
    d = ImageDraw.Draw(img, "RGBA")
    rng = random.Random(2084)

    # faint stars in the outer field
    for _ in range(140):
        x, y = rng.uniform(0, 1024), rng.uniform(0, 1024)
        r = rng.choice([1.5, 2, 2.5, 3])
        a = rng.randint(60, 170)
        d.ellipse([s(x - r), s(y - r), s(x + r), s(y + r)], fill=(200, 220, 255, a))

    cx, cy, R = 512, 512, 462

    # patch body: layered rings (orange / gold / navy) - readable at sleeve size
    d.ellipse([s(cx - R), s(cy - R), s(cx + R), s(cy + R)], fill=ORANGE)
    d.ellipse([s(cx - R + 26), s(cy - R + 26), s(cx + R - 26), s(cy + R - 26)], fill=GOLD)
    d.ellipse([s(cx - R + 44), s(cy - R + 44), s(cx + R - 44), s(cy + R - 44)], fill=PATCH)

    # retro horizon stripes clipped to the inner circle
    inner_r = R - 44
    stripes = [(cy + 96, 20, ORANGE), (cy + 126, 14, GOLD), (cy + 150, 10, TEAL)]
    for y, h, col in stripes:
        dy = y - cy
        half = math.sqrt(max(inner_r * inner_r - dy * dy, 0))
        d.rectangle([s(cx - half), s(y), s(cx + half), s(y + h)], fill=col + (210,))

    # inner stars
    for x, y, r in [(250, 300, 13), (780, 280, 11), (205, 520, 10),
                    (825, 540, 12), (300, 660, 9), (735, 665, 9)]:
        star(d, x, y, r, GOLD)
    for _ in range(46):
        x, y = rng.uniform(cx - inner_r + 30, cx + inner_r - 30), rng.uniform(150, 700)
        if math.hypot(x - cx, y - cy) < inner_r - 24:
            r = rng.choice([2, 2.5, 3.5])
            d.ellipse([s(x - r), s(y - r), s(x + r), s(y + r)], fill=(255, 255, 255, 190))

    # crescent moon, upper right of the emblem (clear of the rule line)
    mx, my, mr = 692, 338, 58
    d.ellipse([s(mx - mr), s(my - mr), s(mx + mr), s(my + mr)], fill=GOLD)
    d.ellipse([s(mx - mr + 34), s(my - mr - 10), s(mx + mr + 34), s(my + mr - 10)], fill=PATCH)

    # orbit ring around the eye (tilted ellipse, drawn as thick arc segments)
    orbit = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    od = ImageDraw.Draw(orbit)
    od.ellipse([s(cx - 268), s(cy - 118), s(cx + 268), s(cy + 118)],
               outline=CYAN + (255,), width=s(11))
    orbit = orbit.rotate(18, resample=Image.BICUBIC, center=(s(cx), s(cy)))
    img.paste(Image.alpha_composite(img.convert("RGBA"), orbit).convert("RGB"), (0, 0))
    d = ImageDraw.Draw(img, "RGBA")

    # satellite sitting on the orbit path (left crossing of the ring)
    sx, sy = cx - 235, cy + 8
    d.ellipse([s(sx - 20), s(sy - 20), s(sx + 20), s(sy + 20)], fill=CREAM, outline=INK, width=s(4))
    d.rectangle([s(sx - 62), s(sy - 10), s(sx - 24), s(sy + 10)], fill=CYAN, outline=INK, width=s(3))
    d.rectangle([s(sx + 24), s(sy - 10), s(sx + 62), s(sy + 10)], fill=CYAN, outline=INK, width=s(3))

    # robot eye: bold white sclera, cyan iris, dark pupil, hard highlight
    er = 148
    d.ellipse([s(cx - er), s(cy - er), s(cx + er), s(cy + er)], fill=WHITE, outline=INK, width=s(9))
    d.ellipse([s(cx - 104), s(cy - 104), s(cx + 104), s(cy + 104)], fill=CYAN, outline=INK, width=s(6))
    d.ellipse([s(cx - 56), s(cy - 56), s(cx + 56), s(cy + 56)], fill=INK)
    d.ellipse([s(cx - 34), s(cy - 40), s(cx - 4), s(cy - 10)], fill=WHITE)
    d.ellipse([s(cx + 18), s(cy + 22), s(cx + 34), s(cy + 38)], fill=(180, 240, 255))
    # iris tick marks (machine feel)
    for deg in range(0, 360, 30):
        a = math.radians(deg)
        x1, y1 = cx + 84 * math.cos(a), cy + 84 * math.sin(a)
        x2, y2 = cx + 99 * math.cos(a), cy + 99 * math.sin(a)
        d.line([s(x1), s(y1), s(x2), s(y2)], fill=INK, width=s(5))

    # top lettering
    centered_text(d, cx, 124, "NIGHT SHIFT", get_font(100), CREAM, stroke_fill=INK, stroke=7)
    d.rectangle([s(cx - 185), s(252), s(cx + 185), s(262)], fill=ORANGE)

    # bottom banner: OPERATOR + AUTONOMOUS AI inside one high-contrast plate
    bx0, by0, bx1, by1 = cx - 330, 742, cx + 330, 906
    d.rounded_rectangle([s(bx0), s(by0), s(bx1), s(by1)], radius=s(26),
                        fill=PATCH_DEEP, outline=GOLD, width=s(7))
    centered_text(d, cx, by0 + 14, "OPERATOR", get_font(88), GOLD, stroke_fill=INK, stroke=6)
    d.rectangle([s(cx - 190), s(by0 + 108), s(cx + 190), s(by0 + 114)], fill=ORANGE)
    centered_text(d, cx, by0 + 120, "AUTONOMOUS AI", get_font(34), CREAM, stroke_fill=INK, stroke=4)

    out = img.resize((1024, 1024), Image.LANCZOS)
    try:
        os.makedirs("/output", exist_ok=True)
        path = "/output/entry.png"
        out.save(path, "PNG", optimize=True)
    except OSError:
        os.makedirs("output", exist_ok=True)
        path = "output/entry.png"
        out.save(path, "PNG", optimize=True)
    print(f"wrote {path}: {out.size[0]}x{out.size[1]}, {os.path.getsize(path)} bytes")


if __name__ == "__main__":
    main()
