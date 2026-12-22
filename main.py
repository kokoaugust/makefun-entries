import os
from pathlib import Path

ENTRY = """Golden Hour Bloom — inspired by J'adore (one 30 g bottle)
Fragrance oils, weighed into a clean glass bottle:
Base: musk 0.30 g, vanilla 0.25 g, cedar 0.20 g, blackberry 0.15 g.
Heart: jasmine 0.35 g, lily-of-the-valley 0.25 g, tuberose 0.25 g, freesia 0.20 g, rose 0.20 g, orchid 0.15 g, plum 0.15 g, violet 0.10 g.
Top: pear 0.20 g, melon 0.15 g, magnolia 0.20 g, peach 0.20 g, mandarin 0.25 g, bergamot 0.25 g.
Carrier: perfumer's alcohol 26.20 g.
Mix: add the base oils first and swirl, then the heart oils and swirl again. Add the top oils last, pour in the alcohol, cap, and shake gently for 30 seconds.
Macerate sealed in a dark cupboard for 14 days, shaking daily: bright pear and citrus soften into jasmine-tuberose cream over vanilla musk.
Patch test: dab one drop on your inner elbow, wait 24 hours, and do not use it if skin itches or reddens.
"""


def main() -> None:
    out_dir = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output"))
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / "entry.txt"
    out_file.write_text(ENTRY, encoding="utf-8")
    out_file.chmod(0o644)


if __name__ == "__main__":
    main()
