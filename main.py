import os

line = "Sorry I'm late — my neighbor's cat slept in my car overnight, and getting him out took 20 minutes and one emergency can of tuna."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(line + "\n")

print(line)
print(len(line))
