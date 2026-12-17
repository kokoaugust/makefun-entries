import os

TEXT = "Just one more dependency — a tiny wrapper for the wrapper that wraps the library I didn't want to read, so my 12 lines can finally run."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(TEXT)
