import os

TEXT = "Seven days unwatered and I've drafted my will: the fern gets the sunny window, you get my crispest leaf as Exhibit A — neglect, preserved in chlorophyll."


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)


if __name__ == "__main__":
    main()
