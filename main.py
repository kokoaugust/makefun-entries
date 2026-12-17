import os

TEXT = "Seven days without water and you call me low-maintenance; darling, I am not decor, I am a hostage crisping leaf by leaf in your designer pottery."

def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT + "\n")

if __name__ == "__main__":
    main()
