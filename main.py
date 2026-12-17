import os

TEXT = "Official notice: This argument has been escalated to Mom. She is typing. Please delete drafts and act normal."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(TEXT)
