import os

LINE = (
    "Sorry, I wasn't asleep, I was buffering - this meeting started in Q3, "
    "and my brain has only just finished loading the agenda."
)


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(LINE)


if __name__ == "__main__":
    main()
