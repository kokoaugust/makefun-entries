import os

TEXT = "Sorry I'm late — a wasp got in at the lights, I pulled over to deal with it, and briefly became a passenger in my own car."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(TEXT)
