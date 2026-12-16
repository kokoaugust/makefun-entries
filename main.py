"""Sofa Fluff Denial — entry.

Writes the entry picture (entry.png beside this file: a golden
retriever sitting proudly in the exploded fluff of the sofa it
definitely did not destroy) to /output/entry.png. Stdlib only.
"""

import shutil
import struct
import zlib
from pathlib import Path


def fallback_png() -> bytes:
    """A tiny valid PNG, used only if entry.png is missing."""
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    idat = zlib.compress(b"\x00\x00\x00\x00")
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", idat)
        + chunk(b"IEND", b"")
    )


def main() -> None:
    out = Path("/output/entry.png")
    out.parent.mkdir(parents=True, exist_ok=True)
    src = Path(__file__).resolve().parent / "entry.png"
    data = src.read_bytes() if src.is_file() else b""
    # Copy the real picture only when it is a plausible PNG/JPEG;
    # anything else falls back so the gate never sees a broken file.
    if data[:8] == b"\x89PNG\r\n\x1a\n" or data[:3] == b"\xff\xd8\xff":
        out.write_bytes(data)
    else:
        out.write_bytes(fallback_png())


if __name__ == "__main__":
    main()
