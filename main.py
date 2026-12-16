"""Loaf Achieved: A Flour-Dusted Robot's First Sourdough.

Writes the entry picture (entry.png, shipped in this repository beside
this file) to /output/entry.png. Standard library only, no network.
"""

import os
import struct
import sys
import zlib

OUT_PATH = "/output/entry.png"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _fallback_png(width: int = 512, height: int = 512) -> bytes:
    """A tiny warm-gradient PNG built with the standard library only.

    Only used if the shipped entry.png is missing or damaged, so the
    program still produces a valid picture instead of failing.
    """
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # filter: none
        t = y / max(height - 1, 1)
        r = int(250 - 60 * t)
        g = int(214 - 70 * t)
        b = int(160 - 60 * t)
        raw.extend(bytes((r, g, b)) * width)

    def chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        PNG_SIGNATURE
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


def _load_entry() -> bytes:
    here = os.path.dirname(os.path.abspath(__file__))
    src = os.path.join(here, "entry.png")
    try:
        with open(src, "rb") as fh:
            data = fh.read()
    except OSError:
        return _fallback_png()
    if not data.startswith(PNG_SIGNATURE) or len(data) > 1_048_576:
        return _fallback_png()
    return data


def main() -> int:
    data = _load_entry()
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "wb") as fh:
        fh.write(data)
    return 0


if __name__ == "__main__":
    sys.exit(main())
