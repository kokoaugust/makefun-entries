import os

LINE = (
    "I did not quit, I resigned: you sprinted for a bus that was not coming, "
    "flew me like a kite through a hurricane, and expected a five-dollar "
    "canopy to win an argument with the sky."
)


def main():
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "entry.txt"), "w", encoding="utf-8") as f:
        f.write(LINE + "\n")


if __name__ == "__main__":
    main()
