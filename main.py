import os
import sys


def _output_path():
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(out_dir, exist_ok=True)
    return os.path.join(out_dir, "entry.png")


def _fallback_copy_artwork():
    here = os.path.dirname(os.path.abspath(__file__))
    src = os.path.join(here, "artwork.png")
    dst = _output_path()
    with open(src, "rb") as f:
        data = f.read()
    with open(dst, "wb") as f:
        f.write(data)
    try:
        os.chmod(dst, 0o644)
    except OSError:
        pass
    return dst


def draw():
    import math
    import random

    from PIL import Image, ImageDraw, ImageFilter

    W = H = 1024
    random.seed(45)

    def lerp(a, b, t):
        return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

    # --- background: warm kitchen gradient ---
    img = Image.new("RGB", (W, H), (255, 232, 200))
    d = ImageDraw.Draw(img, "RGBA")
    for y in range(H):
        t = y / H
        c = lerp((255, 238, 210), (255, 203, 160), t)
        d.line([(0, y), (W, y)], fill=c)

    # wall tiles (subtle)
    for x in range(0, W, 128):
        d.line([(x, 0), (x, 620)], fill=(255, 255, 255, 55), width=3)
    for y in range(0, 620, 110):
        d.line([(0, y), (W, y)], fill=(255, 255, 255, 45), width=3)

    # window left with morning light
    d.rounded_rectangle([62, 78, 352, 372], radius=28, fill=(255, 252, 230), outline=(180, 120, 70), width=10)
    d.rectangle([198, 88, 214, 362], fill=(180, 120, 70))
    d.rectangle([72, 216, 342, 232], fill=(180, 120, 70))
    d.ellipse([92, 105, 175, 188], fill=(255, 214, 90))
    for cx, cy, s in [(250, 150, 44), (290, 135, 30), (120, 285, 34)]:
        d.ellipse([cx - s, cy - s // 2, cx + s, cy + s // 2], fill=(255, 255, 255, 220))

    # shelf right + jars
    d.rounded_rectangle([650, 170, 962, 196], radius=10, fill=(150, 92, 52))
    for i, (x, c) in enumerate([(690, (255, 255, 255)), (775, (255, 225, 180)), (855, (230, 250, 235))]):
        d.rounded_rectangle([x, 95, x + 62, 170], radius=12, fill=c, outline=(150, 92, 52), width=4)
        d.rectangle([x + 8, 86, x + 54, 100], fill=(200, 70, 60))
        d.ellipse([x + 14, 118, x + 48, 150], fill=(240, 200, 130, 180))

    # hanging utensils
    for x in [700, 770, 840, 905]:
        d.line([(x, 196), (x, 255)], fill=(120, 80, 50), width=5)
        d.ellipse([x - 14, 255, x + 14, 285], outline=(120, 80, 50), width=5)

    # oven glow behind robot right
    d.rounded_rectangle([700, 470, 970, 780], radius=26, fill=(90, 55, 45), outline=(60, 35, 30), width=8)
    d.rounded_rectangle([730, 510, 940, 700], radius=20, fill=(255, 140, 60))
    d.rounded_rectangle([750, 530, 920, 680], radius=16, fill=(255, 185, 90))
    for x in range(760, 920, 28):
        d.line([(x, 680), (x + 10, 545)], fill=(255, 120, 40, 120), width=5)
    d.rounded_rectangle([770, 720, 900, 742], radius=10, fill=(200, 200, 205))

    # counter
    d.rectangle([0, 760, W, H], fill=(176, 106, 58))
    d.rectangle([0, 760, W, 786], fill=(205, 138, 80))
    for x in range(-40, W, 90):
        d.line([(x, 1024), (x + 180, 786)], fill=(150, 88, 45, 90), width=4)
    # counter props: flour sack (no text, kept safe), bowl
    d.rounded_rectangle([80, 690, 230, 800], radius=18, fill=(245, 238, 220), outline=(170, 130, 90), width=5)
    d.ellipse([105, 675, 205, 720], fill=(255, 255, 255))
    # sack fold lines instead of lettering
    d.line([(105, 745), (205, 745)], fill=(200, 165, 120), width=5)
    d.line([(105, 765), (205, 765)], fill=(200, 165, 120), width=5)
    d.ellipse([820, 760, 980, 835], fill=(90, 170, 180), outline=(60, 120, 130), width=5)
    d.ellipse([845, 770, 955, 810], fill=(255, 255, 255))

    # soft shadow under robot
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.ellipse([250, 830, 760, 915], fill=(90, 40, 10, 90))
    img.paste(Image.alpha_composite(img.convert("RGBA"), shadow.filter(ImageFilter.GaussianBlur(18))).convert("RGB"), (0, 0))
    d = ImageDraw.Draw(img, "RGBA")

    # --- ROBOT ---
    cx, cy = 500, 540
    # legs / feet
    d.rounded_rectangle([420, 770, 480, 845], radius=20, fill=(70, 80, 95))
    d.rounded_rectangle([540, 770, 600, 845], radius=20, fill=(70, 80, 95))
    d.ellipse([395, 830, 495, 875], fill=(55, 65, 80))
    d.ellipse([525, 830, 625, 875], fill=(55, 65, 80))
    # body (round, cream)
    d.ellipse([340, 430, 680, 820], fill=(250, 248, 242), outline=(90, 95, 110), width=7)
    # belly panel
    d.ellipse([400, 560, 620, 760], fill=(235, 242, 245), outline=(180, 190, 200), width=4)
    # apron (gingham pink)
    d.polygon([(430, 540), (590, 540), (630, 750), (390, 750)], fill=(255, 150, 160), outline=(210, 90, 105))
    for x in range(410, 620, 36):
        d.line([(x, 545), (x - 10, 745)], fill=(255, 255, 255, 110), width=6)
    for y in range(570, 750, 36):
        d.line([(400, y), (620, y)], fill=(255, 255, 255, 110), width=6)
    d.rectangle([455, 625, 565, 700], outline=(255, 255, 255), width=5)
    d.ellipse([490, 640, 530, 675], fill=(255, 255, 255, 180))  # flour spot on apron

    # head
    d.rounded_rectangle([335, 205, 685, 470], radius=90, fill=(250, 248, 242), outline=(90, 95, 110), width=7)
    # ear caps / antenna
    d.ellipse([305, 315, 350, 385], fill=(255, 180, 80), outline=(90, 95, 110), width=5)
    d.ellipse([670, 315, 715, 385], fill=(255, 180, 80), outline=(90, 95, 110), width=5)
    d.line([(510, 205), (510, 150)], fill=(90, 95, 110), width=8)
    d.ellipse([485, 118, 535, 168], fill=(255, 90, 90), outline=(180, 50, 50), width=4)
    # chef hat (tilted, comic)
    d.ellipse([360, 150, 650, 245], fill=(255, 255, 255), outline=(180, 185, 195), width=5)
    d.ellipse([390, 105, 500, 190], fill=(255, 255, 255), outline=(180, 185, 195), width=5)
    d.ellipse([490, 90, 620, 195], fill=(255, 255, 255), outline=(180, 185, 195), width=5)
    d.rounded_rectangle([370, 185, 640, 235], radius=18, fill=(255, 255, 255), outline=(180, 185, 195), width=5)
    # face screen
    d.rounded_rectangle([375, 260, 645, 440], radius=60, fill=(35, 45, 65))
    # big proud eyes glancing toward the bread (pupils shifted right/up)
    for ex in [445, 575]:
        d.ellipse([ex - 44, 295, ex + 44, 390], fill=(255, 255, 255))
        d.ellipse([ex - 8, 308, ex + 36, 365], fill=(30, 35, 50))
        d.ellipse([ex + 14, 311, ex + 30, 331], fill=(255, 255, 255))
        d.ellipse([ex - 2, 344, ex + 8, 356], fill=(255, 255, 255))
    # raised proud brows
    d.arc([405, 282, 485, 322], start=200, end=330, fill=(255, 220, 150), width=7)
    d.arc([535, 282, 615, 322], start=200, end=330, fill=(255, 220, 150), width=7)
    # big open proud grin (ta-da!): wider mouth, visible tongue, teeth glint
    d.chord([452, 356, 568, 452], start=0, end=180, fill=(255, 220, 150))
    d.chord([474, 388, 546, 446], start=0, end=180, fill=(255, 110, 125))
    d.ellipse([494, 420, 526, 440], fill=(255, 160, 170))  # tongue
    d.rounded_rectangle([486, 402, 534, 418], radius=5, fill=(255, 255, 255))  # top teeth, inside the grin
    d.ellipse([388, 376, 448, 414], fill=(255, 125, 145, 190))
    d.ellipse([578, 376, 638, 414], fill=(255, 125, 145, 190))
    d.ellipse([495, 345, 525, 365], fill=(255, 255, 255, 210))
    # single effort sweat-drop by the temple: earnest, not effortless
    d.polygon([(648, 300), (634, 330), (662, 330)], fill=(150, 205, 245))
    d.ellipse([634, 322, 662, 346], fill=(150, 205, 245))
    d.ellipse([640, 326, 650, 338], fill=(225, 245, 255))
    # flour dust on head/body (white puffs)
    for (x, y, r) in [(360, 250, 22), (640, 300, 18), (380, 480, 26), (650, 520, 20), (500, 800, 24), (420, 230, 14)]:
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, 200))

    # arms: right arm clearly under tray, left arm raised in triumph
    d.line([(640, 575), (770, 520)], fill=(90, 95, 110), width=36)
    d.line([(365, 570), (255, 455)], fill=(90, 95, 110), width=34)
    d.ellipse([228, 420, 282, 475], fill=(250, 248, 242), outline=(90, 95, 110), width=5)
    # thumbs-up nub on raised hand
    d.rounded_rectangle([258, 392, 282, 430], radius=10, fill=(250, 248, 242), outline=(90, 95, 110), width=4)
    # oven mitt gripping tray edge (big, visible)
    d.ellipse([735, 495, 810, 565], fill=(255, 90, 90), outline=(190, 50, 50), width=5)
    d.ellipse([775, 490, 815, 525], fill=(255, 110, 110), outline=(190, 50, 50), width=4)

    # --- TRAY + LOPSIDED SOURDOUGH (comic tilt, one clear gag) ---
    # tray tilted, in front of mitt base
    d.polygon([(605, 505), (930, 425), (950, 475), (635, 560)], fill=(190, 195, 205), outline=(110, 115, 130))
    d.polygon([(622, 500), (912, 432), (922, 458), (645, 532)], fill=(218, 223, 233))
    # mitt thumb over tray top edge so the grip reads clearly
    d.ellipse([720, 478, 765, 518], fill=(255, 90, 90), outline=(190, 50, 50), width=4)
    # loaf: round sourdough leaning/drooping to one side, smooth shapes only
    d.ellipse([660, 350, 920, 505], fill=(232, 170, 88), outline=(165, 100, 38), width=5)
    d.ellipse([660, 335, 800, 480], fill=(242, 188, 102))   # tall proud side
    d.ellipse([800, 380, 925, 500], fill=(222, 155, 75))   # droopy low side
    # droop emphasis: soft shadow under the sagging cheek + a sliding crumb
    d.ellipse([812, 452, 918, 492], fill=(195, 128, 58, 160))
    d.ellipse([906, 500, 926, 518], fill=(232, 170, 88), outline=(165, 100, 38), width=3)
    d.line([(900, 470), (912, 496)], fill=(255, 240, 210, 200), width=5)
    # small sourdough ear: a scoring flap curling up on the tall side
    d.arc([700, 345, 800, 410], start=200, end=340, fill=(165, 100, 38), width=8)
    d.arc([706, 352, 792, 406], start=210, end=330, fill=(255, 232, 190), width=4)
    # curved scoring slashes (white, following loaf curve)
    for (x1, y1, x2, y2) in [(695, 395, 765, 368), (730, 425, 805, 398), (770, 450, 845, 425)]:
        d.line([(x1, y1), (x2, y2)], fill=(255, 240, 210), width=14)
        d.line([(x1, y1), (x2, y2)], fill=(255, 255, 255), width=7)
    # ta-da burst lines around loaf
    for (x1, y1, x2, y2) in [(660, 320, 635, 285), (760, 305, 760, 262), (860, 320, 885, 285), (935, 380, 972, 365)]:
        d.line([(x1, y1), (x2, y2)], fill=(255, 180, 40), width=9)
    # steam hearts / puffs from loaf
    for (x, y, r) in [(730, 300, 20), (790, 275, 26), (850, 300, 18)]:
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, 190))
        d.ellipse([x - r // 2, y - r - 14, x + r // 2, y - r + 8], fill=(255, 255, 255, 150))

    # flour bubbles floating (comedic dust cloud, kept off the face)
    for i in range(30):
        x = random.randint(150, 920)
        y = random.randint(170, 730)
        r = random.randint(5, 17)
        if 365 < x < 655 and 250 < y < 450:
            continue
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, random.randint(90, 195)))
    # flour footprints / dust puff at feet
    for (x, y, r) in [(380, 880, 16), (430, 895, 12), (610, 885, 14), (655, 900, 10)]:
        d.ellipse([x - r, y - r // 2, x + r, y + r // 2], fill=(255, 255, 255, 160))
    # sparkles of pride
    for (x, y) in [(300, 300), (720, 250), (880, 540), (250, 520)]:
        d.polygon([(x, y - 22), (x + 6, y - 6), (x + 22, y), (x + 6, y + 6), (x, y + 22), (x - 6, y + 6), (x - 22, y), (x - 6, y - 6)], fill=(255, 205, 60))

    # vignette warmth
    vig = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    vd.ellipse([-220, -220, W + 220, H + 220], outline=(120, 50, 10, 70), width=140)
    img = Image.alpha_composite(img.convert("RGBA"), vig.filter(ImageFilter.GaussianBlur(60))).convert("RGB")

    out = _output_path()
    img.save(out, format="PNG", optimize=True)
    return out


def main():
    try:
        import PIL  # noqa: F401
    except ImportError:
        _fallback_copy_artwork()
        return
    try:
        draw()
    except ImportError:
        _fallback_copy_artwork()


if __name__ == "__main__":
    main()
