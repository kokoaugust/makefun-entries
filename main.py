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


def thick_line(x0, y0, x1, y1, r, c):
    steps = max(abs(x1 - x0), abs(y1 - y0), 1)
    for s in range(steps + 1):
        disc(x0 + (x1 - x0) * s // steps, y0 + (y1 - y0) * s // steps, r, c)


def curve(points, r, c):
    for a, b in zip(points, points[1:]):
        thick_line(a[0], a[1], b[0], b[1], r, c)


def croissant(cx, cy):
    # a giant crescent of layered pastry segments, biggest in the middle
    layers = [(-300, 70, 92, 120), (-205, 18, 118, 158), (-95, -22, 140, 190),
              (30, -30, 152, 205), (155, -14, 138, 188), (262, 26, 112, 150),
              (345, 84, 82, 108)]
    crust = (196, 116, 44)
    gold = (232, 156, 66)
    pale = (250, 196, 110)
    for dx, dy, rx, ry in layers:
        ellipse(cx + dx, cy + dy, rx, ry, crust)
        ellipse(cx + dx - 8, cy + dy - 14, int(rx * 0.82), int(ry * 0.82), gold)
        ellipse(cx + dx - 20, cy + dy - 40, int(rx * 0.5), int(ry * 0.45), pale)
    for dx, dy, rx, ry in layers:
        curve([(cx + dx - rx // 2, cy + dy - ry // 2),
               (cx + dx, cy + dy - ry // 3),
               (cx + dx + rx // 2, cy + dy - ry // 2)], 7, (170, 94, 36))
    # flaky crumbs
    for x, y, r in [(180, 850, 14), (300, 880, 10), (760, 860, 16),
                    (860, 895, 11), (620, 890, 9), (430, 905, 12)]:
        disc(x, y, r, gold)
        disc(x - r // 3, y - r // 3, r // 2, pale)


def hamster(cx, cy):
    fur = (238, 178, 116)
    dark = (196, 130, 72)
    cream = (252, 232, 196)
    # rope harness trailing to the croissant
    curve([(cx + 90, cy - 30), (cx + 210, cy - 90), (cx + 330, cy - 120)],
          8, (150, 96, 54))
    # straining body, leaning away from its prize
    ellipse(cx, cy, 118, 96, fur)
    ellipse(cx - 26, cy + 26, 84, 64, cream)
    disc(cx - 96, cy - 74, 74, fur)
    disc(cx - 142, cy - 132, 30, fur)
    disc(cx - 142, cy - 132, 16, (250, 190, 180))
    disc(cx - 52, cy - 142, 30, fur)
    disc(cx - 52, cy - 142, 16, (250, 190, 180))
    # determined face
    disc(cx - 122, cy - 82, 13, (40, 28, 24))
    disc(cx - 126, cy - 87, 5, (255, 255, 255))
    thick_line(cx - 148, cy - 112, cx - 102, cy - 100, 7, dark)
    ellipse(cx - 164, cy - 48, 18, 13, (240, 130, 140))
    curve([(cx - 164, cy - 36), (cx - 140, cy - 24), (cx - 112, cy - 30)],
          6, (120, 70, 50))
    disc(cx - 84, cy - 42, 20, (250, 190, 160))
    for dy in (-14, 0, 14):
        thick_line(cx - 176, cy - 52 + dy, cx - 226, cy - 62 + dy * 2, 3,
                   (210, 200, 190))
    # paws dug in, feet braced
    ellipse(cx - 70, cy + 96, 42, 20, dark)
    ellipse(cx + 66, cy + 98, 46, 20, dark)
    thick_line(cx - 40, cy + 60, cx - 84, cy + 96, 17, fur)
    thick_line(cx + 52, cy + 58, cx + 72, cy + 96, 17, fur)
    # front paws hauling the rope
    thick_line(cx + 30, cy - 6, cx + 104, cy - 34, 16, fur)
    disc(cx + 108, cy - 36, 18, cream)
    # sweat drops of effort
    for x, y in [(cx - 190, cy - 150), (cx - 40, cy - 190), (cx + 60, cy - 160)]:
        ellipse(x, y, 11, 17, (140, 200, 240))
        disc(x - 4, y - 6, 4, (230, 248, 255))
    # motion lines behind the hero
    for i, dy in enumerate((-60, 0, 60)):
        thick_line(cx - 300 + i * 26, cy + dy, cx - 210 + i * 26, cy + dy,
                   6, (200, 170, 140))


def scene():
    for y in range(H):
        t = y / H
        rect(0, y, W, y + 1, (int(250 - 26 * t), int(232 - 30 * t),
                              int(196 - 24 * t)))
    # window with morning light
    rect(96, 84, 430, 420, (150, 196, 224))
    rect(96, 84, 430, 420, (150, 196, 224))
    disc(350, 160, 44, (252, 214, 92))
    ellipse(190, 180, 70, 30, (252, 252, 250))
    ellipse(250, 200, 60, 26, (252, 252, 250))
    rect(252, 84, 274, 420, (150, 104, 70))
    rect(96, 240, 430, 262, (150, 104, 70))
    rect(84, 72, 442, 88, (150, 104, 70))
    rect(84, 420, 442, 438, (150, 104, 70))
    # shelf with jam jars
    rect(560, 300, 960, 322, (150, 104, 70))
    for i, col in enumerate([(214, 70, 80), (240, 160, 60), (150, 90, 170)]):
        x = 610 + i * 122
        rect(x, 224, x + 76, 300, col)
        rect(x + 6, 206, x + 70, 226, (110, 74, 50))
        ellipse(x + 38, 262, 20, 16, (252, 240, 220))
    # hanging plant
    thick_line(880, 0, 880, 96, 4, (110, 84, 60))
    ellipse(880, 140, 54, 40, (196, 110, 70))
    for a in range(7):
        ang = a * 0.9
        thick_line(880, 116, 880 + int(86 * math.cos(ang)),
                   96 + int(56 * abs(math.sin(ang))), 8, (96, 168, 96))
    # counter
    rect(0, 780, W, 1024, (176, 124, 82))
    rect(0, 780, W, 818, (206, 156, 106))
    for x in range(0, W, 170):
        rect(x, 818, x + 5, 1024, (150, 104, 68))
    # checked cloth under the prize
    for i in range(6):
        for j in range(2):
            if (i + j) % 2 == 0:
                rect(330 + i * 104, 800 + j * 44, 434 + i * 104, 844 + j * 44,
                     (226, 120, 110))
    ellipse(640, 822, 360, 42, (120, 80, 50))
    croissant(620, 600)
    hamster(300, 700)
    # a toppled milk bottle, collateral damage
    thick_line(120, 900, 250, 872, 30, (240, 248, 250))
    rect(238, 848, 272, 886, (214, 70, 80))
    ellipse(320, 902, 70, 16, (250, 252, 252))
    # scattered seeds mark the escape route
    for x, y in [(150, 800), (210, 826), (120, 852), (270, 806), (330, 836)]:
        ellipse(x, y, 13, 8, (214, 178, 110))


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
