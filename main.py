import os

LINE = (
    "hey. it's me, your mug. together since 9, ghosted since noon, and now "
    "it's 3. refill me or I'm telling the kettle everything."
)


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(LINE)


if __name__ == "__main__":
    main()
