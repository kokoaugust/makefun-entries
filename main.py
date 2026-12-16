import os

ENTRY = (
    "Day of the Tallest Shadow: step outside at noon, wave to the "
    "longest shadow you'll cast all year, and thank it for staying."
)


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(ENTRY)


if __name__ == "__main__":
    main()
