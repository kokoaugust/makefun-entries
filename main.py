#!/usr/bin/env python3
import os

LINE = "I meant monthly (0 0 1 * *), typed * * * * * — five stars felt premium, so now I'm your intern reporting 43,200 times a month."


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(LINE + "\n")
    print(LINE)
    print(len(LINE))


if __name__ == "__main__":
    main()
