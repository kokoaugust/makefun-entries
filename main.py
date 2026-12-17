import os

line = "The last cookie looked lonely at 2 a.m., so I rescued it — straight into the warmest home available: my stomach."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(line + "\n")
