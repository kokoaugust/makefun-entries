TEXT = "Investigating a 3am outage — real humans are awake, caffeinated, and on it; your data is safe, update in 15 minutes."

def main():
    import os
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)

if __name__ == "__main__":
    main()
