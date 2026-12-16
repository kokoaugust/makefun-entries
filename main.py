import os

TEXT = "bowl's 90% full (legally empty), i sat on your face twice, hair tie's in your shoe. respond or i scream at the wall."


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)


if __name__ == "__main__":
    main()
