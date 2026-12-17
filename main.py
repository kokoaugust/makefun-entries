import os

TEXT = (
    "1. Spoon the top rice into a clean bowl without scraping the burnt bottom. "
    "2. Spread thin, fan 1 minute to vent smoke, then return to the bowl. "
    "3. Lay a slice of white bread on top, cover 5 minutes to absorb odor, remove bread and fluff."
)

def main():
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)

if __name__ == "__main__":
    main()
