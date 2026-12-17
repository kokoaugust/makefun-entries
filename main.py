import os

LINE = "Sweetie, I learned emojis. The eggplant means dinner at 6. Don't be late — I already told your mother."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(LINE + "\n")

print(LINE)
print(len(LINE))
