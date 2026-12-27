import os

LINE = (
    "Tonight I will definitely go to bed early, I promise myself every "
    "morning, fully aware I will be watching one more video at 1 a.m."
)


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(LINE)


if __name__ == "__main__":
    main()
