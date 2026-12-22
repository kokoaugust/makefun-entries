"""One Packet, One Genius Upgrade entry."""

import os
from pathlib import Path

TEXT = (
    "Whisk an egg yolk and a spoon of Kewpie mayo with the seasoning, "
    "then temper in hot noodle water until it emulsifies into a silky, "
    "rich, tangy broth that clings to each strand."
)


def main():
    out_dir = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output"))
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / "entry.txt"
    out_file.write_text(TEXT, encoding="utf-8")
    os.chmod(out_file, 0o644)


if __name__ == "__main__":
    main()
