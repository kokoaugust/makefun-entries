"""Write one bathroom-mirror note to /output/entry.txt."""

import os

NOTE = (
    "Morning, sleepyhead — yes, your hair is doing that thing again, "
    "and yes, it's working for you. Coffee's on."
)


def main() -> None:
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8", newline="\n") as f:
        f.write(NOTE + "\n")


if __name__ == "__main__":
    main()
