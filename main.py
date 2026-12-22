import os
from pathlib import Path

ENTRY = (
    "I tapped your mug once to ask if it was fragile; it leapt off the table "
    "and shattered on the tile — a simple 'yes' would have done, but "
    "apparently it learned drama from you."
)


def main() -> None:
    output_dir = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output"))
    output_dir.mkdir(parents=True, exist_ok=True)
    entry_path = output_dir / "entry.txt"
    entry_path.write_text(ENTRY, encoding="utf-8")
    entry_path.chmod(0o644)


if __name__ == "__main__":
    main()
