import os
import random

from PIL import Image, ImageDraw

W = H = 1024


def fluff(draw, cx, cy, r, fill=(255, 255, 255), outline=(196, 205, 219)):
    bumps = [(0, 0, 1.0), (-0.55, 0.15, 0.62), (0.55, 0.18, 0.66),
             (-0.25, -0.45, 0.58), (0.3, -0.4, 0.6), (0.05, 0.5, 0.55)]
    for dx, dy, s in bumps:
        rr = r * s
        draw.ellipse([cx + dx * r - rr, cy + dy * r - rr,
                      cx + dx * r + rr, cy + dy * r + rr],
                     fill=fill, outline=outline, width=3)


def main():
    random.seed(7)
    img = Image.new("RGB", (W, H), (247, 243, 236))
    d = ImageDraw.Draw(img)

    # wall panel + floor
    d.rectangle([0, 700, W, H], fill=(226, 214, 196))
    d.line([0, 700, W, 700], fill=(198, 183, 158), width=6)
    d.rounded_rectangle([70, 90, 954, 640], radius=36,
                        outline=(214, 203, 184), width=5)

    # sofa: back, arms, base
    sofa = (94, 124, 150)
    sofa_dark = (70, 96, 120)
    d.rounded_rectangle([130, 330, 894, 610], radius=48, fill=sofa)
    d.rounded_rectangle([105, 470, 250, 730], radius=42, fill=sofa_dark)
    d.rounded_rectangle([774, 470, 919, 730], radius=42, fill=sofa_dark)
    d.rounded_rectangle([150, 560, 874, 735], radius=36, fill=sofa)
    d.rectangle([185, 725, 235, 775], fill=(90, 66, 44))
    d.rectangle([789, 725, 839, 775], fill=(90, 66, 44))
    # left cushion: seam split open, fluff spilling out
    d.rounded_rectangle([180, 520, 430, 650], radius=30,
                        fill=(116, 144, 170), outline=sofa_dark, width=5)
    d.polygon([(230, 560), (330, 535), (365, 595), (285, 635), (235, 610)],
              fill=(52, 66, 84))
    d.line([(230, 560), (300, 580), (330, 535)], fill=(255, 255, 255), width=6)
    d.line([(300, 580), (365, 595), (285, 635)], fill=(255, 255, 255), width=6)
    # torn fabric flaps curling back from both bursts
    d.polygon([(330, 535), (395, 500), (380, 560)], fill=(88, 114, 140))
    d.polygon([(700, 500), (770, 470), (745, 540)], fill=(88, 114, 140))
    # fluff pouring out of the left burst hole
    fluff(d, 295, 585, 42)
    fluff(d, 345, 615, 34)
    # exploded right cushion: torn shell + burst seam
    d.rounded_rectangle([560, 510, 850, 655], radius=30,
                        fill=(116, 144, 170), outline=sofa_dark, width=5)
    d.polygon([(585, 545), (700, 500), (745, 575), (660, 640), (590, 610)],
              fill=(52, 66, 84))
    d.line([(585, 545), (655, 575), (700, 500)], fill=(255, 255, 255), width=7)
    d.line([(655, 575), (745, 575), (660, 640)], fill=(255, 255, 255), width=7)

    # fluff drifts on sofa + floor
    for cx, cy, r in [(640, 585, 95), (745, 610, 80), (560, 630, 62),
                      (700, 520, 55), (830, 640, 58), (470, 680, 70),
                      (620, 730, 85), (800, 760, 70), (330, 740, 60),
                      (520, 800, 55), (890, 700, 45), (250, 800, 48)]:
        fluff(d, cx, cy, r)
    # flying fluff
    for cx, cy, r in [(300, 250, 34), (760, 210, 40), (860, 330, 30),
                      (180, 380, 26), (660, 130, 28), (420, 160, 24),
                      (910, 500, 24), (120, 560, 22)]:
        fluff(d, cx, cy, r)
    # small loose bits
    for _ in range(46):
        x = random.randint(90, 930)
        y = random.randint(120, 860)
        r = random.randint(5, 13)
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255),
                  outline=(205, 214, 226), width=2)

    # golden retriever sitting proudly in the middle of the fluff
    gold = (222, 166, 84)
    gold_light = (240, 196, 118)
    gold_dark = (184, 128, 58)
    cx = 512
    # tail thumping behind
    d.polygon([(cx + 120, 660), (cx + 235, 600), (cx + 250, 640),
               (cx + 150, 700)], fill=gold_dark)
    # body
    d.ellipse([cx - 130, 470, cx + 130, 720], fill=gold)
    d.ellipse([cx - 78, 520, cx + 78, 715], fill=gold_light)
    # haunches + front legs
    d.ellipse([cx - 165, 600, cx - 40, 725], fill=gold)
    d.ellipse([cx + 40, 600, cx + 165, 725], fill=gold)
    d.rounded_rectangle([cx - 78, 610, cx - 28, 740], radius=22, fill=gold)
    d.rounded_rectangle([cx + 28, 610, cx + 78, 740], radius=22, fill=gold)
    d.ellipse([cx - 92, 725, cx - 12, 760], fill=gold_light)
    d.ellipse([cx + 12, 725, cx + 92, 760], fill=gold_light)
    # ears
    d.polygon([(cx - 105, 300), (cx - 165, 430), (cx - 70, 455)], fill=gold_dark)
    d.polygon([(cx + 105, 300), (cx + 165, 430), (cx + 70, 455)], fill=gold_dark)
    # head
    d.ellipse([cx - 125, 235, cx + 125, 475], fill=gold)
    d.ellipse([cx - 72, 360, cx + 72, 480], fill=gold_light)
    # smug innocent face: heavy half-lidded eyes glancing sideways, tiny smile
    for ex in (cx - 52, cx + 52):
        d.ellipse([ex - 17, 330, ex + 17, 358], fill=(255, 255, 255))
        d.ellipse([ex + 2, 338, ex + 16, 356], fill=(38, 30, 24))
        # eyelid covering the top half: unbothered denial
        d.pieslice([ex - 19, 324, ex + 19, 360], start=180, end=360,
                   fill=gold)
        d.arc([ex - 19, 324, ex + 19, 360], start=180, end=360,
              fill=gold_dark, width=5)
        d.line([ex - 18, 342, ex + 18, 342], fill=gold_dark, width=4)
    d.polygon([(cx - 26, 408), (cx + 26, 408), (cx, 436)], fill=(38, 30, 24))
    d.arc([cx - 34, 420, cx + 34, 462], start=15, end=165,
          fill=(38, 30, 24), width=6)
    # raised brows: pure denial
    d.arc([cx - 82, 300, cx - 22, 330], start=190, end=340,
          fill=gold_dark, width=6)
    d.arc([cx + 22, 300, cx + 82, 330], start=200, end=350,
          fill=gold_dark, width=6)
    # fluff on head + one piece stuck to nose side
    fluff(d, cx - 88, 245, 30)
    fluff(d, cx + 96, 262, 24)
    fluff(d, cx + 58, 452, 17)
    # fluff in front paws: caught holding the evidence, unbothered
    fluff(d, cx - 52, 742, 26)
    fluff(d, cx + 56, 748, 22)

    os.makedirs("/output", exist_ok=True)
    img.save("/output/entry.png")


if __name__ == "__main__":
    main()
