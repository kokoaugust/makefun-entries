import os

TEXT = "I've just hit peak warmth and your pillow already agreed to five more minutes, so leaving now would betray us both for a cold floor that has never held you at 3 a.m."


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT + "\n")


if __name__ == "__main__":
    main()
