import os

TEXT = (
    "Fry one egg in sizzling chili crisp until the edges lace and "
    "crisp, yolk still runny; spoon the hot chili oil over top. Salty, "
    "spicy, crunchy, done in three minutes."
)


def main():
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR") or "/output"
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "entry.txt")
    with open(path, "w", encoding="utf-8") as f:
        f.write(TEXT)
    os.chmod(path, 0o644)


if __name__ == "__main__":
    main()
