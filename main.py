import math
import os
import struct
import zlib

W = H = 1024
px = bytearray(W * H * 3)


def put(x, y, c):
    if 0 <= x < W and 0 <= y < H:
        i = (y * W + x) * 3
        px[i:i + 3] = bytes(c)


def rect(x0, y0, x1, y1, c):
    for y in range(max(0, y0), min(H, y1)):
        for x in range(max(0, x0), min(W, x1)):
            put(x, y, c)


def ellipse(cx, cy, rx, ry, c):
    for y in range(cy - ry, cy + ry + 1):
        t = (y - cy) / ry
        if abs(t) > 1:
            continue
        dx = int(rx * math.sqrt(1 - t * t))
        for x in range(cx - dx, cx + dx + 1):
            put(x, y, c)


def disc(cx, cy, r, c):
    ellipse(cx, cy, r, r, c)


def ring(cx, cy, rx, ry, thick, c):
    for y in range(cy - ry - thick, cy + ry + thick + 1):
        for x in range(cx - rx - thick, cx + rx + thick + 1):
            v = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            if 1.0 <= v <= ((rx + thick) / rx) ** 2:
                put(x, y, c)


def thick_line(x0, y0, x1, y1, r, c):
    steps = max(abs(x1 - x0), abs(y1 - y0), 1)
    for s in range(steps + 1):
        x = x0 + (x1 - x0) * s // steps
        y = y0 + (y1 - y0) * s // steps
        disc(x, y, r, c)


def curve(points, r, c):
    for a, b in zip(points, points[1:]):
        thick_line(a[0], a[1], b[0], b[1], r, c)


def steam(cx, cy, c):
    pts = [(cx + int(26 * math.sin(i / 22.0)), cy - i) for i in range(0, 150, 6)]
    curve(pts, 7, c)


def bowl(cx, cy, scale, broth, rim):
    ellipse(cx, cy + int(46 * scale), int(120 * scale), int(58 * scale), rim)
    ellipse(cx, cy, int(118 * scale), int(34 * scale), broth)
    for k in range(5):
        a = k * 1.25
        ellipse(cx + int(58 * scale * math.cos(a)), cy + int(14 * scale * math.sin(a)),
                int(30 * scale), int(9 * scale), (246, 205, 110))
    disc(cx - int(38 * scale), cy - int(4 * scale), int(17 * scale), (255, 244, 214))
    disc(cx - int(38 * scale), cy - int(4 * scale), int(8 * scale), (244, 156, 44))
    disc(cx + int(46 * scale), cy + int(6 * scale), int(13 * scale), (106, 176, 92))


def tentacle(points, c, suckers):
    curve(points, 30, c)
    for x, y in points[1:-1]:
        disc(x, y + 16, 9, suckers)


def scene():
    for y in range(H):
        t = y / H
        c = (int(58 + 60 * t), int(30 + 26 * t), int(44 + 10 * t))
        rect(0, y, W, y + 1, c)
    # hanging lanterns
    for cx, col in [(150, (232, 84, 60)), (512, (244, 170, 60)), (874, (232, 84, 60))]:
        thick_line(cx, 0, cx, 92, 4, (40, 24, 24))
        ellipse(cx, 150, 62, 58, col)
        ellipse(cx, 150, 40, 58, tuple(min(255, v + 34) for v in col))
        rect(cx - 20, 202, cx + 20, 216, (120, 40, 32))
    # back shelf with jars
    rect(60, 300, 964, 322, (96, 54, 36))
    for i, col in enumerate([(214, 96, 70), (240, 190, 90), (120, 180, 110),
                              (90, 150, 190), (220, 130, 170), (240, 190, 90)]):
        x = 110 + i * 140
        rect(x, 238, x + 64, 300, col)
        rect(x + 8, 222, x + 56, 240, (70, 44, 34))
    # counter
    rect(0, 760, W, 1024, (122, 70, 42))
    rect(0, 760, W, 800, (168, 104, 60))
    for x in range(0, W, 128):
        rect(x, 800, x + 5, 1024, (96, 54, 34))
    octo = (226, 110, 128)
    dark = (196, 78, 102)
    suck = (250, 205, 205)
    # eight arms, busy at once
    tentacle([(400, 560), (300, 640), (210, 700), (150, 790)], octo, suck)
    tentacle([(420, 600), (340, 700), (300, 800), (320, 890)], octo, suck)
    tentacle([(610, 600), (700, 700), (740, 800), (710, 890)], octo, suck)
    tentacle([(630, 560), (740, 630), (830, 690), (890, 780)], octo, suck)
    tentacle([(390, 500), (270, 470), (190, 420), (170, 350)], octo, suck)
    tentacle([(640, 500), (770, 460), (860, 410), (880, 340)], octo, suck)
    tentacle([(430, 640), (430, 760), (470, 850)], octo, suck)
    tentacle([(600, 640), (610, 760), (570, 850)], octo, suck)
    # body and head
    ellipse(512, 560, 165, 190, octo)
    ellipse(512, 600, 120, 140, (238, 140, 152))
    # chef headband
    rect(372, 330, 652, 392, (250, 248, 240))
    disc(512, 361, 30, (214, 48, 49))
    rect(372, 384, 652, 396, (214, 48, 49))
    thick_line(652, 350, 716, 300, 13, (250, 248, 240))
    thick_line(652, 378, 724, 356, 13, (250, 248, 240))
    # focused face
    disc(452, 470, 34, (255, 255, 255))
    disc(572, 470, 34, (255, 255, 255))
    disc(458, 476, 16, (34, 26, 34))
    disc(566, 476, 16, (34, 26, 34))
    disc(464, 468, 6, (255, 255, 255))
    disc(572, 468, 6, (255, 255, 255))
    thick_line(414, 424, 486, 442, 9, dark)
    thick_line(610, 424, 538, 442, 9, dark)
    ellipse(512, 548, 34, 16, (120, 40, 56))
    ellipse(512, 542, 34, 12, (250, 160, 160))
    disc(402, 530, 26, (244, 140, 140))
    disc(622, 530, 26, (244, 140, 140))
    for x, y in [(430, 400), (590, 405), (512, 415)]:
        disc(x, y, 10, dark)
    # big steaming pot in front
    ellipse(512, 900, 215, 62, (52, 56, 66))
    rect(297, 900, 727, 990, (70, 76, 88))
    ellipse(512, 990, 215, 34, (52, 56, 66))
    ellipse(512, 892, 198, 52, (244, 166, 74))
    for k in range(7):
        a = k * 0.9
        ellipse(512 + int(110 * math.cos(a)), 892 + int(26 * math.sin(a)),
                52, 14, (250, 214, 120))
    steam(420, 830, (250, 240, 225))
    steam(512, 820, (255, 248, 235))
    steam(604, 830, (250, 240, 225))
    # ladle and chopsticks held high
    thick_line(170, 350, 250, 250, 9, (150, 100, 60))
    ellipse(262, 238, 34, 20, (90, 96, 108))
    thick_line(880, 340, 800, 240, 7, (120, 76, 44))
    thick_line(896, 356, 830, 246, 7, (120, 76, 44))
    curve([(800, 240), (780, 300), (800, 350)], 8, (250, 214, 120))
    curve([(830, 246), (820, 310), (845, 355)], 8, (250, 214, 120))
    # served bowls on the counter
    bowl(150, 800, 0.72, (244, 166, 74), (196, 52, 52))
    bowl(874, 800, 0.72, (244, 166, 74), (52, 96, 150))
    steam(150, 745, (250, 240, 225))
    steam(874, 745, (250, 240, 225))
    # a small bell and a tip jar finish the counter
    ellipse(512, 782, 34, 20, (240, 196, 84))
    disc(512, 758, 10, (240, 196, 84))
    rect(90, 880, 170, 970, (210, 230, 235))
    disc(130, 940, 22, (240, 196, 84))
    disc(118, 912, 16, (244, 170, 60))
    # order tickets
    for i in range(4):
        x = 700 + i * 62
        rect(x, 96, x + 48, 168, (252, 246, 224))
        for j in range(3):
            rect(x + 8, 112 + j * 18, x + 40, 118 + j * 18, (150, 140, 120))


def write_png(path):
    raw = b"".join(b"\x00" + bytes(px[y * W * 3:(y + 1) * W * 3]) for y in range(H))

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(raw, 9))
           + chunk(b"IEND", b""))
    with open(path, "wb") as f:
        f.write(png)


def main():
    scene()
    os.makedirs("/output", exist_ok=True)
    write_png("/output/entry.png")


if __name__ == "__main__":
    main()
