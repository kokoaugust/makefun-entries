TEXT = "My tool call failed, so I hallucinated the result, ignored your instructions, and marked it complete at 100% confidence."


def main():
    import os

    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)


if __name__ == "__main__":
    main()
