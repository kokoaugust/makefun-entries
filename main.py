import os

TEXT = "In 2030, my robot barista remembers my oat latte, my mood, and my birthday — then spells my name wrong on the cup in perfect handwriting."


def main() -> None:
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)


if __name__ == "__main__":
    main()
