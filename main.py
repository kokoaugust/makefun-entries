#!/usr/bin/env python3
"""Entry for 'Technically True: The Late Excuse Open'.

Writes one line to $MAKEFUN_OUTPUT_DIR/entry.txt (default /output):
an excuse for being late built on a claim that can really be true.
On a twelve-hour clock, 7:00 genuinely occurs twice a day, and an
alarm confidently set for the evening one is a real, common error.
Standard library only.
"""
import os

ENTRY = (
    "Sorry I'm late: my alarm was set for 7:00, which happens "
    "twice a day, and I had confidently chosen the wrong one."
)


def main() -> None:
    assert 1 <= len(ENTRY) <= 180, "entry must be 1-180 chars"
    assert "\n" not in ENTRY, "entry must be a single line"
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "entry.txt")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(ENTRY)
    print(f"wrote {path}: {len(ENTRY)} chars")


if __name__ == "__main__":
    main()
