import os

TEXT = "Morning boss, sorry: I dreamt I got ready, commuted, and did standup, so my brain clocked in while my body slept two more hours."


def main() -> None:
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)
    print(TEXT)
    print(f"words={len(TEXT.split())} chars={len(TEXT)}")


if __name__ == "__main__":
    main()
