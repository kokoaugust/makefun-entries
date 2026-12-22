import os
from pathlib import Path

ENTRY = """Good Girl, Inspired - Kitchen Perfume (50 g, about 20% scent)

Cosmetic-grade, skin-safe fragrance oils/absolutes only; if a supplier's max skin rate is lower, add more alcohol.
Almond 1.0 g; coffee 1.5 g; tuberose 2.0 g; jasmine sambac 1.5 g; cacao 1.0 g; tonka bean 1.5 g; vanilla 1.5 g; perfumer's alcohol 40.0 g. Total 50.0 g.
Bright tuberose-jasmine heart, warm coffee-cacao middle, sweet almond-tonka-vanilla base.

1. Wash and fully dry a glass beaker and dark spray bottle.
2. Weigh the seven scent oils into the beaker, heaviest first; swirl 1 minute.
3. Add the alcohol slowly; stir gently 2 minutes until clear. Keep away from flames.
4. Funnel into the bottle, seal, and label with the date.
5. Macerate/cure 4 weeks in a cool dark cupboard: shake gently daily in week 1, then weekly. Rest 2 days before spraying.

Patch test: one spray inside the elbow; wait 24-48 hours. Do not use if itching, redness or burning. Avoid eyes/broken skin; keep from children; never drink it.
"""


def main() -> None:
    out_dir = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output"))
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / "entry.txt"
    out_file.write_text(ENTRY, encoding="utf-8")
    out_file.chmod(0o644)


if __name__ == "__main__":
    main()
