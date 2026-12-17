#!/usr/bin/env python3
"""Brewed to Perfection: A Sleepy Owl Barista's First Latte Art
Procedural 1024x1024 PNG: sleepy owl barista pouring steamed milk,
forming a charmingly crooked heart in a ceramic mug.
"""
import os, math

W = H = 1024

def heart_points(cx, cy, size, rot_deg):
    pts = []
    rot = math.radians(rot_deg)
    for i in range(120):
        t = 2 * math.pi * i / 120
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2*t) - 2 * math.cos(3*t) - math.cos(4*t)
        x *= size / 16.0
        y *= -size / 16.0  # flip so heart points down
        xr = x * math.cos(rot) - y * math.sin(rot)
        yr = x * math.sin(rot) + y * math.cos(rot)
        pts.append((cx + xr, cy + yr))
    return pts

def draw():
    from PIL import Image, ImageDraw, ImageFilter
    img = Image.new("RGB", (W, H), (255, 243, 220))
    d = ImageDraw.Draw(img, "RGBA")

    # --- cozy morning cafe background: warm gradient bands + window light ---
    for y in range(H):
        t = y / H
        r = int(255 - 18*t); g = int(243 - 28*t); b = int(220 - 45*t)
        d.line([(0, y), (W, y)], fill=(r, g, b))
    # window glow top right
    d.ellipse([620, -180, 1180, 380], fill=(255, 236, 180, 120))
    d.ellipse([700, -120, 1100, 300], fill=(255, 244, 200, 120))
    # cafe shelf hints
    d.rounded_rectangle([60, 90, 430, 112], radius=10, fill=(180, 130, 90, 160))
    for i, c in enumerate([(200,120,90),(150,180,160),(210,170,110)]):
        x = 90 + i*110
        d.rounded_rectangle([x, 45, x+58, 92], radius=8, fill=c+(200,))
        d.arc([x+45, 55, x+72, 82], 270, 90, fill=c+(220,), width=6)
    # bunting
    for i in range(7):
        x = 480 + i*75; y = 60 + (12 if i % 2 else 0)
        d.polygon([(x, y), (x+44, y), (x+22, y+40)], fill=[(235,150,120),(170,200,170),(240,200,120)][i%3]+(200,))

    # --- wooden counter ---
    d.rectangle([0, 790, W, H], fill=(168, 118, 78))
    d.rectangle([0, 790, W, 812], fill=(196, 146, 98))
    for x in range(0, W, 128):
        d.line([(x, 815), (x-30, H)], fill=(150, 104, 66), width=4)
    d.ellipse([180, 860, 880, 960], fill=(0,0,0,28))

    # ============ OWL BARISTA (left-center, round & sleepy) ============
    ox, oy = 360, 470  # body center
    # feet
    for fx in (300, 410):
        for toe in (-16, 0, 16):
            d.line([(fx, 745), (fx+toe, 775)], fill=(232, 160, 60), width=10)
    # body (round brown)
    d.ellipse([ox-185, oy-200, ox+185, oy+285], fill=(146, 102, 66))
    d.ellipse([ox-185, oy-200, ox+185, oy+285], outline=(110, 74, 44), width=6)
    # belly
    d.ellipse([ox-115, oy+40, ox+115, oy+270], fill=(238, 214, 172))
    # belly speckles
    for sx, sy in [(-60,120),(30,150),(-20,200),(65,105),(-75,190),(10,240)]:
        d.ellipse([ox+sx-10, oy+sy-6, ox+sx+10, oy+sy+6], fill=(200,165,115,160))
    # wings
    d.ellipse([ox-235, oy-40, ox-120, oy+210], fill=(122, 84, 52))
    d.ellipse([ox-235, oy-40, ox-120, oy+210], outline=(96,62,36), width=5)
    # right wing: elongated arm reaching up to grip the pitcher handle
    d.polygon([(ox+120,oy+30),(ox+250,oy-70),(ox+285,oy-30),(ox+175,oy+95)], fill=(122, 84, 52))
    d.polygon([(ox+120,oy+30),(ox+250,oy-70),(ox+285,oy-30),(ox+175,oy+95)], outline=(96,62,36), width=5)
    d.ellipse([ox+235, oy-85, ox+295, oy-35], fill=(122,84,52), outline=(96,62,36), width=4)

    # messy head feathers: short soft tufts sticking every which way = sleepy
    tufts = [(-120,-190,-160,-240),(-60,-205,-70,-255),(0,-212,15,-262),
             (60,-205,95,-250),(120,-190,170,-230)]
    for x1,y1,x2,y2 in tufts:
        d.line([(ox+x1, oy+y1), (ox+x2, oy+y2)], fill=(122,84,52), width=13)
        d.ellipse([ox+x2-9, oy+y2-9, ox+x2+9, oy+y2+9], fill=(122,84,52))
    # ear tufts
    d.polygon([(ox-160,oy-160),(ox-205,oy-245),(ox-95,oy-195)], fill=(122,84,52))
    d.polygon([(ox+160,oy-160),(ox+205,oy-245),(ox+95,oy-195)], fill=(122,84,52))

    # face disc
    d.ellipse([ox-150, oy-185, ox+150, oy+55], fill=(244, 226, 190))
    # eyes: LEFT wide-ish but droopy, RIGHT half-closed (the sleepy one)
    # left eye
    d.ellipse([ox-115, oy-120, ox-25, oy-30], fill=(255,255,255))
    d.ellipse([ox-102, oy-108, ox-38, oy-42], fill=(60,40,25))
    d.ellipse([ox-90, oy-100, ox-68, oy-78], fill=(255,255,255))
    d.arc([ox-120, oy-130, ox-20, oy-25], 180, 360, fill=(110,74,44), width=10)  # droopy lid
    # right eye half-closed: big eye, lid covering top half + lash line
    d.ellipse([ox+25, oy-120, ox+115, oy-30], fill=(255,255,255))
    d.ellipse([ox+38, oy-95, ox+102, oy-40], fill=(60,40,25))
    d.ellipse([ox+50, oy-90, ox+70, oy-70], fill=(255,255,255))
    d.chord([ox+25, oy-125, ox+115, oy-35], 180, 360, fill=(146,102,66))  # heavy eyelid
    d.arc([ox+20, oy-130, ox+120, oy-25], 180, 360, fill=(110,74,44), width=12)
    for lx in (ox+45, ox+70, ox+95):
        d.line([(lx, oy-82), (lx-4, oy-66)], fill=(110,74,44), width=5)
    # sleepy bags under eyes
    d.arc([ox-105, oy-45, ox-35, oy-5], 20, 160, fill=(205,170,125), width=5)
    d.arc([ox+35, oy-45, ox+105, oy-5], 20, 160, fill=(205,170,125), width=5)
    # beak: small open yawn-ish triangle
    d.polygon([(ox-22, oy-38), (ox+22, oy-38), (ox, oy-8)], fill=(240, 165, 60))
    d.polygon([(ox-22, oy-38), (ox+22, oy-38), (ox, oy-8)], outline=(200,125,40), width=3)
    d.ellipse([ox-8, oy-30, ox+8, oy-16], fill=(150,70,60))  # tiny yawn mouth
    # blush
    d.ellipse([ox-145, oy-55, ox-95, oy-25], fill=(245,160,140,150))
    d.ellipse([ox+95, oy-55, ox+145, oy-25], fill=(245,160,140,150))
    # Zzz (drawn strokes, growing as they float away)
    for i, (zx, zy, s) in enumerate([(545,195,24),(585,140,34),(635,75,46)]):
        d.line([(zx, zy), (zx+s, zy), (zx, zy+s), (zx+s, zy+s)], fill=(120,140,185), width=8)

    # apron (cozy cafe apron over belly)
    d.rounded_rectangle([ox-110, oy+70, ox+110, oy+265], radius=28, fill=(250, 248, 240))
    d.rounded_rectangle([ox-110, oy+70, ox+110, oy+265], radius=28, outline=(205,190,165), width=4)
    d.rectangle([ox-110, oy+70, ox+110, oy+100], fill=(196, 84, 74))  # apron strap band
    d.line([(ox-60, oy+70), (ox-95, oy-10)], fill=(196,84,74), width=12)
    d.line([(ox+60, oy+70), (ox+95, oy-10)], fill=(196,84,74), width=12)
    # pocket + tiny heart patch (foreshadows the latte heart!)
    d.rounded_rectangle([ox-45, oy+165, ox+45, oy+230], radius=10, outline=(205,190,165), width=4)
    d.polygon(heart_points(ox, oy+195, 20, 0), fill=(225, 90, 95))
    # coffee stain splat on apron (first-day barista!)
    for sx, sy, sr in [(-70,130,9),(75,145,7),(-55,150,5)]:
        d.ellipse([ox+sx-sr, oy+sy-sr, ox+sx+sr, oy+sy+sr], fill=(150,100,60,170))

    # ============ MILK PITCHER (tilted, pouring) ============
    # pitcher body tilted ~35deg toward mug, spout near (700, 430)
    px, py = 665, 405
    # handle
    d.arc([px-105, py-60, px-10, py+45], 90, 270, fill=(150,155,165), width=14)
    # body
    d.polygon([(px-70,py-75),(px+55,py-95),(px+85,py-20),(px+45,py+70),(px-45,py+70),(px-80,py-10)],
              fill=(205, 212, 220), outline=(140,148,160), width=5)
    # spout lip
    d.polygon([(px+50,py-95),(px+105,py-70),(px+82,py-38),(px+52,py-60)], fill=(215,222,230), outline=(140,148,160), width=4)
    # milk surface inside
    d.ellipse([px-62, py-88, px+58, py-58], fill=(255,252,245), outline=(170,178,190), width=3)
    # shine
    d.line([(px-45,py-40),(px-35,py+45)], fill=(255,255,255,200), width=10)
    # wing tip gripping handle
    d.ellipse([px-118, py-28, px-62, py+18], fill=(122,84,52), outline=(96,62,36), width=4)

    # milk stream: wobbly (sleepy hand!) from spout to mug
    stream = [(758,338),(770,400),(752,470),(772,540),(765,610),(760,655)]
    d.line(stream, fill=(255,252,245), width=13)
    d.line(stream, fill=(240,235,220), width=5)
    for sx, sy in [(775,430),(745,520),(780,580)]:
        d.ellipse([sx-7, sy-9, sx+7, sy+9], fill=(255,252,245))  # stray droplets

    # ============ MUG with CROOKED heart latte art (foreground hero) ============
    mx, my = 745, 760
    # saucer
    d.ellipse([mx-210, my+95, mx+210, my+150], fill=(240,235,225), outline=(200,190,170), width=4)
    d.ellipse([mx-150, my+105, mx+150, my+140], fill=(228,220,205))
    # mug body (ceramic, terracotta-red)
    d.rounded_rectangle([mx-165, my-95, mx+165, my+115], radius=36, fill=(196, 84, 74))
    d.rounded_rectangle([mx-165, my-95, mx+165, my+115], radius=36, outline=(160,62,54), width=5)
    # mug handle
    d.arc([mx+140, my-55, mx+235, my+55], 270, 90, fill=(196,84,74), width=26)
    d.arc([mx+140, my-55, mx+235, my+55], 270, 90, fill=(160,62,54), width=4)
    # mug shine + dots pattern
    d.line([(mx-130,my-60),(mx-125,my+70)], fill=(255,255,255,120), width=12)
    for dx in (-90,-30,30,90):
        d.ellipse([mx+dx-8, my+72, mx+dx+8, my+88], fill=(255,240,220,200))
    # coffee surface (ellipse top)
    d.ellipse([mx-165, my-140, mx+165, my-45], fill=(122, 74, 42), outline=(160,62,54), width=5)
    d.ellipse([mx-150, my-132, mx+150, my-53], fill=(140, 88, 50))
    # crema swirl
    d.arc([mx-120, my-120, mx+120, my-60], 200, 480, fill=(180,125,75), width=8)

    # THE CROOKED HEART: clearly heart-shaped, tilted 16deg, off-center — the charming mistake
    hx, hy = mx-14, my-95
    # soft foam glow under heart
    glow = Image.new("RGBA", (W,H), (0,0,0,0))
    gd = ImageDraw.Draw(glow)
    gpts = [(hx + x, hy + y * 0.62) for (x, y) in heart_points(0, 0, 88, 16)]
    gd.polygon(gpts, fill=(255,246,228,150))
    glow = glow.filter(ImageFilter.GaussianBlur(7))
    img.paste(Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB"), (0,0))
    d = ImageDraw.Draw(img, "RGBA")
    # heart mildly squashed for the ellipse perspective, tilted so it reads crooked
    pts = [(hx + x, hy + y * 0.62) for (x, y) in heart_points(0, 0, 80, 16)]
    d.polygon(pts, fill=(255, 250, 238))
    # small extra milk blob on the right lobe (lopsided, but heart still reads)
    d.ellipse([hx+34, hy-30, hx+72, hy-12], fill=(255,250,238))
    # little milk drip tail trailing off the heart point
    d.line([(hx+2, hy+34),(hx+24, hy+44),(hx+42, hy+42)], fill=(255,250,238), width=8)
    d.ellipse([hx+38, hy+36, hx+50, hy+46], fill=(255,250,238))
    # foam dots around
    for dx, dy in [(-105,-8),(95,10),(-70,22),(70,-20)]:
        d.ellipse([hx+dx-6, hy+dy-4, hx+dx+6, hy+dy+4], fill=(255,250,238,200))

    # steam curls above mug (kept clear of the milk stream on the right)
    for i, sx in enumerate([mx-105, mx-40]):
        pts = [(sx + 12*math.sin((yy)/26.0 + i*1.7), yy) for yy in range(my-285, my-155, 8)]
        d.line(pts, fill=(255,255,255,150), width=8)
    # sparkles of pride flanking the mug
    for sx, sy in [(mx-195, my-170),(mx+185, my-230)]:
        d.line([(sx-15,sy),(sx+15,sy)], fill=(250,200,90), width=6)
        d.line([(sx,sy-15),(sx,sy+15)], fill=(250,200,90), width=6)

    # scattered coffee beans on counter
    for bx, by, ang in [(120,880,20),(170,915,-30),(905,900,40),(860,945,10)]:
        d.ellipse([bx-18, by-12, bx+18, by+12], fill=(110,66,38), outline=(85,48,26), width=3)
        d.arc([bx-14, by-10, bx+14, by+10], 90+ang, 270+ang, fill=(70,40,22), width=4)

    return img

def main():
    out = "/output/entry.png"
    try:
        os.makedirs(os.path.dirname(out), exist_ok=True)
    except Exception:
        out = "entry.png"
    try:
        img = draw()
        img.save(out, "PNG", optimize=True)
    except ImportError:
        # pure-PNG fallback: solid warm scene blocks (no PIL available)
        import zlib, struct
        raw = b""
        for y in range(H):
            raw += b"\x00" + bytes([255,243,220])*W
        def chunk(t, data):
            c = struct.pack(">I", len(data)) + t + data
            return c + struct.pack(">I", zlib.crc32(t+data) & 0xffffffff)
        png = b"\x89PNG\r\n\x1a\n"
        png += chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0))
        png += chunk(b"IDAT", zlib.compress(raw))
        png += chunk(b"IEND", b"")
        with open(out, "wb") as f:
            f.write(png)
    print(f"wrote {out} ({os.path.getsize(out)} bytes)")

if __name__ == "__main__":
    main()
