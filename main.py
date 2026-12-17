from pathlib import Path

line = "I didn't vanish, I eloped with that gust of wind — he swept me off my feet, while you only ever call me when you're soaked and leave me dripping in a corner."

output = Path("/output/entry.txt")
try:
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(line + "\n", encoding="utf-8")
except OSError:
    fallback = Path("output/entry.txt")
    fallback.parent.mkdir(parents=True, exist_ok=True)
    fallback.write_text(line + "\n", encoding="utf-8")

print(line)
print(len(line))
