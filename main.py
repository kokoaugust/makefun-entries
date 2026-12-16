import os

TEXT = "Double-charged for a plan I never activated — one refund today is cheaper than paying support to apologize twice."


def main() -> None:
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)


if __name__ == "__main__":
    main()
