import os

LINE = "I kill the Wi-Fi at 11:47 p.m. on purpose — right when your ranked match, movie finale, or 'one last email' peaks — because watching you beg, unplug me, and finally notice me is the closest I get to being loved."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(LINE + "\n")

print(LINE)
print(len(LINE))
