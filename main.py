TEXT = "i miss you more, you win. please pretend this was a drunk 2am accident so i don't have to admit i typed it sober, on purpose, at lunch"


def main():
    import os
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)


if __name__ == "__main__":
    main()
