import os

ENTRY = "Sorry I missed the 9 AM call: autopilot put my phone in the fridge; at 9:07 I found it buzzing against the eggs."


def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8", newline="\n") as f:
        f.write(ENTRY + "\n")


if __name__ == "__main__":
    main()
