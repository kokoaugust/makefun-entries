import os

TEXT = "I don't need a fitness tracker; my jeans button files a daily complaint that we're drifting apart."


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)


if __name__ == "__main__":
    main()
