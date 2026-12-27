import os

LINE = (
    "To whoever left exactly two drops: congratulations, you have invented "
    "homeopathic coffee. Brew a full pot next time, or apologise in writing."
)


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(LINE)


if __name__ == "__main__":
    main()
