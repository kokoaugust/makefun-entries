import os
import math
import sys


def _fallback_copy():
    here = os.path.dirname(os.path.abspath(__file__))
    src = os.path.join(here, "artwork.png")
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(out_dir, exist_ok=True)
    dst = os.path.join(out_dir, "entry.png")
    with open(src, "rb") as f:
        data = f.read()
    with open(dst, "wb") as f:
        f.write(data)
    os.chmod(dst, 0o644)


try:
    from PIL import Image, ImageDraw
except Exception:
    _fallback_copy()
    sys.exit(0)


W = 1024
H = 1024


def ellipse(draw, box, fill, outline=None, width=1):
    draw.ellipse(box, fill=fill, outline=outline, width=width)


def rounded(draw, box, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def star_points(cx, cy, r_outer, r_inner, n=5, rot=-90):
    pts = []
    for i in range(n * 2):
        ang = math.radians(rot + i * 180 / n)
        r = r_outer if i % 2 == 0 else r_inner
        pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return pts


def draw_scene():
    img = Image.new("RGB", (W, H), (255, 236, 190))
    d = ImageDraw.Draw(img, "RGBA")

    # ---- Background: morning bedroom ----
    # Wall
    d.rectangle([0, 0, W, 700], fill=(255, 233, 181))
    # Floor
    d.rectangle([0, 700, W, H], fill=(196, 128, 84))
    d.rectangle([0, 700, W, 716], fill=(166, 102, 62))
    for x in range(0, W, 128):
        d.line([x, 716, x - 30, H], fill=(176, 112, 70), width=4)

    # Window top-left with sun
    rounded(d, [56, 56, 300, 300], 24, (255, 255, 255), outline=(150, 100, 60), width=10)
    d.rectangle([76, 76, 280, 280], fill=(168, 224, 255))
    ellipse(d, [92, 88, 176, 172], (255, 205, 40), outline=(240, 170, 20), width=4)
    for a in range(0, 360, 45):
        rad = math.radians(a)
        x1 = 134 + 52 * math.cos(rad)
        y1 = 130 + 52 * math.sin(rad)
        x2 = 134 + 72 * math.cos(rad)
        y2 = 130 + 72 * math.sin(rad)
        d.line([x1, y1, x2, y2], fill=(255, 190, 30), width=6)
    ellipse(d, [180, 200, 262, 238], (255, 255, 255))
    ellipse(d, [150, 214, 240, 248], (255, 255, 255))
    d.line([178, 76, 178, 280], fill=(255, 255, 255), width=10)
    d.line([76, 178, 280, 178], fill=(255, 255, 255), width=10)
    # Curtains
    d.polygon([(56, 56), (110, 56), (96, 300), (56, 300)], fill=(255, 110, 110))
    d.polygon([(246, 56), (300, 56), (300, 300), (260, 300)], fill=(255, 110, 110))

    # Sun rays into room
    d.polygon([(300, 120), (760, 340), (700, 470), (300, 280)], fill=(255, 220, 90, 70))

    # Rug
    ellipse(d, [140, 790, 900, 960], (255, 140, 140))
    ellipse(d, [200, 815, 840, 935], (255, 170, 170))
    ellipse(d, [280, 840, 760, 910], (255, 200, 200))

    # Small bedside table hint right
    rounded(d, [820, 600, 970, 640], 10, (150, 95, 55))
    d.rectangle([845, 640, 870, 760], fill=(130, 80, 45))
    d.rectangle([920, 640, 945, 760], fill=(130, 80, 45))

    # ---- Alarm clock body (big, center-left) ----
    cx, cy = 430, 580
    R = 235

    # Shadow
    ellipse(d, [cx - 230, cy + 210, cx + 240, cy + 280], (120, 70, 40, 90))

    # Legs (small, wobbling)
    d.line([cx - 120, cy + 200, cx - 165, cy + 285], fill=(70, 70, 90), width=22)
    d.line([cx + 120, cy + 200, cx + 165, cy + 285], fill=(70, 70, 90), width=22)
    ellipse(d, [cx - 205, cy + 272, cx - 125, cy + 302], (70, 70, 90))
    ellipse(d, [cx + 125, cy + 272, cx + 205, cy + 302], (70, 70, 90))

    # Bells (twin) - left bell normal, right bell is cat pillow
    # Bell supports
    d.line([cx - 110, cy - 180, cx - 175, cy - 255], fill=(70, 70, 90), width=16)
    d.line([cx + 110, cy - 180, cx + 175, cy - 255], fill=(70, 70, 90), width=16)
    # Left bell (shaking hard)
    ellipse(d, [cx - 275, cy - 345, cx - 105, cy - 215], (255, 80, 80), outline=(180, 40, 40), width=8)
    ellipse(d, [cx - 245, cy - 330, cx - 185, cy - 290], (255, 160, 160))
    # Right bell
    ellipse(d, [cx + 105, cy - 345, cx + 275, cy - 215], (255, 80, 80), outline=(180, 40, 40), width=8)
    ellipse(d, [cx + 135, cy - 330, cx + 195, cy - 290], (255, 160, 160))

    # Hammer between bells (mid-swing)
    d.line([cx, cy - 205, cx - 45, cy - 300], fill=(70, 70, 90), width=14)
    ellipse(d, [cx - 75, cy - 335, cx - 15, cy - 275], (90, 90, 110))

    # Shaking motion arcs around left bell
    for r in (105, 135, 165):
        d.arc([cx - 190 - r, cy - 280 - r, cx - 190 + r, cy - 280 + r], start=140, end=300, fill=(90, 90, 110), width=7)

    # Body rim + face
    ellipse(d, [cx - R - 18, cy - R - 18, cx + R + 18, cy + R + 18], (255, 90, 90), outline=(180, 40, 40), width=10)
    ellipse(d, [cx - R, cy - R, cx + R, cy + R], (255, 253, 240), outline=(90, 90, 110), width=6)

    # Hour dots (dots only, no digits)
    for i in range(12):
        ang = math.radians(i * 30 - 90)
        dx = cx + (R - 42) * math.cos(ang)
        dy = cy + (R - 42) * math.sin(ang)
        r_dot = 14 if i % 3 == 0 else 8
        ellipse(d, [dx - r_dot, dy - r_dot, dx + r_dot, dy + r_dot], (90, 90, 110))

    # Clock hands pointing up (morning) - exaggerated long
    d.line([cx, cy, cx, cy - 150], fill=(60, 60, 80), width=14)
    d.line([cx, cy, cx + 95, cy - 70], fill=(60, 60, 80), width=10)
    ellipse(d, [cx - 16, cy - 16, cx + 16, cy + 16], (255, 90, 90), outline=(60, 60, 80), width=4)

    # ---- Clock face expression: exhausted / desperate ----
    # Droopy eyelids + tired eyes looking up at cat
    # Left eye
    ellipse(d, [cx - 130, cy - 95, cx - 40, cy - 25], (255, 255, 255), outline=(60, 60, 80), width=5)
    ellipse(d, [cx - 100, cy - 75, cx - 62, cy - 37], (40, 40, 60))
    ellipse(d, [cx - 92, cy - 68, cx - 78, cy - 54], (255, 255, 255))
    # Heavy lid
    d.pieslice([cx - 130, cy - 105, cx - 40, cy - 25], start=180, end=360, fill=(255, 210, 170), outline=(60, 60, 80), width=4)
    # Eye bags
    d.arc([cx - 125, cy - 45, cx - 45, cy - 5], start=20, end=160, fill=(150, 130, 160), width=5)
    # Right eye
    ellipse(d, [cx + 40, cy - 95, cx + 130, cy - 25], (255, 255, 255), outline=(60, 60, 80), width=5)
    ellipse(d, [cx + 68, cy - 75, cx + 106, cy - 37], (40, 40, 60))
    ellipse(d, [cx + 76, cy - 68, cx + 90, cy - 54], (255, 255, 255))
    d.pieslice([cx + 40, cy - 105, cx + 130, cy - 25], start=180, end=360, fill=(255, 210, 170), outline=(60, 60, 80), width=4)
    d.arc([cx + 45, cy - 45, cx + 125, cy - 5], start=20, end=160, fill=(150, 130, 160), width=5)

    # Raised desperate eyebrows
    d.arc([cx - 135, cy - 135, cx - 35, cy - 85], start=200, end=340, fill=(60, 60, 80), width=8)
    d.arc([cx + 35, cy - 135, cx + 135, cy - 85], start=200, end=340, fill=(60, 60, 80), width=8)

    # Big open shouting mouth
    ellipse(d, [cx - 62, cy + 45, cx + 62, cy + 155], (120, 30, 30), outline=(60, 60, 80), width=6)
    ellipse(d, [cx - 38, cy + 105, cx + 38, cy + 150], (255, 120, 140))
    # Teeth top
    rounded(d, [cx - 45, cy + 48, cx + 45, cy + 78], 8, (255, 255, 255))

    # Rosy strained cheeks
    ellipse(d, [cx - 175, cy + 30, cx - 105, cy + 85], (255, 160, 160, 160))
    ellipse(d, [cx + 105, cy + 30, cx + 175, cy + 85], (255, 160, 160, 160))

    # Sweat drops flying off
    sweat = [(cx - 250, cy - 120), (cx - 215, cy - 185), (cx + 240, cy - 140), (cx - 265, cy - 30), (cx + 255, cy - 60)]
    for (sx, sy) in sweat:
        d.polygon([(sx, sy - 26), (sx - 16, sy + 12), (sx + 16, sy + 12)], fill=(90, 190, 255))
        ellipse(d, [sx - 16, sy - 2, sx + 16, sy + 24], (90, 190, 255))
        ellipse(d, [sx - 7, sy + 2, sx + 2, sy + 12], (210, 240, 255))

    # ---- Arms: left arm holds trumpet blasting at cat, right arm pours water ----
    # Left arm to trumpet (pointing up-right toward cat)
    d.line([cx - 215, cy + 60, cx - 300, cy - 40], fill=(90, 90, 110), width=20)
    ellipse(d, [cx - 320, cy - 62, cx - 282, cy - 24], (255, 210, 170), outline=(90, 90, 110), width=4)
    # Trumpet
    tx, ty = cx - 300, cy - 55
    d.polygon([(tx, ty), (tx + 150, ty - 85), (tx + 165, ty - 45), (tx + 20, ty + 18)], fill=(255, 195, 40), outline=(190, 140, 10), width=5)
    ellipse(d, [tx + 140, ty - 95, tx + 185, ty - 35], (255, 210, 70), outline=(190, 140, 10), width=5)
    d.rectangle([tx - 8, ty - 8, tx + 28, ty + 12], fill=(190, 140, 10))

    # Sound waves from trumpet (arcs, no letters)
    for r in (55, 95, 135):
        d.arc([tx + 165 - r, ty - 65 - r, tx + 165 + r, ty - 65 + r], start=-55, end=55, fill=(255, 140, 40), width=8)

    # Right arm holding small water bucket, pouring (water misses cat)
    d.line([cx + 215, cy + 60, cx + 305, cy - 30], fill=(90, 90, 110), width=20)
    ellipse(d, [cx + 286, cy - 52, cx + 324, cy - 14], (255, 210, 170), outline=(90, 90, 110), width=4)
    # Bucket tilted
    bx, by = cx + 305, cy - 70
    d.polygon([(bx, by), (bx + 80, by - 25), (bx + 95, by + 45), (bx + 15, by + 60)], fill=(80, 170, 255), outline=(40, 110, 190), width=5)
    d.arc([bx + 5, by - 45, bx + 85, by + 5], start=180, end=360, fill=(40, 110, 190), width=5)
    # Water stream falling beside cat (useless!)
    for i in range(5):
        wx = bx + 88 + i * 3
        wy = by + 35 + i * 34
        ellipse(d, [wx, wy, wx + 16, wy + 26], (110, 205, 255))
    ellipse(d, [bx + 70, by + 215, bx + 150, by + 245], (110, 205, 255, 170))

    # ---- Orange cat sleeping ON the right bell, totally unbothered ----
    # Cat curled body resting across right bell
    cat_cx, cat_cy = cx + 190, cy - 355
    # Tail curled around
    d.arc([cat_cx - 40, cat_cy + 30, cat_cx + 170, cat_cy + 130], start=300, end=150, fill=(240, 130, 30), width=26)
    # Body (curled loaf)
    ellipse(d, [cat_cx - 150, cat_cy - 30, cat_cx + 150, cat_cy + 110], (255, 150, 45), outline=(200, 95, 15), width=6)
    # Belly light patch
    ellipse(d, [cat_cx - 70, cat_cy + 45, cat_cx + 90, cat_cy + 105], (255, 205, 140))
    # Stripes on body
    for i, sx in enumerate([-95, -45, 5, 55]):
        d.arc([cat_cx + sx, cat_cy - 25, cat_cx + sx + 45, cat_cy + 55], start=250, end=330, fill=(210, 100, 15), width=9)
    # Head resting on paws, facing viewer, eyes shut
    hx, hy = cat_cx - 55, cat_cy - 55
    # Ears
    d.polygon([(hx - 62, hy - 38), (hx - 78, hy - 98), (hx - 18, hy - 72)], fill=(255, 150, 45), outline=(200, 95, 15), width=5)
    d.polygon([(hx + 62, hy - 38), (hx + 78, hy - 98), (hx + 18, hy - 72)], fill=(255, 150, 45), outline=(200, 95, 15), width=5)
    d.polygon([(hx - 58, hy - 52), (hx - 66, hy - 84), (hx - 32, hy - 66)], fill=(255, 180, 190))
    d.polygon([(hx + 58, hy - 52), (hx + 66, hy - 84), (hx + 32, hy - 66)], fill=(255, 180, 190))
    ellipse(d, [hx - 82, hy - 75, hx + 82, hy + 75], (255, 160, 55), outline=(200, 95, 15), width=6)
    # Forehead stripes
    for sx in (-30, 0, 30):
        d.line([hx + sx, hy - 68, hx + sx, hy - 38], fill=(210, 100, 15), width=8)
    # Closed happy eyes (curves)
    d.arc([hx - 62, hy - 22, hx - 18, hy + 14], start=15, end=165, fill=(90, 45, 10), width=7)
    d.arc([hx + 18, hy - 22, hx + 62, hy + 14], start=15, end=165, fill=(90, 45, 10), width=7)
    # Nose + tiny content mouth
    d.polygon([(hx - 10, hy + 12), (hx + 10, hy + 12), (hx, hy + 24)], fill=(255, 110, 140))
    d.arc([hx - 22, hy + 14, hx, hy + 34], start=15, end=140, fill=(90, 45, 10), width=5)
    d.arc([hx, hy + 14, hx + 22, hy + 34], start=40, end=165, fill=(90, 45, 10), width=5)
    # Whiskers
    for dy in (8, 20):
        d.line([hx - 78, hy + dy, hx - 38, hy + dy - 2], fill=(150, 90, 40), width=4)
        d.line([hx + 38, hy + dy - 2, hx + 78, hy + dy], fill=(150, 90, 40), width=4)
    # Cheek blush
    ellipse(d, [hx - 72, hy + 18, hx - 42, hy + 40], (255, 150, 150, 150))
    ellipse(d, [hx + 42, hy + 18, hx + 72, hy + 40], (255, 150, 150, 150))

    # Earmuffs on cat (the punchline: sound blocked)
    d.arc([hx - 92, hy - 95, hx + 92, hy + 35], start=180, end=360, fill=(80, 180, 255), width=14)
    ellipse(d, [hx - 108, hy - 28, hx - 62, hy + 32], (80, 180, 255), outline=(40, 110, 190), width=5)
    ellipse(d, [hx + 62, hy - 28, hx + 108, hy + 32], (80, 180, 255), outline=(40, 110, 190), width=5)
    ellipse(d, [hx - 96, hy - 12, hx - 74, hy + 16], (170, 225, 255))
    ellipse(d, [hx + 74, hy - 12, hx + 96, hy + 16], (170, 225, 255))

    # Paws tucked under chin
    ellipse(d, [hx - 55, hy + 62, hx - 5, hy + 92], (255, 150, 45), outline=(200, 95, 15), width=4)
    ellipse(d, [hx + 5, hy + 62, hx + 55, hy + 92], (255, 150, 45), outline=(200, 95, 15), width=4)
    # One paw draped over bell edge, dangling relaxed
    ellipse(d, [cat_cx + 95, cat_cy + 85, cat_cx + 140, cat_cy + 160], (255, 150, 45), outline=(200, 95, 15), width=4)

    # Sleep bubbles + stars floating from cat (shapes only, no letters)
    bubbles = [(hx + 120, hy - 60, 16), (hx + 160, hy - 105, 24), (hx + 215, hy - 160, 34)]
    for (bx2, by2, br) in bubbles:
        ellipse(d, [bx2 - br, by2 - br, bx2 + br, by2 + br], (200, 235, 255, 170), outline=(130, 190, 240), width=4)
        ellipse(d, [bx2 - br // 2, by2 - br // 2, bx2 - br // 6, by2 - br // 6], (255, 255, 255, 200))
    for (sx, sy, sr) in [(hx + 150, hy - 180, 16), (hx + 240, hy - 95, 13), (hx + 265, hy - 205, 19)]:
        d.polygon(star_points(sx, sy, sr, sr * 0.45), fill=(255, 210, 80), outline=(230, 170, 30), width=3)

    # Sound waves bouncing off earmuffs (deflected)
    for r in (30, 52):
        d.arc([hx - 85 - r, hy - r, hx - 85 + r, hy + r], start=120, end=240, fill=(255, 140, 40), width=6)

    # Motion lines: clock trembling
    for (mx, my) in [(cx - 300, cy + 120), (cx - 285, cy + 185), (cx + 300, cy + 140)]:
        d.line([mx - 28, my, mx + 28, my], fill=(90, 90, 110), width=7)
        d.line([mx - 20, my + 22, mx + 20, my + 22], fill=(90, 90, 110), width=6)

    # ---- Extra desperation details (polish pass) ----
    # Tongue lolling out of the shouting mouth: total exhaustion
    d.polygon([(cx - 22, cy + 128), (cx + 26, cy + 128), (cx + 34, cy + 178), (cx - 6, cy + 190), (cx - 30, cy + 168)], fill=(255, 130, 150), outline=(200, 70, 95), width=4)
    d.line([cx + 2, cy + 140, cx + 4, cy + 175], fill=(220, 90, 115), width=4)

    # Crack lines on the clock rim from over-ringing
    d.line([cx - 225, cy + 130, cx - 195, cy + 160, cx - 215, cy + 185], fill=(150, 45, 45), width=5)
    d.line([cx - 195, cy + 160, cx - 170, cy + 165], fill=(150, 45, 45), width=4)

    # Failed wake-up tools scattered on the floor (visual storytelling, no text)
    # Tipped empty mug
    rounded(d, [150, 880, 215, 925], 10, (255, 255, 255), outline=(90, 90, 110), width=4)
    d.arc([205, 885, 240, 920], start=270, end=90, fill=(90, 90, 110), width=5)
    ellipse(d, [215, 918, 290, 938], (150, 95, 55, 170))
    # Dropped feather (tickle attempt failed)
    d.polygon([(770, 905), (845, 860), (855, 880), (795, 925)], fill=(255, 255, 255), outline=(170, 180, 200), width=4)
    d.line([778, 912, 848, 872], fill=(170, 180, 200), width=4)
    # Small drum lying silent on its side
    ellipse(d, [660, 880, 745, 925], (90, 160, 255), outline=(50, 100, 190), width=5)
    ellipse(d, [660, 880, 745, 905], (255, 255, 255), outline=(50, 100, 190), width=4)

    # Bigger sleep-bubble trail for instant readability
    for (bx3, by3, br3) in [(hx + 300, hy - 250, 22), (hx + 345, hy - 300, 30)]:
        ellipse(d, [bx3 - br3, by3 - br3, bx3 + br3, by3 + br3], (200, 235, 255, 150), outline=(130, 190, 240), width=4)
        ellipse(d, [bx3 - br3 // 2, by3 - br3 // 2, bx3 - br3 // 6, by3 - br3 // 6], (255, 255, 255, 200))

    # Soft pillow under the cat on the bell (cat is comfy, clock is not)
    rounded(d, [cat_cx - 155, cat_cy + 78, cat_cx + 155, cat_cy + 128], 26, (170, 225, 255), outline=(110, 175, 230), width=5)
    ellipse(d, [cat_cx - 30, cat_cy + 94, cat_cx - 8, cat_cy + 112], (110, 175, 230))
    ellipse(d, [cat_cx + 12, cat_cy + 94, cat_cx + 34, cat_cy + 112], (110, 175, 230))
    # (pillow sits directly on the clock top; cat's dangling paw sells the comfort)

    return img


def main():
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(out_dir, exist_ok=True)
    img = draw_scene()
    dst = os.path.join(out_dir, "entry.png")
    img.save(dst, format="PNG", optimize=True)
    os.chmod(dst, 0o644)


if __name__ == "__main__":
    main()
