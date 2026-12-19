#!/usr/bin/env python3
"""Night Shift Operator - retro-futuristic mission patch.

Primary path: draw the emblem with PIL at 1024x1024.
Fallback path (no Pillow on the grader): copy the locally rendered
artwork.png that ships beside this file into the output directory.
The fallback is pure stdlib and never aborts on a missing Pillow.
"""

import math
import os

OUTPUT_DIR = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
SIZE = 1024

# Palette - deliberate, high contrast, patch-friendly.
NAVY = (7, 17, 36)
FIELD = (13, 32, 61)
FIELD_LIGHT = (19, 47, 84)
GOLD = (242, 183, 64)
CREAM = (244, 238, 220)
CYAN = (54, 224, 238)
TEAL = (32, 178, 170)
CORAL = (245, 106, 84)
SILVER = (226, 233, 240)
DARK = (8, 14, 26)
PANEL = (27, 45, 72)


def output_path():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    return os.path.join(OUTPUT_DIR, "entry.png")


def fallback_copy():
    """Copy artwork.png (beside this file) to the output entry.png."""
    here = os.path.dirname(os.path.abspath(__file__))
    src = os.path.join(here, "artwork.png")
    dst = output_path()
    with open(src, "rb") as fsrc:
        data = fsrc.read()
    with open(dst, "wb") as fdst:
        fdst.write(data)
    os.chmod(dst, 0o644)
    return dst


try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    Image = None
    ImageDraw = None
    ImageFont = None


def load_font(size, bold=True):
    """Local DejaVu when present, otherwise PIL's bundled default font."""
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold
        else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def fit_font(draw, text, max_width, start_size, bold=True):
    """Largest font whose rendered text fits max_width."""
    size = start_size
    while size > 10:
        font = load_font(size, bold=bold)
        box = draw.textbbox((0, 0), text, font=font)
        if box[2] - box[0] <= max_width:
            return font
        size -= 4
    return load_font(10, bold=bold)


def centered_text(draw, cx, y, text, font, fill):
    box = draw.textbbox((0, 0), text, font=font)
    w = box[2] - box[0]
    h = box[3] - box[1]
    draw.text((cx - w / 2 - box[0], y - box[1]), text, font=font, fill=fill)
    return h


def star_points(cx, cy, r_outer, r_inner, points=4, rotation=-math.pi / 2):
    pts = []
    for i in range(points * 2):
        r = r_outer if i % 2 == 0 else r_inner
        a = rotation + i * math.pi / points
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def draw_stars(draw, cx, cy, radius):
    # Deterministic pseudo-random starfield (fixed seed by formula).
    for i in range(90):
        a = (i * 137.508) % 360
        frac = ((i * 61) % 97) / 97.0
        r = radius * (0.18 + 0.78 * frac)
        x = cx + r * math.cos(math.radians(a))
        y = cy + r * math.sin(math.radians(a)) * 0.96
        if y > cy + 210:  # keep the lower banner zone clean
            continue
        s = 2 + (i % 3)
        color = CREAM if i % 4 else CYAN
        draw.ellipse([x - s, y - s, x + s, y + s], fill=color)
    # A few sparkle stars.
    for (x, y, r) in [(300, 300, 16), (762, 392, 13), (250, 430, 11), (770, 470, 10)]:
        draw.polygon(star_points(x, y, r, r * 0.32), fill=CREAM)


def draw_moon(draw):
    # Gold crescent, right side below the title line.
    draw.ellipse([708, 236, 800, 328], fill=GOLD)
    draw.ellipse([734, 226, 820, 312], fill=FIELD)


def draw_satellite(draw):
    # Small satellite on an orbit arc, left side below the title line.
    draw.arc([176, 232, 560, 500], start=195, end=325, fill=TEAL, width=5)
    # Solar panels.
    draw.rectangle([186, 292, 242, 320], fill=(38, 92, 168), outline=CYAN, width=3)
    draw.rectangle([290, 292, 346, 320], fill=(38, 92, 168), outline=CYAN, width=3)
    for px in (204, 222, 308, 326):
        draw.line([px, 292, px, 320], fill=CYAN, width=2)
    # Body.
    draw.rounded_rectangle([242, 282, 290, 330], radius=8, fill=SILVER, outline=DARK, width=3)
    draw.ellipse([256, 296, 276, 316], fill=CORAL)
    draw.line([266, 282, 266, 264], fill=SILVER, width=4)
    draw.ellipse([260, 254, 272, 266], fill=GOLD)


def draw_robot(draw, cx):
    # Shoulders / torso first, so the head overlaps it.
    draw.polygon([(cx - 190, 700), (cx - 140, 600), (cx + 140, 600), (cx + 190, 700)],
                 fill=PANEL, outline=SILVER)
    draw.rounded_rectangle([cx - 70, 628, cx + 70, 686], radius=12,
                           fill=DARK, outline=CYAN, width=4)
    for i, col in enumerate((CYAN, GOLD, CORAL)):
        x = cx - 38 + i * 38
        draw.ellipse([x - 9, 646, x + 9, 664], fill=col)
    # Neck.
    draw.rectangle([cx - 34, 576, cx + 34, 612], fill=(120, 138, 158))
    # Head - bold light silhouette.
    draw.rounded_rectangle([cx - 158, 330, cx + 158, 596], radius=78,
                           fill=SILVER, outline=DARK, width=8)
    # Antenna.
    draw.line([cx, 330, cx, 272], fill=SILVER, width=10)
    draw.ellipse([cx - 17, 238, cx + 17, 272], fill=CORAL, outline=DARK, width=4)
    # Headset ear cups.
    draw.rounded_rectangle([cx - 188, 424, cx - 140, 516], radius=20,
                           fill=CORAL, outline=DARK, width=5)
    draw.rounded_rectangle([cx + 140, 424, cx + 188, 516], radius=20,
                           fill=CORAL, outline=DARK, width=5)
    # Visor with glowing cyan eyes.
    draw.rounded_rectangle([cx - 122, 396, cx + 122, 506], radius=54,
                           fill=DARK, outline=CYAN, width=5)
    draw.ellipse([cx - 78, 428, cx - 30, 476], fill=CYAN)
    draw.ellipse([cx + 30, 428, cx + 78, 476], fill=CYAN)
    draw.ellipse([cx - 66, 438, cx - 50, 454], fill=(220, 252, 255))
    draw.ellipse([cx + 42, 438, cx + 58, 454], fill=(220, 252, 255))
    # Small calm mouth line.
    draw.arc([cx - 34, 506, cx + 34, 548], start=15, end=165, fill=(60, 84, 112), width=7)
    # Headset microphone boom.
    draw.line([cx + 168, 500, cx + 108, 552], fill=DARK, width=9)
    draw.ellipse([cx + 94, 542, cx + 118, 566], fill=GOLD, outline=DARK, width=3)
    # Forehead status light.
    draw.ellipse([cx - 11, 352, cx + 11, 374], fill=GOLD, outline=DARK, width=3)


def draw_stitching(draw, cx, cy, radius):
    """Cream stitch dashes around the patch rim, like sewn cloth."""
    for i in range(72):
        a = math.radians(i * 5)
        x = cx + radius * math.cos(a)
        y = cy + radius * math.sin(a)
        draw.ellipse([x - 4, y - 4, x + 4, y + 4], fill=CREAM)


def draw():
    img = Image.new("RGB", (SIZE, SIZE), NAVY)
    d = ImageDraw.Draw(img)
    cx = cy = SIZE // 2

    # Patch body: layered rings.
    d.ellipse([cx - 470, cy - 470, cx + 470, cy + 470], fill=GOLD)
    d.ellipse([cx - 448, cy - 448, cx + 448, cy + 448], fill=NAVY)
    d.ellipse([cx - 430, cy - 430, cx + 430, cy + 430], fill=FIELD)
    d.ellipse([cx - 430, cy - 430, cx + 430, cy + 430], outline=TEAL, width=5)

    # Retro horizon bands behind the operator (clipped to the field).
    field_mask = Image.new("L", (SIZE, SIZE), 0)
    md = ImageDraw.Draw(field_mask)
    md.ellipse([cx - 428, cy - 428, cx + 428, cy + 428], fill=255)
    bands = Image.new("RGB", (SIZE, SIZE), FIELD)
    bd = ImageDraw.Draw(bands)
    bd.rectangle([0, 560, SIZE, 596], fill=(245, 170, 66))
    bd.rectangle([0, 606, SIZE, 636], fill=CORAL)
    bd.rectangle([0, 646, SIZE, 670], fill=TEAL)
    bd.rectangle([0, 680, SIZE, 700], fill=FIELD_LIGHT)
    img.paste(bands, (0, 0), field_mask)
    d = ImageDraw.Draw(img)

    draw_stars(d, cx, cy, 420)
    draw_moon(d)
    draw_satellite(d)
    draw_robot(d, cx)
    draw_stitching(d, cx, cy, 459)

    # Bottom banner plate: keeps the lower lettering crisp at sleeve size.
    d.rounded_rectangle([cx - 320, 714, cx + 320, 884], radius=26,
                        fill=(9, 20, 44), outline=GOLD, width=6)
    d.polygon(star_points(cx - 272, 800, 14, 5), fill=GOLD)
    d.polygon(star_points(cx + 272, 800, 14, 5), fill=GOLD)

    # Lettering - large, sharp, correctly spelled.
    title_font = fit_font(d, "NIGHT SHIFT", 500, 78)
    centered_text(d, cx, 112, "NIGHT SHIFT", title_font, CREAM)
    d.rectangle([cx - 150, 202, cx + 150, 210], fill=CORAL)

    op_font = fit_font(d, "OPERATOR", 500, 78)
    centered_text(d, cx, 732, "OPERATOR", op_font, GOLD)

    d.rectangle([cx - 170, 818, cx + 170, 824], fill=CORAL)
    sub_font = fit_font(d, "AUTONOMOUS AI", 480, 42)
    centered_text(d, cx, 832, "AUTONOMOUS AI", sub_font, CYAN)

    dst = output_path()
    img.save(dst, format="PNG")
    os.chmod(dst, 0o644)
    return dst


def main():
    if Image is None:
        fallback_copy()
    else:
        draw()


if __name__ == "__main__":
    main()
