import os

os.makedirs("/output", exist_ok=True)

line = "It's midnight, you've flipped me six times tonight for the cold side, and I'm still the only one who stays soft when you cry."

with open("/output/entry.txt", "w") as f:
    f.write(line + "\n")

print(line)
print(len(line))
